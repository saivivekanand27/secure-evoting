import { prisma } from '../../config/database.js';
import type { IClock } from '../clock.js';
import type { RiskContribution } from './engine.js';
import { createHmac } from 'node:crypto';
import { RISK_CONFIG } from '../../config/risk.js';

export function ipHashFor(ip: string, secret: string): string {
  return createHmac('sha256', secret).update(ip).digest('hex');
}

export async function collectVoterSignals(
  voterId: string,
  ipHash: string | null,
  clock: IClock,
): Promise<RiskContribution[]> {
  const now = clock.now();
  const { windowsMinutes, authBurstThreshold } = RISK_CONFIG;
  const since = (minutes: number) => new Date(now.getTime() - minutes * 60_000);
  const faceSince = since(windowsMinutes.faceFailures);
  const otpSince = since(windowsMinutes.otpFailures);
  const burstSince = since(windowsMinutes.authBurst);
  const networkSince = since(windowsMinutes.recentLoginNetworks);
  const duplicateSince = since(windowsMinutes.duplicateFace);
  const priorBlockSince = since(windowsMinutes.priorBlocks);
  const sprayingSince = since(windowsMinutes.spraying);
  const duplicateVoteSince = since(24 * 60);

  const [
    faceFailures,
    otpFailures,
    otpLocked,
    authBursts,
    duplicate,
    priorBlocks,
    successfulLogins,
    networkValues,
    sprayingRows,
    duplicateVoteAttempts,
  ] = await Promise.all([
    prisma.faceAttempt.count({
      where: {
        voterId,
        kind: 'VERIFICATION',
        outcome: { in: ['NOT_MATCHED', 'NO_FACE', 'MULTIPLE_FACES', 'LOW_QUALITY'] },
        createdAt: { gt: faceSince },
      },
    }),
    prisma.securityEvent.count({
      where: { voterId, type: 'OTP_FAILED', createdAt: { gt: otpSince } },
    }),
    prisma.securityEvent.count({
      where: { voterId, type: 'OTP_LOCKED', createdAt: { gt: otpSince } },
    }),
    Promise.all([
      prisma.securityEvent.count({
        where: { voterId, type: 'FACE_CHALLENGE_REQUESTED', createdAt: { gt: burstSince } },
      }),
      prisma.securityEvent.count({
        where: { voterId, type: 'OTP_REQUESTED', createdAt: { gt: burstSince } },
      }),
    ]),
    prisma.securityEvent.count({
      where: { voterId, type: 'DUPLICATE_FACE_ATTEMPT', createdAt: { gt: duplicateSince } },
    }),
    prisma.accountBlock.count({ where: { voterId, blockedAt: { gt: priorBlockSince } } }),
    prisma.securityEvent.findMany({
      where: { voterId, type: 'LOGIN_SUCCESS', ipHash: { not: null }, createdAt: { lt: now } },
      select: { ipHash: true },
      distinct: ['ipHash'],
    }),
    prisma.securityEvent.findMany({
      where: {
        voterId,
        type: 'LOGIN_SUCCESS',
        ipHash: { not: null },
        createdAt: { gt: networkSince },
      },
      select: { ipHash: true },
      distinct: ['ipHash'],
      take: 100,
    }),
    ipHash
      ? prisma.securityEvent.findMany({
          where: {
            ipHash,
            type: { in: ['LOGIN_FAILED', 'FACE_VERIFICATION_FAILED', 'OTP_FAILED'] },
            createdAt: { gt: sprayingSince },
            voterId: { not: null },
          },
          select: { voterId: true },
          distinct: ['voterId'],
          take: 100,
        })
      : Promise.resolve([]),
    prisma.securityEvent.count({
      where: { voterId, type: 'VOTE_DUPLICATE_ATTEMPT', createdAt: { gt: duplicateVoteSince } },
    }),
  ]);

  const contributions: RiskContribution[] = [];
  const facePoints = faceFailures <= 0 ? 0 : faceFailures === 1 ? 5 : faceFailures === 2 ? 15 : 25;
  if (facePoints)
    contributions.push({
      name: 'face_verification_failures_15m',
      value: faceFailures,
      points: facePoints,
    });
  const otpPoints = otpFailures <= 0 ? 0 : otpFailures === 1 ? 5 : otpFailures === 2 ? 15 : 25;
  if (otpPoints)
    contributions.push({ name: 'otp_failed_attempts_15m', value: otpFailures, points: otpPoints });
  if (otpLocked > 0)
    contributions.push({
      name: 'otp_locked_15m',
      value: otpLocked,
      points: Math.min(10, otpLocked * 5),
    });
  const burstCount = authBursts[0] + authBursts[1];
  if (burstCount > authBurstThreshold)
    contributions.push({ name: 'strong_auth_request_burst_5m', value: burstCount, points: 20 });
  if (
    ipHash &&
    successfulLogins.length > 0 &&
    !successfulLogins.some((row) => row.ipHash === ipHash)
  ) {
    contributions.push({ name: 'new_login_network', value: 1, points: 5 });
  }
  if (networkValues.length >= 3)
    contributions.push({
      name: 'rapid_distinct_login_networks_1h',
      value: networkValues.length,
      points: 15,
    });
  if (duplicate > 0)
    contributions.push({ name: 'recent_duplicate_face_attempt', value: duplicate, points: 30 });
  if (priorBlocks > 0)
    contributions.push({ name: 'prior_account_blocks_24h', value: priorBlocks, points: 15 });
  if (duplicateVoteAttempts > 0)
    contributions.push({
      name: 'duplicate_vote_attempts_24h',
      value: duplicateVoteAttempts,
      points: Math.min(100, duplicateVoteAttempts * RISK_CONFIG.duplicateVoteAttemptsWeight),
    });
  if (sprayingRows.length >= 3)
    contributions.push({
      name: 'credential_stuffing_from_network_15m',
      value: sprayingRows.length,
      points: 30,
    });

  return contributions;
}
