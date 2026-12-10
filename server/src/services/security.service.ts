import type { Prisma, SecurityEventType, SecuritySeverity } from '@prisma/client';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import type { IClock } from '../lib/clock.js';
import { collectVoterSignals, ipHashFor } from '../lib/risk/signalCollector.js';
import { scoreSignals, type RiskContribution, type RiskResult } from '../lib/risk/engine.js';
import { RISK_CONFIG } from '../config/risk.js';

export function getIpHash(reqIp: string | undefined): string | null {
  if (!reqIp) return null;
  return ipHashFor(reqIp, env.RISK_IP_HMAC_SECRET);
}

export async function recordSecurityEvent(input: {
  voterId?: string | null;
  type: SecurityEventType;
  severity: SecuritySeverity;
  ipHash?: string | null;
  metadata?: Prisma.InputJsonValue;
}, tx: Prisma.TransactionClient = prisma) {
  await tx.securityEvent.create({
    data: {
      voterId: input.voterId ?? undefined,
      type: input.type,
      severity: input.severity,
      ipHash: input.ipHash ?? undefined,
      metadata: input.metadata ?? undefined,
    },
  });
}

export async function evaluateRisk(voterId: string, context: 'FACE_CHALLENGE'|'FACE_VERIFY'|'OTP_SEND'|'OTP_VERIFY'|'GRANT'|'ON_DEMAND', ipHash: string | null, clock: IClock, persist = true): Promise<RiskResult> {
  if (context === 'ON_DEMAND') {
    const cutoff = new Date(clock.now().getTime() - 5_000);
    const recent = await prisma.riskAssessment.findFirst({
      where: { voterId, context: 'ON_DEMAND', createdAt: { gt: cutoff } },
      orderBy: { createdAt: 'desc' },
    });
    if (recent) return {
      score: recent.score,
      level: recent.level,
      action: recent.action,
      contributions: (recent.signals as unknown as RiskContribution[]) ?? [],
    };
  }
  const contributions = await collectVoterSignals(voterId, ipHash, clock);
  const result = scoreSignals(contributions, RISK_CONFIG.classifications);
  if (persist && (result.level !== 'LOW' || context === 'OTP_SEND' || context === 'GRANT')) {
    await prisma.riskAssessment.create({
      data: {
        voterId,
        context,
        score: result.score,
        level: result.level,
        action: result.action,
        signals: result.contributions as unknown as Prisma.InputJsonValue,
      },
    });
  }
  if (result.level !== 'LOW') {
    await recordSecurityEvent({
      voterId,
      type: 'RISK_ELEVATED',
      severity: result.level === 'HIGH' ? 'CRITICAL' : 'WARNING',
      ipHash,
      metadata: { level: result.level },
    });
  }
  return result;
}

export async function hasActiveBlock(voterId: string, clock: IClock) {
  return prisma.accountBlock.findFirst({
    where: { voterId, liftedAt: null, blockedUntil: { gt: clock.now() } },
    orderBy: { blockedUntil: 'desc' },
  });
}
