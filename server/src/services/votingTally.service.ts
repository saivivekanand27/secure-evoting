import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import type { IClock } from '../lib/clock.js';
import { resolveElectionStatus } from '../lib/electionStatus.js';
import { unsealEncryptionPrivateKey } from '../lib/votingKeys.js';
import { ConflictError, InvalidTransitionError, NotFoundError } from '../utils/errors.js';
import { logAdminAction } from './audit.service.js';
import {
  createRandomAnchorOrder,
  serializeAnchorOrder,
  sortedBallotSetHash,
} from '../blockchain/anchorUtils.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';
import { anchorClosedElectionBallots, getElectionBlockchainView } from './blockchainAnchor.service.js';

export { sortedBallotSetHash } from '../blockchain/anchorUtils.js';

export async function getOrTallyElection(
  electionId: string,
  adminId: string,
  clock: IClock,
  ledger?: IBlockchainLedger,
  maxBatchSize = 50,
) {
  const election = await prisma.election.findUnique({
    where: { id: electionId },
    include: { keys: true, candidates: { select: { id: true } } },
  });
  if (!election) throw new NotFoundError('Election not found');
  if (resolveElectionStatus(election, clock.now()) !== 'CLOSED') {
    throw new ConflictError('Election must be closed before tallying');
  }
  if (!election.keys) throw new InvalidTransitionError('Election keys are missing');

  const ballots = await prisma.ballot.findMany({
    where: { electionId },
    orderBy: [{ ciphertextHash: 'asc' }, { id: 'asc' }],
  });
  const ballotSetHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
  if (ledger) {
    let job = await prisma.chainAnchorJob.findUnique({ where: { electionId }, select: { orderSeed: true } });
    if (!job?.orderSeed) {
      const orderSeed = serializeAnchorOrder(createRandomAnchorOrder(
        ballots.map((ballot) => ({
          ciphertextHash: ballot.ciphertextHash,
          nullifier: ballot.nullifier,
          ciphertext: Buffer.from(ballot.ciphertext),
        })),
      ));
      job = await prisma.chainAnchorJob.upsert({
        where: { electionId },
        create: { electionId, status: 'PENDING', orderSeed },
        update: { orderSeed, updatedAt: new Date() },
        select: { orderSeed: true },
      });
    }
    await anchorClosedElectionBallots(
      ledger,
      electionId,
      ballots.map((ballot) => ({
        ciphertextHash: ballot.ciphertextHash,
        nullifier: ballot.nullifier,
        ciphertext: Buffer.from(ballot.ciphertext),
      })),
      ballotSetHash,
      maxBatchSize,
      job?.orderSeed ?? undefined,
    );
  }

  const privateKey = unsealEncryptionPrivateKey(
    electionId,
    'CLOSED',
    election.keys.encryptionPrivateKeyEnc,
    election.keys.encryptionPrivateIv,
    election.keys.encryptionPrivateTag,
  );

  const candidateIds = new Set(election.candidates.map((candidate) => candidate.id));
  const results: Record<string, number> = Object.fromEntries(
    election.candidates.map((candidate) => [candidate.id, 0]),
  );
  let invalidCount = 0;

  for (const ballot of ballots) {
    try {
      const plaintext = crypto.privateDecrypt(
        { key: privateKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
        ballot.ciphertext,
      );
      const parsed = JSON.parse(plaintext.toString('utf8')) as {
        v?: unknown;
        electionId?: unknown;
        candidateId?: unknown;
        nonce?: unknown;
      };
      if (
        parsed.v !== 1 ||
        parsed.electionId !== electionId ||
        typeof parsed.candidateId !== 'string' ||
        !candidateIds.has(parsed.candidateId) ||
        typeof parsed.nonce !== 'string'
      ) {
        invalidCount += 1;
      } else {
        results[parsed.candidateId] = (results[parsed.candidateId] ?? 0) + 1;
      }
    } catch {
      invalidCount += 1;
    }
  }

  const computed = {
    results,
    invalidCount,
    totalBallots: ballots.length,
    ballotSetHash,
  };

  const existing = await prisma.electionTally.findUnique({ where: { electionId } });
  if (existing) {
    const existingResults = existing.results as Prisma.JsonObject;
    const recomputationMatches =
      existing.invalidCount === computed.invalidCount &&
      existing.totalBallots === computed.totalBallots &&
      existing.ballotSetHash === computed.ballotSetHash &&
      JSON.stringify(existingResults) === JSON.stringify(computed.results);
    if (!recomputationMatches) {
      throw new ConflictError('Stored tally differs from recomputation');
    }
    if (ledger) {
      await ledger.anchorTally(electionId, ballotSetHash);
      const blockchain = await getElectionBlockchainView(electionId, ledger);
      if (blockchain.status !== 'VERIFIED') {
        const failures = Object.entries(blockchain.checks)
          .filter(([, passed]) => !passed)
          .map(([name]) => name)
          .join(', ');
        throw new ConflictError(`Blockchain integrity verification failed: ${failures}`);
      }
    }
    return existing;
  }

  const tally = await prisma.$transaction(async (tx) => {
    const tallied = await tx.electionTally.create({
      data: {
        electionId,
        results: computed.results,
        invalidCount: computed.invalidCount,
        totalBallots: computed.totalBallots,
        ballotSetHash: computed.ballotSetHash,
        talliedAt: clock.now(),
        talliedById: adminId,
      },
    });
    await logAdminAction(tx, {
      adminId,
      action: 'election.tally',
      entityType: 'Election',
      entityId: electionId,
      electionId,
      metadata: { totalBallots: computed.totalBallots, invalidCount: computed.invalidCount },
    });
    return tallied;
  });
  if (ledger) {
    await ledger.anchorTally(electionId, ballotSetHash);
    const blockchain = await getElectionBlockchainView(electionId, ledger);
    if (blockchain.status !== 'VERIFIED') {
      const failures = Object.entries(blockchain.checks)
        .filter(([, passed]) => !passed)
        .map(([name]) => name)
        .join(', ');
      throw new ConflictError(`Blockchain integrity verification failed: ${failures}`);
    }
  }
  return tally;
}

export async function getElectionTally(electionId: string) {
  const tally = await prisma.electionTally.findUnique({ where: { electionId } });
  if (!tally) return null;
  return tally;
}
