import type { Request } from 'express';
import type { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import type { IClock } from '../lib/clock.js';
import type { IMailer } from '../lib/mailer.js';
import {
  evaluateRisk,
  hasActiveBlock,
  recordSecurityEvent,
  getIpHash,
} from './security.service.js';
import { BlockedError } from '../utils/errors.js';
import { RiskEvaluationError } from '../utils/errors.js';
import { RISK_CONFIG } from '../config/risk.js';

export async function riskGate(
  req: Request,
  context: 'FACE_CHALLENGE' | 'FACE_VERIFY' | 'OTP_SEND' | 'OTP_VERIFY' | 'GRANT',
  clock: IClock,
) {
  if (!req.user) throw new Error('Authentication required');
  const ipHash = getIpHash(req.ip);
  let active;
  try {
    active = await hasActiveBlock(req.user.id, clock);
  } catch {
    throw new RiskEvaluationError();
  }
  if (active) throw new BlockedError(active.blockedUntil);

  let result;
  try {
    result = await evaluateRisk(req.user.id, context, ipHash, clock, true);
  } catch {
    const error = new Error('Risk evaluation unavailable');
    Object.assign(error, { statusCode: 503, code: 'RISK_EVALUATION_FAILED' });
    throw error;
  }
  if (result.level === 'HIGH') {
    await createSingleBlock(req.user.id, ipHash, context, clock, req.app.locals.mailer as IMailer);
  }
  return result;
}

export async function createSingleBlock(
  voterId: string,
  ipHash: string | null,
  context: 'FACE_CHALLENGE' | 'FACE_VERIFY' | 'OTP_SEND' | 'OTP_VERIFY' | 'GRANT',
  clock: IClock,
  mailer: IMailer,
) {
  const now = clock.now();
  const assessment = await prisma.riskAssessment.findFirst({
    where: { voterId, context, level: 'HIGH' },
    orderBy: { createdAt: 'desc' },
  });
  if (!assessment) throw new Error('Risk assessment unavailable');

  const created = await prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${voterId}))`;
    const active = await tx.accountBlock.findFirst({
      where: { voterId, liftedAt: null, blockedUntil: { gt: now } },
    });
    if (active) return null;

    const priorCount = await tx.accountBlock.count({ where: { voterId } });
    const durationMinutes = Math.min(
      RISK_CONFIG.priorBlockBaseMinutes * 2 ** priorCount,
      RISK_CONFIG.priorBlockDoubleMaximumHours * 60,
    );
    const blockedUntil = new Date(now.getTime() + durationMinutes * 60_000);
    const block = await tx.accountBlock.create({
      data: {
        voterId,
        reason: 'HIGH risk authentication activity',
        riskAssessmentId: assessment.id,
        blockedAt: now,
        blockedUntil,
      },
    });
    await recordSecurityEvent(
      {
        voterId,
        type: 'ACCOUNT_BLOCKED',
        severity: 'CRITICAL',
        ipHash,
        metadata: { blockedUntil },
      },
      tx as Prisma.TransactionClient,
    );
    return block;
  });

  if (created) {
    const voter = await prisma.voter.findUnique({
      where: { id: voterId },
      select: { email: true },
    });
    if (voter) {
      try {
        await mailer.sendSecurityAlert(voter.email, created.blockedUntil);
        await recordSecurityEvent({
          voterId,
          type: 'SECURITY_ALERT_SENT',
          severity: 'INFO',
          ipHash,
        });
      } catch {
        await recordSecurityEvent({
          voterId,
          type: 'SECURITY_ALERT_SENT',
          severity: 'WARNING',
          ipHash,
          metadata: { deliveryFailed: true },
        });
      }
    }
  }
  throw new BlockedError(created?.blockedUntil ?? now);
}
