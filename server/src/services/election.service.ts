import type { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { ELECTION } from '../config/constants.js';
import { effectiveStatusWhere, resolveElectionStatus, type EffectiveStatus } from '../lib/electionStatus.js';
import type { IClock } from '../lib/clock.js';
import { InvalidTransitionError, NotFoundError, ServiceUnavailableError, ValidationError } from '../utils/errors.js';
import { logAdminAction } from './audit.service.js';
import { generateElectionKeyMaterial } from '../lib/votingKeys.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';

export interface ElectionInput {
  title: string;
  description?: string;
  startTime: string;
  endTime: string;
}

export async function listAdminElections(input: {
  status?: EffectiveStatus;
  search?: string;
  sort: 'createdAt' | 'startTime' | 'endTime' | 'title';
  order: 'asc' | 'desc';
  page: number;
  pageSize: number;
}, clock: IClock) {
  const now = clock.now();
  const base: Prisma.ElectionWhereInput = {};
  const statusWhere = input.status ? effectiveStatusWhere(input.status, now) : {};
  const searchWhere: Prisma.ElectionWhereInput = input.search
    ? { OR: [{ title: { contains: input.search, mode: 'insensitive' } }, { description: { contains: input.search, mode: 'insensitive' } }] }
    : {};
  const where: Prisma.ElectionWhereInput = {
    ...base,
    AND: [statusWhere, searchWhere],
  };

  const [rows, total] = await Promise.all([
    prisma.election.findMany({
      where,
      orderBy: { [input.sort]: input.order },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: {
        _count: { select: { candidates: true, voters: true } },
      },
    }),
    prisma.election.count({ where }),
  ]);

  return {
    items: rows.map((election) => ({
      ...election,
      effectiveStatus: resolveElectionStatus(election, now),
      candidateCount: election._count.candidates,
      eligibleVoterCount: election._count.voters,
    })),
    pagination: { page: input.page, pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) },
  };
}

export async function getElection(id: string, clock: IClock) {
  const election = await prisma.election.findUnique({
    where: { id },
    include: { _count: { select: { candidates: true, voters: true } } },
  });
  if (!election) throw new NotFoundError('Election not found');
  return {
    ...election,
    effectiveStatus: resolveElectionStatus(election, clock.now()),
    candidateCount: election._count.candidates,
    eligibleVoterCount: election._count.voters,
  };
}

export async function createElection(adminId: string, input: ElectionInput, clock: IClock) {
  void clock;
  validateTimes(input.startTime, input.endTime);
  return prisma.$transaction(async (tx) => {
    const election = await tx.election.create({
      data: {
        title: input.title,
        description: input.description,
        startTime: new Date(input.startTime),
        endTime: new Date(input.endTime),
        createdById: adminId,
      },
    });
    await logAdminAction(tx, {
      adminId,
      action: 'election.create',
      entityType: 'Election',
      entityId: election.id,
      electionId: election.id,
      metadata: { title: election.title },
    });
    return election;
  });
}

export async function updateElection(id: string, adminId: string, input: ElectionInput, clock: IClock) {
  void clock;
  validateTimes(input.startTime, input.endTime);
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${id} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id } });
    if (!election) throw new NotFoundError('Election not found');
    if (election.status !== 'DRAFT') throw new InvalidTransitionError('Election details can only be edited while DRAFT');

    const updated = await tx.election.update({
      where: { id },
      data: { title: input.title, description: input.description, startTime: new Date(input.startTime), endTime: new Date(input.endTime) },
    });
    await logAdminAction(tx, {
      adminId,
      action: 'election.update',
      entityType: 'Election',
      entityId: id,
      electionId: id,
      metadata: { title: updated.title },
    });
    return updated;
  });
}

export async function deleteElection(id: string, adminId: string) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${id} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id } });
    if (!election) throw new NotFoundError('Election not found');
    if (election.status !== 'DRAFT') throw new InvalidTransitionError('Only DRAFT elections can be deleted');

    await tx.election.delete({ where: { id } });
    await logAdminAction(tx, {
      adminId,
      action: 'election.delete',
      entityType: 'Election',
      entityId: id,
      electionId: id,
      metadata: { title: election.title },
    });
  });
}

export async function transitionElection(id: string, adminId: string, action: 'publish' | 'unpublish' | 'open-now' | 'close', clock: IClock, ledger?: IBlockchainLedger | null) {
  const now = clock.now();
  const generatedKeys = action === 'publish' ? await generateElectionKeyMaterial(id) : null;
  if (action === 'publish' && ledger) {
    try {
      await ledger.registerElection(id);
    } catch (error) {
      throw new ServiceUnavailableError(`Blockchain unavailable: ${error instanceof Error ? error.message : 'unknown chain error'}`);
    }
  }
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${id} FOR UPDATE`;
    const election = await tx.election.findUnique({
      where: { id },
      include: { _count: { select: { candidates: true, voters: true } } },
    });
    if (!election) throw new NotFoundError('Election not found');

    if (action === 'publish') {
      if (election.status !== 'DRAFT') throw new InvalidTransitionError('Only DRAFT elections can be published');
      if (election._count.candidates < ELECTION.MIN_CANDIDATES || election._count.candidates > ELECTION.MAX_CANDIDATES) {
        throw new ValidationError(`Publish requires ${ELECTION.MIN_CANDIDATES}-${ELECTION.MAX_CANDIDATES} candidates`, { candidateCount: election._count.candidates });
      }
      if (election._count.voters < 1) throw new ValidationError('Publish requires at least one eligible voter', { eligibleVoterCount: election._count.voters });
      if (election.startTime <= now) throw new ValidationError('Publish requires startTime to be in the future');
      if (election.endTime <= election.startTime) throw new ValidationError('endTime must be after startTime');
      validateDuration(election.startTime, election.endTime);

      const result = await tx.election.updateMany({
        where: { id, status: 'DRAFT' },
        data: { status: 'PUBLISHED', publishedAt: now },
      });
      if (result.count !== 1) throw new InvalidTransitionError('Election changed concurrently');
      if (!generatedKeys) throw new InvalidTransitionError('Election keys could not be generated');
      await tx.electionKeys.create({
        data: {
          electionId: id,
          signingPublicKey: generatedKeys.signingPublicKey,
          signingPrivateKeyEnc: generatedKeys.signingPrivateKeyEnc,
          signingPrivateIv: generatedKeys.signingPrivateIv,
          signingPrivateTag: generatedKeys.signingPrivateTag,
          encryptionPublicKey: generatedKeys.encryptionPublicKey,
          encryptionPrivateKeyEnc: generatedKeys.encryptionPrivateKeyEnc,
          encryptionPrivateIv: generatedKeys.encryptionPrivateIv,
          encryptionPrivateTag: generatedKeys.encryptionPrivateTag,
          keyVersion: generatedKeys.keyVersion,
          signingKeyFingerprint: generatedKeys.signingKeyFingerprint,
          encryptionKeyFingerprint: generatedKeys.encryptionKeyFingerprint,
        },
      });
      if (ledger) {
        const deployment = await tx.chainDeployment.findFirst({
          where: { status: 'ACTIVE' },
          select: { id: true },
        });
        if (deployment) {
          await tx.electionChain.upsert({
            where: { electionId_deploymentId: { electionId: id, deploymentId: deployment.id } },
            create: { electionId: id, deploymentId: deployment.id },
            update: { registeredAt: now },
          });
        }
      }
    } else if (action === 'unpublish') {
      const result = await tx.election.updateMany({
        where: { id, status: 'PUBLISHED', startTime: { gt: now } },
        data: { status: 'DRAFT', publishedAt: null },
      });
      if (result.count !== 1) throw new InvalidTransitionError('Election can only be unpublished while SCHEDULED');
      await tx.electionKeys.deleteMany({ where: { electionId: id } });
    } else if (action === 'open-now') {
      if (election.status !== 'PUBLISHED' || now >= election.startTime) throw new InvalidTransitionError('Only a SCHEDULED election can be opened now');
      if (election.endTime.getTime() - now.getTime() > ELECTION.MAX_DURATION_MS) {
        throw new InvalidTransitionError('Opening now would exceed the maximum election duration of 30 days');
      }
      const result = await tx.election.updateMany({
        where: { id, status: 'PUBLISHED', startTime: { gt: now } },
        data: { startTime: now },
      });
      if (result.count !== 1) throw new InvalidTransitionError('Election changed concurrently');
    } else {
      if (election.status !== 'PUBLISHED') throw new InvalidTransitionError('Only PUBLISHED elections can be closed');
      const effective = resolveElectionStatus(election, now);
      if (effective !== 'SCHEDULED' && effective !== 'ACTIVE') throw new InvalidTransitionError('Election is not open for closing');
      const result = await tx.election.updateMany({
        where: { id, status: 'PUBLISHED' },
        data: { status: 'CLOSED', closedAt: now },
      });
      if (result.count !== 1) throw new InvalidTransitionError('Election changed concurrently');
    }

    await logAdminAction(tx, {
      adminId,
      action: `election.${action}`,
      entityType: 'Election',
      entityId: id,
      electionId: id,
    });

    return tx.election.findUniqueOrThrow({
      where: { id },
      include: { _count: { select: { candidates: true, voters: true } } },
    });
  });
}

function validateTimes(startTime: string, endTime: string) {
  const start = new Date(startTime);
  const end = new Date(endTime);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) throw new ValidationError('Election times must be valid ISO dates');
  if (end <= start) throw new ValidationError('endTime must be after startTime');
  validateDuration(start, end);
}

function validateDuration(start: Date, end: Date) {
  const duration = end.getTime() - start.getTime();
  if (duration < ELECTION.MIN_DURATION_MS) throw new ValidationError('Election duration must be at least 10 minutes');
  if (duration > ELECTION.MAX_DURATION_MS) throw new ValidationError('Election duration cannot exceed 30 days');
}
