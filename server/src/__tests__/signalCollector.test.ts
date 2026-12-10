import { describe, expect, it } from 'vitest';
import { prisma } from '../config/database.js';
import { systemClock } from '../lib/clock.js';
import { collectVoterSignals } from '../lib/risk/signalCollector.js';

async function voter(suffix: string) {
  return prisma.voter.create({
    data: {
      fullName: `Signal ${suffix}`,
      voterId: `SIGNAL-${suffix}`,
      email: `signal-${suffix.toLowerCase()}@example.test`,
      passwordHash: 'test-hash',
    },
  });
}

async function event(
  voterId: string,
  type:
    | 'OTP_FAILED'
    | 'OTP_LOCKED'
    | 'FACE_CHALLENGE_REQUESTED'
    | 'OTP_REQUESTED'
    | 'LOGIN_SUCCESS'
    | 'DUPLICATE_FACE_ATTEMPT'
    | 'VOTE_DUPLICATE_ATTEMPT'
    | 'LOGIN_FAILED',
  ipHash: string | null = null,
  createdAt = new Date(),
) {
  await prisma.securityEvent.create({
    data: { voterId, type, severity: 'WARNING', ipHash, createdAt },
  });
}

describe('risk signal collection', () => {
  it.each([
    [1, 5],
    [2, 15],
    [3, 25],
  ])('scores %i face failures as +%i', async (count, points) => {
    const account = await voter(`FACE-${count}`);
    for (let index = 0; index < count; index += 1) {
      await prisma.faceAttempt.create({
        data: {
          voterId: account.id,
          kind: 'VERIFICATION',
          outcome: index === 0 ? 'NO_FACE' : 'LOW_QUALITY',
        },
      });
    }

    expect(await collectVoterSignals(account.id, null, systemClock)).toContainEqual({
      name: 'face_verification_failures_15m',
      value: count,
      points,
    });
  });

  it.each([
    [1, 5],
    [2, 15],
    [3, 25],
  ])('scores %i OTP failures as +%i', async (count, points) => {
    const account = await voter(`OTP-${count}`);
    for (let index = 0; index < count; index += 1) await event(account.id, 'OTP_FAILED');

    expect(await collectVoterSignals(account.id, null, systemClock)).toContainEqual({
      name: 'otp_failed_attempts_15m',
      value: count,
      points,
    });
  });

  it('caps OTP-lock points and applies the strong-auth burst threshold', async () => {
    const account = await voter('LOCK-BURST');
    for (let index = 0; index < 3; index += 1) await event(account.id, 'OTP_LOCKED');
    for (let index = 0; index < 9; index += 1)
      await event(account.id, index % 2 ? 'OTP_REQUESTED' : 'FACE_CHALLENGE_REQUESTED');

    const signals = await collectVoterSignals(account.id, null, systemClock);
    expect(signals).toContainEqual({ name: 'otp_locked_15m', value: 3, points: 10 });
    expect(signals).toContainEqual({ name: 'strong_auth_request_burst_5m', value: 9, points: 20 });
  });

  it('detects an unseen login network and three distinct recent networks', async () => {
    const account = await voter('NETWORKS');
    await event(account.id, 'LOGIN_SUCCESS', 'old-network', new Date(Date.now() - 2 * 60 * 60_000));
    await event(account.id, 'LOGIN_SUCCESS', 'network-a');
    await event(account.id, 'LOGIN_SUCCESS', 'network-b');
    await event(account.id, 'LOGIN_SUCCESS', 'network-c');

    const signals = await collectVoterSignals(account.id, 'new-network', systemClock);
    expect(signals).toContainEqual({ name: 'new_login_network', value: 1, points: 5 });
    expect(signals).toContainEqual({
      name: 'rapid_distinct_login_networks_1h',
      value: 3,
      points: 15,
    });
  });

  it('detects duplicate-face events and prior blocks', async () => {
    const account = await voter('BLOCK-DUPLICATE');
    await event(account.id, 'DUPLICATE_FACE_ATTEMPT');
    const assessment = await prisma.riskAssessment.create({
      data: {
        voterId: account.id,
        context: 'ON_DEMAND',
        score: 60,
        level: 'HIGH',
        action: 'BLOCK',
        signals: [],
      },
    });
    await prisma.accountBlock.create({
      data: {
        voterId: account.id,
        reason: 'test',
        riskAssessmentId: assessment.id,
        blockedAt: new Date(),
        blockedUntil: new Date(Date.now() + 60_000),
      },
    });

    const signals = await collectVoterSignals(account.id, null, systemClock);
    expect(signals).toContainEqual({ name: 'recent_duplicate_face_attempt', value: 1, points: 30 });
    expect(signals).toContainEqual({ name: 'prior_account_blocks_24h', value: 1, points: 15 });
  });

  it('counts duplicate-vote attempts at 50 points each for 24 hours', async () => {
    const account = await voter('VOTE-DUPLICATE');
    await event(account.id, 'VOTE_DUPLICATE_ATTEMPT');
    await event(account.id, 'VOTE_DUPLICATE_ATTEMPT');
    const signals = await collectVoterSignals(account.id, null, systemClock);
    expect(signals).toContainEqual({
      name: 'duplicate_vote_attempts_24h',
      value: 2,
      points: 100,
    });
  });

  it('detects credential stuffing from one hashed network across three voters', async () => {
    const accounts = await Promise.all([voter('SPRAY-1'), voter('SPRAY-2'), voter('SPRAY-3')]);
    for (const account of accounts) await event(account.id, 'LOGIN_FAILED', 'network-hash');

    const signals = await collectVoterSignals(accounts[0]!.id, 'network-hash', systemClock);
    expect(signals).toContainEqual({
      name: 'credential_stuffing_from_network_15m',
      value: 3,
      points: 30,
    });
  });
});
