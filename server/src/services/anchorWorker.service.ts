import { prisma } from '../config/database.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';
import { createAnchorOrder, sortedBallotSetHash } from '../blockchain/anchorUtils.js';
import { resolveElectionStatus } from '../lib/electionStatus.js';
import type { IClock } from '../lib/clock.js';
import { randomBytes } from 'node:crypto';

export async function processAnchorWorkerOnce(
  ledger: IBlockchainLedger | null,
  maxBatchSize: number,
  clock: IClock,
  workerId = 'anchor-worker',
) {
  if (!ledger) return { processed: 0, reason: 'blockchain-not-configured' };

  const jobs = await prisma.$queryRaw<Array<{ id: string; electionId: string }>>`
    SELECT "id", "electionId"
    FROM "ChainAnchorJob"
    WHERE "status" IN ('PENDING', 'RETRY')
      AND "nextAttemptAt" <= ${clock.now()}
    ORDER BY "nextAttemptAt"
    FOR UPDATE SKIP LOCKED
  `;

  let processed = 0;
  for (const job of jobs) {
    await prisma.chainAnchorJob.update({
      where: { id: job.id },
      data: { status: 'LOCKED', lockedAt: clock.now(), lockedBy: workerId },
    });

    try {
      const election = await prisma.election.findUnique({ where: { id: job.electionId } });
      if (!election) throw new Error('Election disappeared');
      const status = resolveElectionStatus(election, clock.now());
      if (status === 'DRAFT' || status === 'SCHEDULED') {
        await prisma.chainAnchorJob.update({
          where: { id: job.id },
          data: { status: 'PENDING', lockedAt: null, lockedBy: null },
        });
        continue;
      }

      const ballots = await prisma.ballot.findMany({
        where: { electionId: job.electionId },
        orderBy: [{ ciphertextHash: 'asc' }, { id: 'asc' }],
      });
      const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
      let orderSeed = await prisma.chainAnchorJob.findUnique({ where: { id: job.id }, select: { orderSeed: true } }).then((row) => row?.orderSeed);
      if (!orderSeed) {
        orderSeed = randomBytes(32).toString('hex');
        await prisma.chainAnchorJob.update({
          where: { id: job.id },
          data: { orderSeed },
        });
      }
      const ordered = createAnchorOrder(
        ballots.map((ballot) => ({
          ciphertextHash: ballot.ciphertextHash,
          nullifier: ballot.nullifier,
          ciphertext: Buffer.from(ballot.ciphertext),
        })),
        job.electionId,
        setHash,
        orderSeed,
      );

      const state = await ledger.getElectionState(job.electionId);
      if (status === 'CLOSED') {
        if (!state.closed) {
          const pendingBeforeClose = ordered.length - state.ballotsRecorded;
          if (pendingBeforeClose > 0) {
            const batchSize = Math.min(maxBatchSize, pendingBeforeClose);
            const batch = ordered.slice(state.ballotsRecorded, state.ballotsRecorded + batchSize);
            await ledger.recordBallots(job.electionId, state.ballotsRecorded, batch);
            processed += batch.length;
            await prisma.chainAnchorJob.update({
              where: { id: job.id },
              data: { status: 'FINALIZING', lockedAt: null, lockedBy: null, nextAttemptAt: clock.now() },
            });
            continue;
          }
          await ledger.closeElection(job.electionId, ordered.length);
        }
        const finalState = await ledger.getElectionState(job.electionId);
        if (finalState.ballotsRecorded === ordered.length) {
          await ledger.anchorTally(job.electionId, setHash);
          await prisma.chainAnchorJob.update({
            where: { id: job.id },
            data: { status: 'FINALIZED', lockedAt: null, lockedBy: null, updatedAt: clock.now() },
          });
        }
      } else if (!state.closed) {
        const pendingCount = ordered.length - state.ballotsRecorded;
        if (pendingCount < 1) {
          await prisma.chainAnchorJob.update({
            where: { id: job.id },
            data: { status: 'PENDING', lockedAt: null, lockedBy: null, updatedAt: clock.now() },
          });
          continue;
        }
        const batchSize = Math.min(maxBatchSize, pendingCount);
        const batch = ordered.slice(state.ballotsRecorded, state.ballotsRecorded + batchSize);
        await ledger.recordBallots(job.electionId, state.ballotsRecorded, batch);
        processed += batch.length;
        await prisma.chainAnchorBatch.create({
          data: {
            jobId: job.id,
            electionId: job.electionId,
            startIndex: state.ballotsRecorded,
            ballotCount: batch.length,
            orderSeed: setHash,
            status: 'MINED',
            minedAt: clock.now(),
          },
        });
        await prisma.chainAnchorJob.update({
          where: { id: job.id },
          data: {
            status: 'PENDING',
            lockedAt: null,
            lockedBy: null,
            nextAttemptAt: new Date(clock.now().getTime() + 15_000),
          },
        });
      }
    } catch (error) {
      await prisma.chainAnchorJob.update({
        where: { id: job.id },
        data: {
          status: 'RETRY',
          lockedAt: null,
          lockedBy: null,
          lastError: error instanceof Error ? error.message : 'unknown error',
          nextAttemptAt: new Date(clock.now().getTime() + 15_000),
        },
      });
    }
  }
  return { processed };
}
