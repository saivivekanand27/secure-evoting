import type { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { PAGINATION } from '../config/constants.js';
import { effectiveStatusWhere } from '../lib/electionStatus.js';
import type { IClock } from '../lib/clock.js';
import { NotFoundError, ValidationError } from '../utils/errors.js';
import { logAdminAction } from './audit.service.js';

export async function listVoters(input: { search?: string; status?: 'ACTIVE' | 'SUSPENDED'; sort: 'createdAt' | 'fullName' | 'voterId' | 'email'; order: 'asc' | 'desc'; page: number; pageSize: number }, clock: IClock) {
  const where: Prisma.VoterWhereInput = {
    ...(input.status ? { status: input.status } : {}),
    ...(input.search
      ? { OR: [{ fullName: { contains: input.search, mode: 'insensitive' } }, { voterId: { contains: input.search, mode: 'insensitive' } }, { email: { contains: input.search, mode: 'insensitive' } }] }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.voter.findMany({
      where,
      orderBy: { [input.sort]: input.order },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      select: { id: true, fullName: true, voterId: true, email: true, status: true, createdAt: true, updatedAt: true, faceProfile: { select: { id: true } } },
    }),
    prisma.voter.count({ where }),
  ]);
  const now = clock.now();
  const activeBlocks = await prisma.accountBlock.findMany({
    where: { voterId: { in: items.map((item) => item.id) }, liftedAt: null, blockedUntil: { gt: now } },
    select: { voterId: true, blockedUntil: true },
  });
  const blockedUntilByVoter = new Map(activeBlocks.map((block) => [block.voterId, block.blockedUntil]));
  return {
    items: items.map((voter) => ({
      id: voter.id,
      fullName: voter.fullName,
      voterId: voter.voterId,
      email: voter.email,
      status: voter.status,
      createdAt: voter.createdAt,
      updatedAt: voter.updatedAt,
      faceEnrolled: Boolean(voter.faceProfile),
      blockedUntil: blockedUntilByVoter.get(voter.id) ?? null,
    })),
    pagination: { page: input.page, pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) },
  };
}

export async function setVoterStatus(voterId: string, status: 'ACTIVE' | 'SUSPENDED', adminId: string) {
  return prisma.$transaction(async (tx) => {
    const voter = await tx.voter.findUnique({ where: { id: voterId } });
    if (!voter) throw new NotFoundError('Voter not found');
    if (voter.status === status) return voter;

    const updated = await tx.voter.update({ where: { id: voterId }, data: { status } });
    await logAdminAction(tx, {
      adminId,
      action: 'voter.status.update',
      entityType: 'Voter',
      entityId: voterId,
      metadata: { status },
    });
    return updated;
  });
}

export async function listAuditLogs(input: { entityType?: string; entityId?: string; electionId?: string; page: number; pageSize: number }) {
  const where: Prisma.AdminAuditLogWhereInput = {
    ...(input.entityType ? { entityType: input.entityType } : {}),
    ...(input.entityId ? { entityId: input.entityId } : {}),
    ...(input.electionId ? { electionId: input.electionId } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.adminAuditLog.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: { admin: { select: { id: true, fullName: true, email: true } } },
    }),
    prisma.adminAuditLog.count({ where }),
  ]);
  return { items, pagination: { page: input.page, pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) } };
}

export async function getExtendedDashboard(clock: IClock) {
  const now = clock.now();
  const [totalVoters, activeVoters, suspendedVoters, draft, scheduled, active, closed, totalEligibility, enrolledCount, verificationPassed24h, verificationFailed24h, credentialsIssued, ballotsRecorded, talliesStored] = await Promise.all([
    prisma.voter.count(),
    prisma.voter.count({ where: { status: 'ACTIVE' } }),
    prisma.voter.count({ where: { status: 'SUSPENDED' } }),
    prisma.election.count({ where: effectiveStatusWhere('DRAFT', now) }),
    prisma.election.count({ where: effectiveStatusWhere('SCHEDULED', now) }),
    prisma.election.count({ where: effectiveStatusWhere('ACTIVE', now) }),
    prisma.election.count({ where: effectiveStatusWhere('CLOSED', now) }),
    prisma.electionVoter.count(),
    prisma.faceProfile.count(),
    prisma.faceAttempt.count({ where: { kind: 'VERIFICATION', outcome: 'PASSED', createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) } } }),
    prisma.faceAttempt.count({ where: { kind: 'VERIFICATION', outcome: { in: ['NO_FACE', 'MULTIPLE_FACES', 'LOW_QUALITY', 'LIVENESS_FAILED', 'NOT_MATCHED', 'SERVICE_ERROR'] }, createdAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) } } }),
    prisma.electionParticipation.count(),
    prisma.ballot.count(),
    prisma.electionTally.count(),
  ]);
  return { totalVoters, activeVoters, suspendedVoters, elections: { draft, scheduled, active, closed }, totalEligibilityAssignments: totalEligibility, faceEnrolled: enrolledCount, faceEnrollmentCoverage: totalVoters === 0 ? 0 : enrolledCount / totalVoters, faceVerificationPassed24h: verificationPassed24h, faceVerificationFailed24h: verificationFailed24h, credentialsIssued, ballotsRecorded, talliesStored };
}

export function validatePage(page: number, pageSize: number) {
  if (page < 1) throw new ValidationError('page must be at least 1');
  if (pageSize < 1 || pageSize > PAGINATION.MAX_PAGE_SIZE) throw new ValidationError(`pageSize must be between 1 and ${PAGINATION.MAX_PAGE_SIZE}`);
}
