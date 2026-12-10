import { createHmac, randomInt, timingSafeEqual } from 'node:crypto';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { OTP_POLICY } from '../config/risk.js';
import type { IClock } from '../lib/clock.js';
import type { IMailer } from '../lib/mailer.js';
import type { RiskLevel } from '@prisma/client';
import { recordSecurityEvent } from './security.service.js';
import { evaluateRisk } from './security.service.js';
import { AppError, ConflictError, InvalidTransitionError } from '../utils/errors.js';

export class OtpInvalidError extends AppError {
  constructor() {
    super('The OTP challenge is invalid or cannot be verified', 409, 'OTP_INVALID');
  }
}

function maskEmail(email: string): string {
  const [local, domain] = email.split('@');
  if (!domain) return '***';
  return `${local?.[0] ?? '*'}***@${domain}`;
}

function codeHash(challengeId: string, code: string): string {
  return createHmac('sha256', env.OTP_HMAC_SECRET).update(`${challengeId}:${code}`).digest('hex');
}

function makeCode(): string {
  return String(randomInt(0, 1000000)).padStart(6, '0');
}

export async function sendOtp(
  voterId: string,
  level: RiskLevel,
  ipHash: string | null,
  clock: IClock,
  mailer: IMailer,
) {
  const now = clock.now();
  const existing = await prisma.otpChallenge.findFirst({
    where: { voterId, status: 'PENDING', expiresAt: { gt: now } },
    orderBy: { createdAt: 'desc' },
  });
  if (existing) {
    if (now.getTime() - existing.lastSentAt.getTime() < 60_000) {
      throw new ConflictError('A new OTP was sent recently');
    }
    if (
      existing.resendCount >=
      (level === 'MEDIUM' ? OTP_POLICY.MEDIUM.resendCount : OTP_POLICY.LOW.resendCount)
    ) {
      throw new ConflictError('OTP resend limit reached');
    }
  }

  const policy = level === 'MEDIUM' ? OTP_POLICY.MEDIUM : OTP_POLICY.LOW;
  const voter = await prisma.voter.findUnique({ where: { id: voterId }, select: { email: true } });
  if (!voter) throw new InvalidTransitionError('Voter account is unavailable');

  const face = existing?.faceAttemptId
    ? await prisma.faceAttempt.findFirst({
        where: { id: existing.faceAttemptId, voterId, kind: 'VERIFICATION', outcome: 'PASSED' },
      })
    : await prisma.faceAttempt.findFirst({
        where: {
          voterId,
          kind: 'VERIFICATION',
          outcome: 'PASSED',
          consumedAt: null,
          expiresAt: { gt: now },
        },
        orderBy: { createdAt: 'desc' },
      });
  if (!face) throw new InvalidTransitionError('A valid face verification is required');
  if (level === 'MEDIUM') {
    const recent = new Date(now.getTime() - policy.mediumRequiresRecentFaceMinutes * 60_000);
    if (face.createdAt < recent || !face.expiresAt || face.expiresAt <= now) {
      throw new InvalidTransitionError(
        'A face match completed within the last two minutes is required',
      );
    }
  }
  if (!existing) {
    await prisma.otpChallenge.deleteMany({
      where: { faceAttemptId: face.id, status: 'LOCKED', attempts: 0 },
    });
  }

  const code = makeCode();
  let challenge = existing;
  const expiresAt = new Date(now.getTime() + policy.otpValidityMinutes * 60_000);

  const result = await prisma.$transaction(async (tx) => {
    if (existing) {
      challenge = await tx.otpChallenge.update({
        where: { id: existing.id },
        data: {
          codeHash: codeHash(existing.id, code),
          expiresAt,
          attempts: 0,
          maxAttempts: policy.otpAttempts,
          resendCount: { increment: 1 },
          lastSentAt: now,
          riskLevelAtIssue: level,
        },
      });
      return challenge;
    }

    const consumed = await tx.faceAttempt.updateMany({
      where: { id: face!.id, voterId, outcome: 'PASSED', consumedAt: null, expiresAt: { gt: now } },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) throw new ConflictError('Face verification could not be consumed');

    const pending = await tx.otpChallenge.create({
      data: {
        voterId,
        faceAttemptId: face!.id,
        codeHash: '',
        status: 'PENDING',
        expiresAt,
        attempts: 0,
        maxAttempts: policy.otpAttempts,
        resendCount: 0,
        lastSentAt: now,
        riskLevelAtIssue: level,
      },
    });
    challenge = await tx.otpChallenge.update({
      where: { id: pending.id },
      data: { codeHash: codeHash(pending.id, code) },
    });
    return challenge;
  });

  await recordSecurityEvent({ voterId, type: 'OTP_REQUESTED', severity: 'INFO', ipHash });

  try {
    await mailer.sendOtp(voter.email, code, expiresAt);
  } catch {
    await prisma.$transaction(async (tx) => {
      await tx.otpChallenge.delete({ where: { id: result.id } });
      await tx.faceAttempt.update({
        where: { id: result.faceAttemptId },
        data: { consumedAt: null },
      });
      await recordSecurityEvent(
        {
          voterId,
          type: 'OTP_DELIVERY_FAILED',
          severity: 'WARNING',
          ipHash,
        },
        tx,
      );
    });
    throw new AppError('OTP delivery failed', 503, 'OTP_DELIVERY_FAILED');
  }

  return {
    challengeId: result.id,
    maskedEmail: maskEmail(voter.email),
    expiresAt,
    resendAvailableAt: new Date(now.getTime() + 60_000),
    attemptsRemaining: result.maxAttempts,
  };
}

export async function verifyOtp(
  voterId: string,
  challengeId: string,
  code: string,
  ipHash: string | null,
  clock: IClock,
) {
  const now = clock.now();
  const challenge = await prisma.otpChallenge.findUnique({ where: { id: challengeId } });
  if (!challenge || challenge.voterId !== voterId) throw new OtpInvalidError();
  if (challenge.status === 'VERIFIED' || challenge.status === 'LOCKED') throw new OtpInvalidError();
  if (challenge.expiresAt <= now) throw new OtpInvalidError();

  const increment = await prisma.otpChallenge.updateMany({
    where: {
      id: challengeId,
      voterId,
      status: 'PENDING',
      expiresAt: { gt: now },
      attempts: { lt: challenge.maxAttempts },
    },
    data: { attempts: { increment: 1 } },
  });
  if (increment.count !== 1) {
    await prisma.otpChallenge.updateMany({
      where: { id: challengeId, voterId, status: 'PENDING' },
      data: { status: 'LOCKED' },
    });
    await recordSecurityEvent({ voterId, type: 'OTP_LOCKED', severity: 'WARNING', ipHash });
    throw new OtpInvalidError();
  }

  const refreshed = await prisma.otpChallenge.findUnique({ where: { id: challengeId } });
  const expected = Buffer.from(refreshed?.codeHash ?? '', 'hex');
  const actual = Buffer.from(codeHash(challengeId, code), 'hex');
  const valid = expected.length === actual.length && timingSafeEqual(expected, actual);

  if (!valid) {
    await recordSecurityEvent({ voterId, type: 'OTP_FAILED', severity: 'WARNING', ipHash });
    const exhausted = (refreshed?.attempts ?? 0) >= challenge.maxAttempts;
    if (exhausted) {
      await prisma.otpChallenge.update({ where: { id: challengeId }, data: { status: 'LOCKED' } });
      await recordSecurityEvent({ voterId, type: 'OTP_LOCKED', severity: 'CRITICAL', ipHash });
    }
    throw new OtpInvalidError();
  }

  const risk = await evaluateRisk(voterId, 'GRANT', ipHash, clock, true);
  if (risk.level === 'HIGH') throw new OtpInvalidError();
  const grantRiskLevel: RiskLevel =
    challenge.riskLevelAtIssue === 'MEDIUM' || risk.level === 'MEDIUM' ? 'MEDIUM' : 'LOW';
  const policy = grantRiskLevel === 'MEDIUM' ? OTP_POLICY.MEDIUM : OTP_POLICY.LOW;
  const grantExpiresAt = new Date(now.getTime() + policy.grantValidityMinutes * 60_000);
  const grant = await prisma.$transaction(async (tx) => {
    const verified = await tx.otpChallenge.updateMany({
      where: { id: challengeId, voterId, status: 'PENDING', expiresAt: { gt: now } },
      data: { status: 'VERIFIED', verifiedAt: now },
    });
    if (verified.count !== 1) throw new OtpInvalidError();
    await recordSecurityEvent({ voterId, type: 'OTP_VERIFIED', severity: 'INFO', ipHash }, tx);
    const created = await tx.authGrant.create({
      data: {
        voterId,
        otpChallengeId: challengeId,
        faceAttemptId: challenge.faceAttemptId,
        riskScore: risk.score,
        riskLevel: grantRiskLevel,
        issuedAt: now,
        expiresAt: grantExpiresAt,
      },
    });
    return created;
  });
  await recordSecurityEvent({ voterId, type: 'GRANT_ISSUED', severity: 'INFO', ipHash });
  return { verified: true, grantExpiresAt: grant.expiresAt };
}

export async function getAssurance(voterId: string, clock: IClock) {
  const now = clock.now();
  const voter = await prisma.voter.findUnique({ where: { id: voterId }, select: { id: true } });
  if (!voter) throw new InvalidTransitionError('Voter account is unavailable');
  const face = await prisma.faceAttempt.findFirst({
    where: {
      voterId,
      kind: 'VERIFICATION',
      outcome: 'PASSED',
      consumedAt: null,
      expiresAt: { gt: now },
    },
    orderBy: { createdAt: 'desc' },
  });
  const otp = await prisma.otpChallenge.findFirst({
    where: { voterId },
    orderBy: { createdAt: 'desc' },
  });
  const grant = await prisma.authGrant.findFirst({
    where: { voterId, expiresAt: { gt: now } },
    include: { faceAttempt: true },
    orderBy: { expiresAt: 'desc' },
  });
  const activeBlock = await prisma.accountBlock.findFirst({
    where: { voterId, liftedAt: null, blockedUntil: { gt: now } },
    orderBy: { blockedUntil: 'desc' },
  });
  const faceVerified = Boolean(face || grant?.faceAttempt.outcome === 'PASSED');

  let requiredAction = 'NONE';
  if (activeBlock) requiredAction = 'ACCOUNT_BLOCKED';
  else if (!faceVerified) requiredAction = 'FACE_VERIFY';
  else if (!otp || otp.status !== 'VERIFIED') requiredAction = 'OTP_VERIFY';
  else if (!grant) requiredAction = 'PASSWORD_LOGIN';

  return {
    passwordVerified: true,
    faceStatus: faceVerified ? 'VERIFIED' : 'NOT_VERIFIED',
    otpStatus: otp?.status ?? 'NOT_STARTED',
    grantValid: Boolean(grant),
    grantExpiresAt: grant?.expiresAt ?? null,
    activeBlock: activeBlock ? { blockedUntil: activeBlock.blockedUntil } : null,
    requiredAction,
  };
}
