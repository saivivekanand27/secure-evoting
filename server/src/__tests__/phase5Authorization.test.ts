import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RSABSSA } from '@cloudflare/blindrsa-ts';
import { prisma } from '../config/database.js';
import { systemClock } from '../lib/clock.js';
import { generateElectionKeyMaterial, importSigningPublicKey } from '../lib/votingKeys.js';
import { authorizeVotingCredential } from '../services/votingAuthorization.service.js';

describe('Phase 5 authorization', () => {
  it('consumes one grant, creates one participation, and is idempotent for the same blinding', async () => {
    const admin = await prisma.adminUser.create({
      data: { fullName: 'Auth Admin', email: 'auth-admin@example.test', passwordHash: 'test-hash' },
    });
    const voter = await prisma.voter.create({
      data: { fullName: 'Auth Voter', voterId: 'AUTH-VOTE-001', email: 'auth-vote@example.test', passwordHash: 'test-hash' },
    });
    const now = new Date();
    const election = await prisma.election.create({
      data: {
        title: 'Authorization Election',
        status: 'PUBLISHED',
        startTime: new Date(now.getTime() - 60_000),
        endTime: new Date(now.getTime() + 60 * 60_000),
        createdById: admin.id,
      },
    });
    await prisma.electionVoter.create({
      data: { electionId: election.id, voterId: voter.id, addedById: admin.id },
    });
    const material = await generateElectionKeyMaterial(election.id);
    await prisma.electionKeys.create({
      data: {
        electionId: election.id,
        signingPublicKey: material.signingPublicKey,
        signingPrivateKeyEnc: material.signingPrivateKeyEnc,
        signingPrivateIv: material.signingPrivateIv,
        signingPrivateTag: material.signingPrivateTag,
        encryptionPublicKey: material.encryptionPublicKey,
        encryptionPrivateKeyEnc: material.encryptionPrivateKeyEnc,
        encryptionPrivateIv: material.encryptionPrivateIv,
        encryptionPrivateTag: material.encryptionPrivateTag,
        keyVersion: material.keyVersion,
        signingKeyFingerprint: material.signingKeyFingerprint,
        encryptionKeyFingerprint: material.encryptionKeyFingerprint,
      },
    });

    const face = await prisma.faceAttempt.create({
      data: { voterId: voter.id, kind: 'VERIFICATION', outcome: 'PASSED', expiresAt: new Date(now.getTime() + 60_000) },
    });
    const otp = await prisma.otpChallenge.create({
      data: {
        voterId: voter.id,
        faceAttemptId: face.id,
        codeHash: 'test',
        status: 'VERIFIED',
        expiresAt: new Date(now.getTime() + 60_000),
        attempts: 1,
        maxAttempts: 3,
        resendCount: 0,
        lastSentAt: now,
        verifiedAt: now,
        riskLevelAtIssue: 'MEDIUM',
      },
    });
    await prisma.authGrant.create({
      data: {
        voterId: voter.id,
        otpChallengeId: otp.id,
        faceAttemptId: face.id,
        riskScore: 30,
        riskLevel: 'MEDIUM',
        issuedAt: now,
        expiresAt: new Date(now.getTime() + 5 * 60_000),
      },
    });

    const publicKey = await importSigningPublicKey(material.signingPublicKey);
    const suite = RSABSSA.SHA384.PSS.Deterministic();
    const blindedMessages = await Promise.all(
      [1, 2, 3].map(async () => {
        const prepared = suite.prepare(crypto.randomBytes(32));
        const { blindedMsg } = await suite.blind(publicKey, prepared);
        return Buffer.from(blindedMsg).toString('base64');
      }),
    );
    const attempts = await Promise.allSettled(
      blindedMessages.map((blindedMessage) => authorizeVotingCredential({
        voterId: voter.id,
        electionId: election.id,
        blindedMessage,
        ipHash: null,
        clock: systemClock,
      })),
    );
    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(2);
    const winningIndex = attempts.findIndex((attempt) => attempt.status === 'fulfilled');
    expect(winningIndex).toBeGreaterThanOrEqual(0);
    for (const attempt of attempts.filter((result) => result.status === 'rejected')) {
      expect(attempt.reason).toMatchObject({ code: 'ALREADY_AUTHORIZED' });
    }

    expect(await prisma.electionParticipation.count({ where: { electionId: election.id, voterId: voter.id } })).toBe(1);
    expect(await prisma.authGrant.count({ where: { voterId: voter.id, consumedAt: { not: null } } })).toBe(1);

    const winningMessage = blindedMessages[winningIndex]!;
    const repeated = await authorizeVotingCredential({
      voterId: voter.id,
      electionId: election.id,
      blindedMessage: winningMessage,
      ipHash: null,
      clock: systemClock,
    });
    expect(repeated.blindSignature).toBe(
      (attempts[winningIndex] as PromiseFulfilledResult<{ blindSignature: string }>).value.blindSignature,
    );

    const prepared = suite.prepare(crypto.randomBytes(32));
    const { blindedMsg } = await suite.blind(publicKey, prepared);
    const different = Buffer.from(blindedMsg).toString('base64');
    await expect(authorizeVotingCredential({
      voterId: voter.id,
      electionId: election.id,
      blindedMessage: different,
      ipHash: null,
      clock: systemClock,
    })).rejects.toMatchObject({ code: 'ALREADY_AUTHORIZED' });
  });
});
