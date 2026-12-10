import type { AdminUser } from '@prisma/client';
import { prisma } from '../config/database.js';
import { NotFoundError } from '../utils/errors.js';
import type { IClock } from '../lib/clock.js';

type SafeAdmin = Omit<AdminUser, 'passwordHash'>;

interface DashboardSummary {
  totalVoters: number;
  activeVoters: number;
  suspendedVoters: number;
  activeBlocks: number;
  failedLogins24h: number;
  failedFace24h: number;
  failedOtp24h: number;
  suspiciousEvents24h: number;
  riskDistribution24h: Record<string, number>;
}

export async function getAdminDashboardSummary(clock: IClock): Promise<DashboardSummary> {
  const now = clock.now();
  const since = new Date(now.getTime() - 24 * 60 * 60_000);
  const [totalVoters, activeVoters, suspendedVoters, activeBlocks, failedLogins24h, failedFace24h, failedOtp24h, suspiciousEvents24h, riskGroups] = await Promise.all([
    prisma.voter.count(),
    prisma.voter.count({ where: { status: 'ACTIVE' } }),
    prisma.voter.count({ where: { status: 'SUSPENDED' } }),
    prisma.accountBlock.count({ where: { liftedAt: null, blockedUntil: { gt: now } } }),
    prisma.securityEvent.count({ where: { type: { in: ['LOGIN_FAILED','ADMIN_LOGIN_FAILED'] }, createdAt: { gt: since } } }),
    prisma.securityEvent.count({ where: { type: 'FACE_VERIFICATION_FAILED', createdAt: { gt: since } } }),
    prisma.securityEvent.count({ where: { type: { in: ['OTP_FAILED','OTP_LOCKED'] }, createdAt: { gt: since } } }),
    prisma.securityEvent.count({ where: { severity: { in: ['WARNING','CRITICAL'] }, createdAt: { gt: since } } }),
    prisma.riskAssessment.groupBy({ by: ['level'], where: { createdAt: { gt: since } }, _count: { level: true } }),
  ]);

  const riskDistribution24h: Record<string, number> = { LOW: 0, MEDIUM: 0, HIGH: 0 };
  for (const row of riskGroups) riskDistribution24h[row.level] = row._count.level;
  return { totalVoters, activeVoters, suspendedVoters, activeBlocks, failedLogins24h, failedFace24h, failedOtp24h, suspiciousEvents24h, riskDistribution24h };
}

export async function getAdminProfile(adminId: string): Promise<SafeAdmin> {
  const admin = await prisma.adminUser.findUnique({ where: { id: adminId } });

  if (!admin) {
    throw new NotFoundError('Admin not found');
  }

  const safeAdmin = Object.fromEntries(
    Object.entries(admin).filter(([key]) => key !== 'passwordHash'),
  ) as unknown as SafeAdmin;
  return safeAdmin;
}
