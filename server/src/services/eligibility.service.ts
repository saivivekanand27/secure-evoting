import { prisma } from '../config/database.js';
import { PAGINATION } from '../config/constants.js';
import { InvalidTransitionError, NotFoundError, ValidationError } from '../utils/errors.js';
import { logAdminAction } from './audit.service.js';
import type { IClock } from '../lib/clock.js';
import { resolveElectionStatus } from '../lib/electionStatus.js';

export async function listEligibleVoters(electionId: string, search: string | undefined, page: number, pageSize: number) {
  const election = await prisma.election.findUnique({ where: { id: electionId } });
  if (!election) throw new NotFoundError('Election not found');
  const where = {
    electionId,
    ...(search
      ? { voter: { OR: [{ fullName: { contains: search, mode: 'insensitive' as const } }, { voterId: { contains: search, mode: 'insensitive' as const } }, { email: { contains: search, mode: 'insensitive' as const } }] } }
      : {}),
  };
  const [items, total] = await Promise.all([
    prisma.electionVoter.findMany({
      where,
      orderBy: { voter: { fullName: 'asc' } },
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: { voter: { select: { id: true, fullName: true, voterId: true, email: true, status: true } } },
    }),
    prisma.electionVoter.count({ where }),
  ]);
  const voterIds = items.map((item) => item.voter.id);
  const participations = await prisma.electionParticipation.findMany({
    where: { electionId, voterId: { in: voterIds } },
    select: { voterId: true },
  });
  const issued = new Set(participations.map((item) => item.voterId));
  return {
    items: items.map((item) => ({ ...item.voter, credentialIssued: issued.has(item.voter.id) })),
    pagination: { page, pageSize, total, totalPages: Math.ceil(total / pageSize) },
  };
}

export async function addEligibleVoters(electionId: string, adminId: string, voterIds: string[], clock: IClock) {
  if (voterIds.length > PAGINATION.MAX_ELIGIBLE_VOTER_BATCH) throw new ValidationError(`A maximum of ${PAGINATION.MAX_ELIGIBLE_VOTER_BATCH} voter IDs is allowed per batch`);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${electionId} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id: electionId } });
    if (!election) throw new NotFoundError('Election not found');
    const effectiveStatus = resolveElectionStatus(election, clock.now());
    if (effectiveStatus !== 'DRAFT' && effectiveStatus !== 'SCHEDULED') {
      throw new InvalidTransitionError('Eligibility is only editable while DRAFT or SCHEDULED');
    }

    const activeVoters = await tx.voter.findMany({ where: { id: { in: voterIds }, status: 'ACTIVE' }, select: { id: true } });
    const activeIds = new Set(activeVoters.map((voter) => voter.id));
    const existing = await tx.electionVoter.findMany({ where: { electionId, voterId: { in: voterIds } }, select: { voterId: true } });
    const existingIds = new Set(existing.map((entry) => entry.voterId));
    const idsToAdd = voterIds.filter((id) => activeIds.has(id) && !existingIds.has(id));

    await tx.electionVoter.createMany({ data: idsToAdd.map((voterId) => ({ electionId, voterId, addedById: adminId })), skipDuplicates: true });
    await logAdminAction(tx, {
      adminId,
      action: 'eligibility.add',
      entityType: 'ElectionVoter',
      electionId,
      metadata: { requested: voterIds.length, added: idsToAdd.length, skipped: voterIds.length - idsToAdd.length },
    });

    const invalid = voterIds.filter((id) => !activeIds.has(id)).length;
    const skipped = voterIds.filter((id) => activeIds.has(id) && existingIds.has(id)).length;
    return { added: idsToAdd.length, skipped, invalid };
  });
}

export async function addAllActive(electionId: string, adminId: string, clock: IClock) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${electionId} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id: electionId } });
    if (!election) throw new NotFoundError('Election not found');
    const effectiveStatus = resolveElectionStatus(election, clock.now());
    if (effectiveStatus !== 'DRAFT' && effectiveStatus !== 'SCHEDULED') throw new InvalidTransitionError('Eligibility is only editable while DRAFT or SCHEDULED');

    const activeVoters = await tx.voter.findMany({ where: { status: 'ACTIVE' }, select: { id: true } });
    const existing = await tx.electionVoter.findMany({ where: { electionId }, select: { voterId: true } });
    const existingIds = new Set(existing.map((entry) => entry.voterId));
    const idsToAdd = activeVoters.map((voter) => voter.id).filter((id) => !existingIds.has(id));
    await tx.electionVoter.createMany({ data: idsToAdd.map((voterId) => ({ electionId, voterId, addedById: adminId })), skipDuplicates: true });
    await logAdminAction(tx, {
      adminId,
      action: 'eligibility.add-all-active',
      entityType: 'ElectionVoter',
      electionId,
      metadata: { added: idsToAdd.length, skipped: activeVoters.length - idsToAdd.length },
    });
    return { added: idsToAdd.length, skipped: activeVoters.length - idsToAdd.length, invalid: 0 };
  });
}

export async function removeEligibleVoter(electionId: string, voterId: string, adminId: string, clock: IClock) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${electionId} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id: electionId } });
    if (!election) throw new NotFoundError('Election not found');
    const effectiveStatus = resolveElectionStatus(election, clock.now());
    if (effectiveStatus !== 'DRAFT' && effectiveStatus !== 'SCHEDULED') throw new InvalidTransitionError('Eligibility is only editable while DRAFT or SCHEDULED');

    const deleted = await tx.electionVoter.deleteMany({ where: { electionId, voterId } });
    if (deleted.count === 0) throw new NotFoundError('Eligible voter assignment not found');
    await logAdminAction(tx, {
      adminId,
      action: 'eligibility.remove',
      entityType: 'ElectionVoter',
      entityId: voterId,
      electionId,
    });
  });
}
