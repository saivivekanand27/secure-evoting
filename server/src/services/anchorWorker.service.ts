import { createHash } from 'node:crypto';
import { ZeroHash } from 'ethers';
import { prisma } from '../config/database.js';
import type { IBlockchainLedger, LedgerBallot, LedgerBallotRecord } from '../blockchain/ledgerClient.js';
import {
  asBytes32,
  computeBallotChainHead,
  createAnchorOrder,
  createRandomAnchorOrder,
  serializeAnchorOrder,
  sortedBallotSetHash,
} from '../blockchain/anchorUtils.js';
import { resolveElectionStatus } from '../lib/electionStatus.js';
import type { IClock } from '../lib/clock.js';

type AnchorJob = { id: string; electionId: string };
type PreparedBatch = {
  id: string;
  startIndex: number;
  ballotCount: number;
  ballotHashes: unknown;
  nullifiers: unknown;
};

const claimBatchLimit = 20;

function stringArray(value: unknown, label: string): string[] {
  if (!Array.isArray(value) || !value.every((item) => typeof item === 'string')) {
    throw new Error(`Persisted anchor batch ${label} are invalid`);
  }
  return value;
}

function verifyRecordChain(records: LedgerBallotRecord[]): void {
  let head = ZeroHash;
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    if (!record || record.index !== index) {
      throw new Error(`On-chain anchor records are not sequential at index ${index}`);
    }
    const expectedHead = computeBallotChainHead(
      head,
      record.electionId,
      index,
      record.ciphertextHash,
      record.nullifier,
      record.ciphertext,
    );
    if (asBytes32(record.chainHead) !== expectedHead) {
      throw new Error(`On-chain chain head is invalid at index ${index}`);
    }
    head = expectedHead;
  }
}

async function reconcileBatch(
  batch: PreparedBatch,
  electionId: string,
  ledger: IBlockchainLedger,
  clock: IClock,
): Promise<'MINED' | 'SAFE_TO_RETRY'> {
  const hashes = stringArray(batch.ballotHashes, 'hashes');
  const nullifiers = stringArray(batch.nullifiers, 'nullifiers');
  if (hashes.length !== batch.ballotCount || nullifiers.length !== batch.ballotCount) {
    throw new Error('Persisted anchor batch does not contain its complete ballot identity');
  }

  const records = await ledger.getBallotRecords(electionId);
  verifyRecordChain(records);
  const batchRecords = records.filter(
    (record) => record.index >= batch.startIndex && record.index < batch.startIndex + batch.ballotCount,
  );
  if (batchRecords.length === batch.ballotCount) {
    const matching = batchRecords.every((record, offset) => (
      record.index === batch.startIndex + offset &&
      asBytes32(record.ciphertextHash) === asBytes32(hashes[offset] ?? '') &&
      asBytes32(record.nullifier) === asBytes32(nullifiers[offset] ?? '') &&
      asBytes32(record.ciphertextHash) ===
        `0x${createHash('sha256').update(record.ciphertext).digest('hex')}`
    ));
    if (!matching) {
      throw new Error(`Mined anchor batch at index ${batch.startIndex} differs from its persisted intent`);
    }
    const transactionHashes = new Set(batchRecords.map((record) => record.transactionHash));
    if (transactionHashes.size !== 1) {
      throw new Error(`Mined anchor batch at index ${batch.startIndex} spans unexpected transactions`);
    }
    await prisma.chainAnchorBatch.update({
      where: { id: batch.id },
      data: {
        status: 'MINED',
        transactionHash: batchRecords[0]?.transactionHash,
        minedAt: clock.now(),
        lastError: null,
      },
    });
    return 'MINED';
  }
  if (batchRecords.length > 0) {
    throw new Error(`Only part of anchor batch at index ${batch.startIndex} is present on-chain`);
  }

  const used = await Promise.all(
    nullifiers.map((nullifier) => ledger.isNullifierUsed(electionId, nullifier)),
  );
  if (used.some(Boolean)) {
    throw new Error(`Anchor batch at index ${batch.startIndex} has an on-chain nullifier without matching events`);
  }
  await prisma.chainAnchorBatch.update({
    where: { id: batch.id },
    data: {
      status: 'RETRY',
      attempts: { increment: 1 },
      lastError: 'No matching chain events or used nullifiers; safe to retry',
    },
  });
  return 'SAFE_TO_RETRY';
}

async function claimExpiredJobs(
  clock: IClock,
  workerId: string,
  timeoutSeconds: number,
): Promise<AnchorJob[]> {
  const cutoff = new Date(clock.now().getTime() - timeoutSeconds * 1000);
  return prisma.$transaction((tx) => tx.$queryRaw<AnchorJob[]>`
    WITH expired AS (
      SELECT "id"
      FROM "ChainAnchorJob"
      WHERE "status" = 'LOCKED'
        AND "claimedAt" IS NOT NULL
        AND "claimedAt" <= ${cutoff}
      ORDER BY "claimedAt", "id"
      LIMIT ${claimBatchLimit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "ChainAnchorJob" AS job
    SET "claimedAt" = ${clock.now()},
        "lockedAt" = ${clock.now()},
        "lockedBy" = ${workerId},
        "updatedAt" = ${clock.now()}
    FROM expired
    WHERE job."id" = expired."id"
    RETURNING job."id", job."electionId"
  `);
}

async function releaseJob(
  jobId: string,
  status: 'PENDING' | 'RETRY',
  clock: IClock,
  nextAttemptAt = clock.now(),
  lastError?: string,
): Promise<void> {
  await prisma.chainAnchorJob.update({
    where: { id: jobId },
    data: {
      status,
      claimedAt: null,
      lockedAt: null,
      lockedBy: null,
      nextAttemptAt,
      ...(lastError ? { lastError } : {}),
      updatedAt: clock.now(),
    },
  });
}

async function reconcileExpiredClaims(
  ledger: IBlockchainLedger,
  clock: IClock,
  workerId: string,
  timeoutSeconds: number,
): Promise<void> {
  const expired = await claimExpiredJobs(clock, workerId, timeoutSeconds);
  for (const job of expired) {
    try {
      const batch = await prisma.chainAnchorBatch.findFirst({
        where: { jobId: job.id, status: 'SUBMITTING' },
        orderBy: { startIndex: 'asc' },
      });
      if (batch) await reconcileBatch(batch, job.electionId, ledger, clock);
      await releaseJob(job.id, 'PENDING', clock);
    } catch (error) {
      await releaseJob(
        job.id,
        'RETRY',
        clock,
        new Date(clock.now().getTime() + 15_000),
        error instanceof Error ? error.message : 'Unknown stale-claim reconciliation error',
      );
    }
  }
}

async function claimJobs(clock: IClock, workerId: string): Promise<AnchorJob[]> {
  return prisma.$transaction((tx) => tx.$queryRaw<AnchorJob[]>`
    WITH candidates AS (
      SELECT "id"
      FROM "ChainAnchorJob"
      WHERE "status" IN ('PENDING', 'RETRY', 'FINALIZING')
        AND "nextAttemptAt" <= ${clock.now()}
      ORDER BY "nextAttemptAt", "id"
      LIMIT ${claimBatchLimit}
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "ChainAnchorJob" AS job
    SET "status" = 'LOCKED',
        "lockedAt" = ${clock.now()},
        "claimedAt" = ${clock.now()},
        "lockedBy" = ${workerId},
        "updatedAt" = ${clock.now()}
    FROM candidates
    WHERE job."id" = candidates."id"
    RETURNING job."id", job."electionId"
  `);
}

async function prepareBatch(
  jobId: string,
  electionId: string,
  startIndex: number,
  ballots: LedgerBallot[],
  ballotSetHash: string,
): Promise<{ id: string; status: string; startIndex: number; ballotCount: number; ballotHashes: unknown; nullifiers: unknown }> {
  const deployment = await prisma.chainDeployment.findFirst({
    where: { status: 'ACTIVE' },
    select: { id: true },
  });
  const existing = await prisma.chainAnchorBatch.findFirst({
    where: {
      jobId,
      electionId,
      deploymentId: deployment?.id ?? null,
      startIndex,
      status: 'SUBMITTING',
    },
    orderBy: { createdAt: 'desc' },
  });
  if (existing) return existing;
  return prisma.chainAnchorBatch.create({
    data: {
      jobId,
      electionId,
      deploymentId: deployment?.id,
      startIndex,
      ballotCount: ballots.length,
      orderSeed: ballotSetHash,
      ballotHashes: ballots.map((ballot) => ballot.ciphertextHash),
      nullifiers: ballots.map((ballot) => ballot.nullifier),
      status: 'SUBMITTING',
    },
  });
}

async function recordBatch(
  jobId: string,
  electionId: string,
  startIndex: number,
  ballots: LedgerBallot[],
  ballotSetHash: string,
  ledger: IBlockchainLedger,
  clock: IClock,
): Promise<string> {
  let batch = await prepareBatch(jobId, electionId, startIndex, ballots, ballotSetHash);
  if (batch.status === 'SUBMITTING') {
    const reconciliation = await reconcileBatch(batch, electionId, ledger, clock);
    if (reconciliation === 'MINED') {
      const updated = await prisma.chainAnchorBatch.findUniqueOrThrow({ where: { id: batch.id } });
      if (!updated.transactionHash) throw new Error('Reconciled mined batch has no transaction hash');
      return updated.transactionHash;
    }
    batch = await prisma.chainAnchorBatch.update({
      where: { id: batch.id },
      data: { status: 'SUBMITTING', ballotHashes: ballots.map((ballot) => ballot.ciphertextHash), nullifiers: ballots.map((ballot) => ballot.nullifier) },
    });
  } else {
    batch = await prisma.chainAnchorBatch.update({
      where: { id: batch.id },
      data: {
        status: 'SUBMITTING',
        attempts: { increment: 1 },
        ballotHashes: ballots.map((ballot) => ballot.ciphertextHash),
        nullifiers: ballots.map((ballot) => ballot.nullifier),
        lastError: null,
      },
    });
  }

  try {
    const transactionHash = await ledger.recordBallots(electionId, startIndex, ballots);
    await prisma.chainAnchorBatch.update({
      where: { id: batch.id },
      data: { status: 'MINED', transactionHash, minedAt: clock.now(), lastError: null },
    });
    return transactionHash;
  } catch (error) {
    await prisma.chainAnchorBatch.update({
      where: { id: batch.id },
      data: {
        status: 'SUBMITTING',
        lastError: error instanceof Error ? error.message : 'Unknown transaction submission error',
      },
    });
    throw error;
  }
}

async function processJob(
  job: AnchorJob,
  ledger: IBlockchainLedger,
  maxBatchSize: number,
  clock: IClock,
): Promise<number> {
  const election = await prisma.election.findUnique({ where: { id: job.electionId } });
  if (!election) throw new Error('Election disappeared');
  const status = resolveElectionStatus(election, clock.now());
  if (status === 'DRAFT' || status === 'SCHEDULED') {
    await releaseJob(job.id, 'PENDING', clock);
    return 0;
  }

  const ballots = await prisma.ballot.findMany({
    where: { electionId: job.electionId },
    orderBy: [{ ciphertextHash: 'asc' }, { id: 'asc' }],
  });
  const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
  let orderSeed = await prisma.chainAnchorJob
    .findUnique({ where: { id: job.id }, select: { orderSeed: true } })
    .then((row) => row?.orderSeed);
  const anchorableBallots = ballots.map((ballot) => ({
    ciphertextHash: ballot.ciphertextHash,
    nullifier: ballot.nullifier,
    ciphertext: Buffer.from(ballot.ciphertext),
  }));
  let ordered: LedgerBallot[];
  if (!orderSeed) {
    ordered = createRandomAnchorOrder(anchorableBallots);
    orderSeed = serializeAnchorOrder(ordered);
    await prisma.chainAnchorJob.update({ where: { id: job.id }, data: { orderSeed } });
  } else {
    ordered = createAnchorOrder(anchorableBallots, job.electionId, setHash, orderSeed);
  }

  let state = await ledger.getElectionState(job.electionId);
  if (!state.registered) throw new Error('Election is not registered in the active chain deployment');
  if (status === 'CLOSED') {
    if (!state.closed) {
      const pendingCount = ordered.length - state.ballotsRecorded;
      if (pendingCount > 0) {
        const batch = ordered.slice(state.ballotsRecorded, state.ballotsRecorded + Math.min(maxBatchSize, pendingCount));
        await recordBatch(job.id, job.electionId, state.ballotsRecorded, batch, setHash, ledger, clock);
        await releaseJob(job.id, 'PENDING', clock, clock.now());
        return batch.length;
      }
      await ledger.closeElection(job.electionId, ordered.length);
      state = await ledger.getElectionState(job.electionId);
    }
    if (state.ballotsRecorded !== ordered.length) {
      throw new Error(`Closed election has ${state.ballotsRecorded} anchored ballots; expected ${ordered.length}`);
    }
    if (state.finalized) {
      if (asBytes32(state.tallyHash) !== asBytes32(setHash)) {
        throw new Error('Finalized on-chain tally hash differs from the database ballot set');
      }
    } else {
      await ledger.anchorTally(job.electionId, setHash);
    }
    await prisma.chainAnchorJob.update({
      where: { id: job.id },
      data: {
        status: 'FINALIZED',
        claimedAt: null,
        lockedAt: null,
        lockedBy: null,
        updatedAt: clock.now(),
      },
    });
    return 0;
  }

  if (state.closed) throw new Error('On-chain election is closed while the database election is ACTIVE');
  const pendingCount = ordered.length - state.ballotsRecorded;
  if (pendingCount < 1) {
    await releaseJob(
      job.id,
      'PENDING',
      clock,
      new Date(clock.now().getTime() + 15_000),
    );
    return 0;
  }
  const batch = ordered.slice(state.ballotsRecorded, state.ballotsRecorded + Math.min(maxBatchSize, pendingCount));
  await recordBatch(job.id, job.electionId, state.ballotsRecorded, batch, setHash, ledger, clock);
  await releaseJob(
    job.id,
    'PENDING',
    clock,
    new Date(clock.now().getTime() + 15_000),
  );
  return batch.length;
}

export async function processAnchorWorkerOnce(
  ledger: IBlockchainLedger | null,
  maxBatchSize: number,
  clock: IClock,
  workerId = 'anchor-worker',
  claimTimeoutSeconds = 120,
) {
  if (!ledger) return { processed: 0, reason: 'blockchain-not-configured' };
  if (!Number.isInteger(claimTimeoutSeconds) || claimTimeoutSeconds < 1) {
    throw new Error('ANCHOR_CLAIM_TIMEOUT_SECONDS must be a positive integer');
  }
  if (!Number.isInteger(maxBatchSize) || maxBatchSize < 1 || maxBatchSize > ledger.maxBatchSize || maxBatchSize > 50) {
    throw new Error('Anchor worker batch size must be between 1 and the contract maximum of 50');
  }

  await ledger.getChainStatus();
  await reconcileExpiredClaims(ledger, clock, workerId, claimTimeoutSeconds);
  const jobs = await claimJobs(clock, workerId);
  let processed = 0;
  for (const job of jobs) {
    try {
      processed += await processJob(job, ledger, maxBatchSize, clock);
    } catch (error) {
      await releaseJob(
        job.id,
        'RETRY',
        clock,
        new Date(clock.now().getTime() + 15_000),
        error instanceof Error ? error.message : 'Unknown anchor worker error',
      );
    }
  }
  return { processed };
}
