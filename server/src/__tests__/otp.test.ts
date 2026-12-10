import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../config/database.js';
import { createApp } from '../app.js';
import { systemClock } from '../lib/clock.js';
import { FakeMailer } from '../lib/mailer.js';
import { getAssurance, sendOtp, verifyOtp } from '../services/otp.service.js';

describe('OTP delivery', () => {
  it('allows retrying delivery after SMTP failure without reusing a unique challenge link', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'OTP Delivery Test',
        voterId: 'OTP-DELIVERY-001',
        email: 'otp-delivery@example.test',
        passwordHash: 'test-hash',
      },
    });
    const faceAttempt = await prisma.faceAttempt.create({
      data: {
        voterId: voter.id,
        kind: 'VERIFICATION',
        outcome: 'PASSED',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });

    await expect(
      sendOtp(voter.id, 'LOW', null, systemClock, new FakeMailer('otp')),
    ).rejects.toMatchObject({ code: 'OTP_DELIVERY_FAILED' });

    expect(
      await prisma.otpChallenge.findUnique({ where: { faceAttemptId: faceAttempt.id } }),
    ).toBeNull();
    expect(
      (await prisma.faceAttempt.findUniqueOrThrow({ where: { id: faceAttempt.id } })).consumedAt,
    ).toBeNull();

    const mailer = new FakeMailer();
    const result = await sendOtp(voter.id, 'LOW', null, systemClock, mailer);

    expect(result.challengeId).toBeTruthy();
    expect(result).not.toHaveProperty('code');
    expect(mailer.otpMessages).toHaveLength(1);
    expect(
      await prisma.securityEvent.count({
        where: { voterId: voter.id, type: 'OTP_DELIVERY_FAILED' },
      }),
    ).toBe(1);
  });

  it('cleans up a legacy locked challenge with no verification attempts before retrying', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'OTP Retry Test',
        voterId: 'OTP-RETRY-001',
        email: 'otp-retry@example.test',
        passwordHash: 'test-hash',
      },
    });
    const faceAttempt = await prisma.faceAttempt.create({
      data: {
        voterId: voter.id,
        kind: 'VERIFICATION',
        outcome: 'PASSED',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    const previousChallenge = await prisma.otpChallenge.create({
      data: {
        voterId: voter.id,
        faceAttemptId: faceAttempt.id,
        codeHash: 'failed-delivery',
        status: 'LOCKED',
        expiresAt: new Date(Date.now() + 5 * 60_000),
        attempts: 0,
        maxAttempts: 5,
        resendCount: 0,
        lastSentAt: new Date(),
        riskLevelAtIssue: 'LOW',
      },
    });

    const result = await sendOtp(voter.id, 'LOW', null, systemClock, new FakeMailer());

    expect(result.challengeId).not.toBe(previousChallenge.id);
    expect(
      await prisma.otpChallenge.findUnique({ where: { id: previousChallenge.id } }),
    ).toBeNull();
  });

  it('keeps face verification complete after the attempt is consumed into an active grant', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Authentication Checklist Test',
        voterId: 'AUTH-CHECKLIST-001',
        email: 'auth-checklist@example.test',
        passwordHash: 'test-hash',
      },
    });
    const faceAttempt = await prisma.faceAttempt.create({
      data: {
        voterId: voter.id,
        kind: 'VERIFICATION',
        outcome: 'PASSED',
        expiresAt: new Date(Date.now() + 10 * 60_000),
        consumedAt: new Date(),
      },
    });
    const challenge = await prisma.otpChallenge.create({
      data: {
        voterId: voter.id,
        faceAttemptId: faceAttempt.id,
        codeHash: 'verified',
        status: 'VERIFIED',
        expiresAt: new Date(Date.now() + 5 * 60_000),
        attempts: 1,
        maxAttempts: 5,
        resendCount: 0,
        lastSentAt: new Date(),
        verifiedAt: new Date(),
        riskLevelAtIssue: 'LOW',
      },
    });
    await prisma.authGrant.create({
      data: {
        voterId: voter.id,
        otpChallengeId: challenge.id,
        faceAttemptId: faceAttempt.id,
        riskScore: 0,
        riskLevel: 'LOW',
        issuedAt: new Date(),
        expiresAt: new Date(Date.now() + 8 * 60_000),
      },
    });

    const assurance = await getAssurance(voter.id, systemClock);

    expect(assurance).toMatchObject({
      faceStatus: 'VERIFIED',
      otpStatus: 'VERIFIED',
      grantValid: true,
      requiredAction: 'NONE',
    });
  });

  it('increments OTP attempts atomically before comparing concurrent guesses', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Parallel OTP Test',
        voterId: 'OTP-PARALLEL-001',
        email: 'otp-parallel@example.test',
        passwordHash: 'test-hash',
      },
    });
    const now = new Date();
    const faceAttempt = await prisma.faceAttempt.create({
      data: {
        voterId: voter.id,
        kind: 'VERIFICATION',
        outcome: 'PASSED',
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      },
    });
    const challenge = await prisma.otpChallenge.create({
      data: {
        voterId: voter.id,
        faceAttemptId: faceAttempt.id,
        codeHash: '0'.repeat(64),
        status: 'PENDING',
        expiresAt: new Date(now.getTime() + 3 * 60_000),
        attempts: 0,
        maxAttempts: 3,
        resendCount: 0,
        lastSentAt: now,
        riskLevelAtIssue: 'MEDIUM',
      },
    });

    await Promise.all(
      Array.from({ length: 8 }, () =>
        verifyOtp(voter.id, challenge.id, '999999', null, systemClock).catch(() => undefined),
      ),
    );

    const stored = await prisma.otpChallenge.findUniqueOrThrow({ where: { id: challenge.id } });
    expect(stored.attempts).toBe(3);
    expect(stored.status).toBe('LOCKED');
    expect(await prisma.authGrant.count({ where: { voterId: voter.id } })).toBe(0);
  });

  it('consumes a passed face verification for only one concurrent OTP challenge', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Single-use Face Verification',
        voterId: 'OTP-FACE-ONCE-001',
        email: 'otp-face-once@example.test',
        passwordHash: 'test-hash',
      },
    });
    const faceAttempt = await prisma.faceAttempt.create({
      data: {
        voterId: voter.id,
        kind: 'VERIFICATION',
        outcome: 'PASSED',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    const mailers = [new FakeMailer(), new FakeMailer()];

    const attempts = await Promise.allSettled(
      mailers.map((mailer) => sendOtp(voter.id, 'LOW', null, systemClock, mailer)),
    );

    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);
    expect(await prisma.otpChallenge.count({ where: { faceAttemptId: faceAttempt.id } })).toBe(1);
    expect(
      (await prisma.faceAttempt.findUniqueOrThrow({ where: { id: faceAttempt.id } })).consumedAt,
    ).not.toBeNull();
    expect(mailers.reduce((count, mailer) => count + mailer.otpMessages.length, 0)).toBe(1);
  });

  it('requires a face match within two minutes for MEDIUM OTP and applies one resend', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Medium OTP Test',
        voterId: 'OTP-MEDIUM-001',
        email: 'otp-medium@example.test',
        passwordHash: 'test-hash',
      },
    });
    const now = new Date();
    const staleFace = await prisma.faceAttempt.create({
      data: {
        voterId: voter.id,
        kind: 'VERIFICATION',
        outcome: 'PASSED',
        createdAt: new Date(now.getTime() - 121_000),
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      },
    });

    await expect(
      sendOtp(voter.id, 'MEDIUM', null, systemClock, new FakeMailer()),
    ).rejects.toMatchObject({
      message: 'A face match completed within the last two minutes is required',
    });
    expect(
      await prisma.otpChallenge.findUnique({ where: { faceAttemptId: staleFace.id } }),
    ).toBeNull();

    const face = await prisma.faceAttempt.create({
      data: {
        voterId: voter.id,
        kind: 'VERIFICATION',
        outcome: 'PASSED',
        expiresAt: new Date(now.getTime() + 10 * 60_000),
      },
    });
    const mailer = new FakeMailer();
    const first = await sendOtp(voter.id, 'MEDIUM', null, systemClock, mailer);
    const challenge = await prisma.otpChallenge.findUniqueOrThrow({
      where: { id: first.challengeId },
    });
    expect(challenge.maxAttempts).toBe(3);
    expect(challenge.expiresAt.getTime()).toBeLessThanOrEqual(now.getTime() + 3 * 60_000 + 2_000);
    expect(
      (await prisma.faceAttempt.findUniqueOrThrow({ where: { id: face.id } })).consumedAt,
    ).not.toBeNull();

    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { lastSentAt: new Date(Date.now() - 61_000) },
    });
    const resent = await sendOtp(voter.id, 'MEDIUM', null, systemClock, mailer);
    expect(resent.challengeId).toBe(challenge.id);
    expect(
      (await prisma.otpChallenge.findUniqueOrThrow({ where: { id: challenge.id } })).resendCount,
    ).toBe(1);

    await prisma.otpChallenge.update({
      where: { id: challenge.id },
      data: { lastSentAt: new Date(Date.now() - 61_000) },
    });
    await expect(sendOtp(voter.id, 'MEDIUM', null, systemClock, mailer)).rejects.toMatchObject({
      message: 'OTP resend limit reached',
    });

    const verified = await verifyOtp(
      voter.id,
      challenge.id,
      mailer.otpMessages[1]!.code,
      null,
      systemClock,
    );
    expect(verified.grantExpiresAt.getTime()).toBeGreaterThan(Date.now() + 4 * 60_000);
    expect(verified.grantExpiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 5 * 60_000 + 2_000);
  });

  it('issues a grant only after OTP success and risk evaluation without returning a code or score', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Grant OTP Test',
        voterId: 'OTP-GRANT-001',
        email: 'otp-grant@example.test',
        passwordHash: 'test-hash',
      },
    });
    await prisma.faceAttempt.create({
      data: {
        voterId: voter.id,
        kind: 'VERIFICATION',
        outcome: 'PASSED',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    const mailer = new FakeMailer();
    const sent = await sendOtp(voter.id, 'LOW', null, systemClock, mailer);
    expect(sent).not.toHaveProperty('code');
    expect(sent).not.toHaveProperty('score');
    expect(sent).not.toHaveProperty('riskScore');
    expect(
      await request(createApp({ mailer }))
        .get('/api/dev/otp')
        .then((response) => response.status),
    ).toBe(404);
    const storedChallenge = await prisma.otpChallenge.findUniqueOrThrow({
      where: { id: sent.challengeId },
    });
    expect(storedChallenge.codeHash).toMatch(/^[a-f0-9]{64}$/);
    expect(storedChallenge.codeHash).not.toBe(mailer.otpMessages[0]!.code);

    const verified = await verifyOtp(
      voter.id,
      sent.challengeId,
      mailer.otpMessages[0]!.code,
      null,
      systemClock,
    );
    expect(verified).toMatchObject({ verified: true });
    expect(verified.grantExpiresAt.getTime()).toBeGreaterThan(Date.now() + 14 * 60_000);
    expect(verified.grantExpiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 15 * 60_000 + 2_000);
    expect(verified).not.toHaveProperty('score');
    expect(await prisma.authGrant.count({ where: { voterId: voter.id } })).toBe(1);
    expect(
      (await prisma.otpChallenge.findUniqueOrThrow({ where: { id: sent.challengeId } })).status,
    ).toBe('VERIFIED');
  });

  it('does not verify an OTP or issue a grant when the post-code risk check is HIGH', async () => {
    const voter = await prisma.voter.create({
      data: {
        fullName: 'High Risk Grant Test',
        voterId: 'OTP-HIGH-001',
        email: 'otp-high@example.test',
        passwordHash: 'test-hash',
      },
    });
    await prisma.faceAttempt.create({
      data: {
        voterId: voter.id,
        kind: 'VERIFICATION',
        outcome: 'PASSED',
        expiresAt: new Date(Date.now() + 10 * 60_000),
      },
    });
    const mailer = new FakeMailer();
    const sent = await sendOtp(voter.id, 'LOW', 'shared-network-hash', systemClock, mailer);
    await prisma.securityEvent.create({
      data: {
        voterId: voter.id,
        type: 'DUPLICATE_FACE_ATTEMPT',
        severity: 'CRITICAL',
        ipHash: 'shared-network-hash',
      },
    });
    for (let index = 0; index < 3; index += 1) {
      const other = await prisma.voter.create({
        data: {
          fullName: `Sprayed ${index}`,
          voterId: `OTP-SPRAY-${index}`,
          email: `otp-spray-${index}@example.test`,
          passwordHash: 'test-hash',
        },
      });
      await prisma.securityEvent.create({
        data: {
          voterId: other.id,
          type: 'LOGIN_FAILED',
          severity: 'WARNING',
          ipHash: 'shared-network-hash',
        },
      });
    }

    await expect(
      verifyOtp(
        voter.id,
        sent.challengeId,
        mailer.otpMessages[0]!.code,
        'shared-network-hash',
        systemClock,
      ),
    ).rejects.toMatchObject({ code: 'OTP_INVALID' });
    const stored = await prisma.otpChallenge.findUniqueOrThrow({ where: { id: sent.challengeId } });
    expect(stored.status).toBe('PENDING');
    expect(await prisma.authGrant.count({ where: { voterId: voter.id } })).toBe(0);
  });
});
