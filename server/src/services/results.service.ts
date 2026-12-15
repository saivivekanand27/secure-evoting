import type { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import { resolveElectionStatus } from '../lib/electionStatus.js';
import type { IClock } from '../lib/clock.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';
import { getElectionBlockchainView } from './blockchainAnchor.service.js';
import { logAdminAction } from './audit.service.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';

const publicationConditions = [
  ['closed', 'Election is closed'],
  ['finalized', 'Blockchain election is finalized'],
  ['noPendingBallots', 'All database ballots are anchored'],
  ['tallied', 'Election tally is computed'],
  ['tallyCountMatches', 'Tally total matches the database ballot count'],
  ['tallyConsistent', 'Valid and invalid ballot counts reconcile'],
  ['verified', 'Fresh blockchain integrity verification passes'],
  ['tallyHashMatches', 'Tally ballot-set hash matches finalized chain hash'],
  ['finalizationTransaction', 'Finalization transaction is available'],
] as const;

function normalizeHash(value: string): string {
  return value.replace(/^0x/i, '').toLowerCase();
}

export async function getResultPublicationStatus(
  electionId: string,
  ledger: IBlockchainLedger | null,
  clock: IClock,
) {
  const election = await prisma.election.findUnique({
    where: { id: electionId },
    select: { id: true, status: true, startTime: true, endTime: true, closedAt: true },
  });
  if (!election) throw new NotFoundError('Election not found');

  const [tally, publication, ballotCount, unresolvedBatchCount] = await Promise.all([
    prisma.electionTally.findUnique({ where: { electionId } }),
    prisma.electionResultPublication.findUnique({ where: { electionId } }),
    prisma.ballot.count({ where: { electionId } }),
    prisma.chainAnchorBatch.count({
      where: { electionId, status: { notIn: ['MINED', 'SUPERSEDED'] } },
    }),
  ]);
  const tallyCounts = tally ? Object.values(tally.results as Prisma.JsonObject) : [];
  const passed: Record<(typeof publicationConditions)[number][0], boolean> = {
    closed: resolveElectionStatus(election, clock.now()) === 'CLOSED',
    finalized: false,
    noPendingBallots: false,
    tallied: Boolean(tally),
    tallyCountMatches: Boolean(tally && tally.totalBallots === ballotCount),
    tallyConsistent: Boolean(tally && tally.invalidCount >= 0 &&
      tallyCounts.every((count) =>
        typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) &&
      tallyCounts.reduce<number>(
        (sum, count) => sum + (typeof count === 'number' ? count : 0),
        0,
      ) + tally.invalidCount === tally.totalBallots),
    verified: false,
    tallyHashMatches: false,
    finalizationTransaction: false,
  };

  let chainConnected = false;
  if (ledger) {
    try {
      await ledger.getChainStatus();
      chainConnected = true;
    } catch {
      chainConnected = false;
    }
  }
  if (chainConnected && ledger) {
    const state = await ledger.getElectionState(electionId);
    passed.finalized = state.finalized;
    passed.noPendingBallots =
      unresolvedBatchCount === 0 &&
      state.expectedBallots === ballotCount &&
      state.ballotsRecorded === ballotCount;
    const finalizationTxHash = state.finalized
      ? await ledger.getFinalizationTransactionHash(electionId)
      : null;
    passed.finalizationTransaction = Boolean(finalizationTxHash);
    if (tally) {
      passed.tallyHashMatches =
        state.finalized &&
        normalizeHash(state.tallyHash) === normalizeHash(tally.ballotSetHash);
      const integrity = await getElectionBlockchainView(electionId, ledger);
      passed.verified = integrity.status === 'VERIFIED';
    }
  }

  const conditions = publicationConditions.map(([key, label]) => ({
    key,
    label,
    passed: passed[key],
  }));
  const unmetConditions = conditions.filter((condition) => !condition.passed).map(({ label }) => label);
  return {
    electionId,
    ready: unmetConditions.length === 0 || Boolean(publication),
    published: Boolean(publication),
    conditions,
    unmetConditions,
    publication,
  };
}

export async function publishElectionResults(
  electionId: string,
  adminId: string,
  ledger: IBlockchainLedger | null,
  clock: IClock,
) {
  const existing = await prisma.electionResultPublication.findUnique({ where: { electionId } });
  if (existing) return existing;

  const status = await getResultPublicationStatus(electionId, ledger, clock);
  if (!status.ready || status.unmetConditions.length > 0) {
    throw new ConflictError('Election results are not ready to publish', {
      unmetConditions: status.unmetConditions,
    });
  }
  if (!ledger) {
    throw new ConflictError('Election results are not ready to publish', {
      unmetConditions: ['Blockchain connection is unavailable'],
    });
  }

  const [tally, finalizationTxHash] = await Promise.all([
    prisma.electionTally.findUnique({ where: { electionId } }),
    ledger.getFinalizationTransactionHash(electionId),
  ]);
  if (!tally || !finalizationTxHash) {
    throw new ConflictError('Election results are not ready to publish', {
      unmetConditions: ['Tally or finalization transaction is unavailable'],
    });
  }

  try {
    return await prisma.$transaction(async (tx) => {
      const publication = await tx.electionResultPublication.create({
        data: {
          electionId,
          publishedById: adminId,
          finalizationTxHash,
          ballotSetHash: tally.ballotSetHash,
          publishedAt: clock.now(),
        },
      });
      await logAdminAction(tx, {
        adminId,
        action: 'election.results.publish',
        entityType: 'Election',
        entityId: electionId,
        electionId,
        metadata: { ballotSetHash: tally.ballotSetHash, finalizationTxHash },
      });
      return publication;
    });
  } catch (error) {
    if (isUniqueConstraintError(error)) {
      const published = await prisma.electionResultPublication.findUnique({ where: { electionId } });
      if (published) return published;
    }
    throw error;
  }
}

export async function getPublishedVoterResults(electionId: string, voterId: string) {
  const eligible = await prisma.electionVoter.findUnique({
    where: { electionId_voterId: { electionId, voterId } },
    select: { electionId: true },
  });
  if (!eligible) throw new NotFoundError('Election results not found');

  const election = await prisma.election.findFirst({
    where: { id: electionId, resultPublication: { isNot: null } },
    include: {
      candidates: { orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }] },
      tally: true,
      resultPublication: true,
      _count: { select: { voters: true } },
    },
  });
  if (!election?.tally || !election.resultPublication) {
    throw new NotFoundError('Election results not found');
  }

  const tallyResults = election.tally.results as Prisma.JsonObject;
  const resultRows = election.candidates.map((candidate) => {
    const rawCount = tallyResults[candidate.id];
    if (typeof rawCount !== 'number' || !Number.isSafeInteger(rawCount) || rawCount < 0) {
      throw new ConflictError('Published tally is inconsistent');
    }
    const count = rawCount;
    return { candidateId: candidate.id, name: candidate.name, count };
  });
  const totalValidBallots = resultRows.reduce((total, row) => total + row.count, 0);
  if (totalValidBallots + election.tally.invalidCount !== election.tally.totalBallots) {
    throw new ConflictError('Published tally is inconsistent');
  }
  const highestCount = Math.max(0, ...resultRows.map((row) => row.count));
  const winners = resultRows.filter((row) => row.count === highestCount);
  const turnoutBallots = election.tally.totalBallots;
  return {
    electionId,
    title: election.title,
    candidates: resultRows.map((row) => ({
      ...row,
      percentage: totalValidBallots === 0 ? 0 : (row.count / totalValidBallots) * 100,
    })),
    totalValidBallots,
    turnout: {
      ballots: turnoutBallots,
      eligible: election._count.voters,
      percentage: election._count.voters === 0 ? 0 : (turnoutBallots / election._count.voters) * 100,
    },
    winner: totalValidBallots > 0 && winners.length === 1 ? winners[0]!.name : 'TIE',
    ballotSetHash: election.resultPublication.ballotSetHash,
    finalizationTxHash: election.resultPublication.finalizationTxHash,
    publishedAt: election.resultPublication.publishedAt,
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error &&
    (error as { code?: string }).code === 'P2002';
}
