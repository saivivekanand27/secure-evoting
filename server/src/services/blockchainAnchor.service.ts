
import { createHash } from 'node:crypto';
import { ZeroHash } from 'ethers';
import { prisma } from '../config/database.js';
import { systemClock } from '../lib/clock.js';
import { resolveElectionStatus } from '../lib/electionStatus.js';
import {
  asBytes32,
  computeBallotChainHead,
  createAnchorOrder,
  electionChainId,
  sortedBallotSetHash,
} from '../blockchain/anchorUtils.js';
import type {
  IBlockchainLedger,
  LedgerBallot,
  LedgerBallotRecord,
  LedgerElectionState,
} from '../blockchain/ledgerClient.js';
import { ConflictError, NotFoundError } from '../utils/errors.js';

type IntegrityChecks = {
  databaseElectionClosed: boolean;
  electionClosed: boolean;
  ballotCounts: boolean;
  sequentialIndexes: boolean;
  ciphertextBytes: boolean;
  ballotHashes: boolean;
  nullifiers: boolean;
  linkedHashes: boolean;
  finalChainHead: boolean;
  tallyHash: boolean;
};

export type BlockchainIntegrityView = {
  configured: true;
  status: 'VERIFIED' | 'MISMATCH';
  checks: IntegrityChecks;
  databaseBallotCount: number;
  onChainExpectedBallotCount: number;
  onChainBallotCount: number;
  chainHead: string;
  tallyHash: string;
  blocks: Array<{
    index: number;
    ballotHash: string;
    previousChainHead: string;
    chainHead: string;
    transactionHash: string;
    blockNumber: number;
    blockHash: string;
    parentHash: string;
    timestamp: number;
  }>;
};

export function evaluateBlockchainIntegrity(
  electionId: string,
  ballots: LedgerBallot[],
  records: LedgerBallotRecord[],
  state: LedgerElectionState,
  expectedTallyHash: string | null | undefined,
  databaseElectionClosed = true,
  orderSeed?: string,
): BlockchainIntegrityView {
  const ballotSetHash = sortedBallotSetHash(
    ballots.map((ballot) => ballot.ciphertextHash),
  );

  let ordered: LedgerBallot[];

  try {
    ordered = createAnchorOrder(ballots, electionId, ballotSetHash, orderSeed);
  } catch {
    // Tampering can invalidate the persisted ballot-hash permutation. Use a
    // deterministic test/replay ordering so integrity checks still report the
    // named field mismatch instead of aborting the verification view.
    ordered = createAnchorOrder(ballots, electionId, ballotSetHash);
  }

  const chainElectionId = electionChainId(electionId);
  let previousChainHead = ZeroHash;

  let ciphertextBytes = records.length === ordered.length;
  let ballotHashes = records.length === ordered.length;
  let nullifiers = records.length === ordered.length;
  let sequentialIndexes = records.length === ordered.length;
  let linkedHashes = records.length === ordered.length;

  const blocks: BlockchainIntegrityView['blocks'] = [];

  for (let index = 0; index < records.length; index++) {
    const record = records[index];

    if (!record) {
      ciphertextBytes = false;
      ballotHashes = false;
      nullifiers = false;
      sequentialIndexes = false;
      linkedHashes = false;
      continue;
    }

    const expected = ordered[index];
    const recordElectionMatches =
      asBytes32(record.electionId) === chainElectionId;

    if (!expected || !recordElectionMatches || record.index !== index) {
      sequentialIndexes = false;
    }

    if (!expected || !record.ciphertext.equals(expected.ciphertext)) {
      ciphertextBytes = false;
    }

    if (
      !expected ||
      asBytes32(record.ciphertextHash) !== asBytes32(expected.ciphertextHash)
    ) {
      ballotHashes = false;
    }

    if (
      asBytes32(record.ciphertextHash) !==
      `0x${createHash('sha256').update(record.ciphertext).digest('hex')}`
    ) {
      ballotHashes = false;
    }

    if (!expected || asBytes32(record.nullifier) !== asBytes32(expected.nullifier)) {
      nullifiers = false;
    }

    const expectedHead = computeBallotChainHead(
      previousChainHead,
      chainElectionId,
      index,
      record.ciphertextHash,
      record.nullifier,
      record.ciphertext,
    );

    if (asBytes32(record.chainHead) !== expectedHead) {
      linkedHashes = false;
    }

    blocks.push({
      index: record.index,
      ballotHash: record.ciphertextHash,
      previousChainHead,
      chainHead: record.chainHead,
      transactionHash: record.transactionHash,
      blockNumber: record.blockNumber,
      blockHash: record.blockHash,
      parentHash: record.parentHash,
      timestamp: record.timestamp,
    });

    previousChainHead = record.chainHead;
  }

  const checks: IntegrityChecks = {
    databaseElectionClosed,
    electionClosed: state.closed && databaseElectionClosed,
    ballotCounts:
      state.expectedBallots === ballots.length &&
      state.ballotsRecorded === ballots.length &&
      records.length === ballots.length,
    sequentialIndexes,
    ciphertextBytes,
    ballotHashes,
    nullifiers,
    linkedHashes,
    finalChainHead:
      asBytes32(state.chainHead) === asBytes32(previousChainHead),
    tallyHash:
      expectedTallyHash === undefined
        ? true
        : expectedTallyHash
          ? asBytes32(state.tallyHash) === asBytes32(expectedTallyHash)
          : asBytes32(state.tallyHash) === ZeroHash,
  };

  return {
    configured: true,
    status: Object.values(checks).every(Boolean) ? 'VERIFIED' : 'MISMATCH',
    checks,
    databaseBallotCount: ballots.length,
    onChainExpectedBallotCount: state.expectedBallots,
    onChainBallotCount: state.ballotsRecorded,
    chainHead: state.chainHead,
    tallyHash: state.tallyHash,
    blocks,
  };
}

function assertAnchoredPrefix(
  electionId: string,
  ordered: LedgerBallot[],
  records: LedgerBallotRecord[],
  state: LedgerElectionState,
) {
  if (
    !state.closed ||
    state.expectedBallots !== ordered.length ||
    state.ballotsRecorded !== records.length ||
    records.length > ordered.length
  ) {
    throw new ConflictError(
      'On-chain election state does not match the closed ballot set',
    );
  }

  let previousChainHead = ZeroHash;
  const chainElectionId = electionChainId(electionId);

  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    const expected = ordered[index];

    if (
      !record ||
      !expected ||
      record.index !== index ||
      asBytes32(record.electionId) !== chainElectionId ||
      asBytes32(record.ciphertextHash) !== asBytes32(expected.ciphertextHash) ||
      asBytes32(record.ciphertextHash) !==
        `0x${createHash('sha256').update(record.ciphertext).digest('hex')}` ||
      asBytes32(record.nullifier) !== asBytes32(expected.nullifier) ||
      !record.ciphertext.equals(expected.ciphertext)
    ) {
      throw new ConflictError(
        `Existing on-chain ballot ${index} does not match the database ballot`,
      );
    }

    const expectedHead = computeBallotChainHead(
      previousChainHead,
      chainElectionId,
      index,
      record.ciphertextHash,
      record.nullifier,
      record.ciphertext,
    );

    if (asBytes32(record.chainHead) !== expectedHead) {
      throw new ConflictError(
        `Existing on-chain chain head is invalid at ballot ${index}`,
      );
    }

    previousChainHead = record.chainHead;
  }

  if (asBytes32(state.chainHead) !== asBytes32(previousChainHead)) {
    throw new ConflictError(
      'On-chain chain head does not match its ballot events',
    );
  }
}

export async function anchorClosedElectionBallots(
  ledger: IBlockchainLedger,
  electionId: string,
  ballots: LedgerBallot[],
  ballotSetHash: string,
  maxBatchSize: number,
  orderSeed?: string,
): Promise<void> {
  if (
    maxBatchSize < 1 ||
    maxBatchSize > ledger.maxBatchSize ||
    maxBatchSize > 50
  ) {
    throw new Error(
      'ANCHOR_MAX_BATCH_SIZE must be between 1 and the contract maximum of 50',
    );
  }

  const ordered = createAnchorOrder(
    ballots,
    electionId,
    ballotSetHash,
    orderSeed,
  );

  // Read the current blockchain state before attempting to close the election.
  const initialState = await ledger.getElectionState(electionId);

  if (initialState.finalized) {
    // Never submit another close transaction for an already finalized election.
    // Its existing on-chain tally hash must match the database ballot set.
    if (
      asBytes32(initialState.tallyHash) !==
      asBytes32(`0x${ballotSetHash}`)
    ) {
      throw new ConflictError(
        'Finalized on-chain tally hash does not match the database ballot set',
      );
    }
  } else {
    await ledger.closeElection(electionId, ordered.length);
  }

  const [state, records] = await Promise.all([
    ledger.getElectionState(electionId),
    ledger.getBallotRecords(electionId),
  ]);

  assertAnchoredPrefix(electionId, ordered, records, state);

  let start = records.length;

  while (start < ordered.length) {
    const batch = ordered.slice(start, start + maxBatchSize);

    try {
      await ledger.recordBallots(electionId, start, batch);
      start += batch.length;
    } catch (error) {
      const [latestState, latestRecords] = await Promise.all([
        ledger.getElectionState(electionId),
        ledger.getBallotRecords(electionId),
      ]);

      assertAnchoredPrefix(
        electionId,
        ordered,
        latestRecords,
        latestState,
      );

      if (latestRecords.length <= start) {
        throw error;
      }

      start = latestRecords.length;
    }
  }

  const [finalState, finalRecords] = await Promise.all([
    ledger.getElectionState(electionId),
    ledger.getBallotRecords(electionId),
  ]);

  const integrity = evaluateBlockchainIntegrity(
    electionId,
    ballots,
    finalRecords,
    finalState,
    undefined,
    true,
    orderSeed,
  );

  if (integrity.status !== 'VERIFIED') {
    const failures = Object.entries(integrity.checks)
      .filter(([, passed]) => !passed)
      .map(([name]) => name)
      .join(', ');

    throw new ConflictError(
      `Blockchain ballot integrity verification failed: ${failures}`,
    );
  }
}

export async function getElectionBlockchainView(
  electionId: string,
  ledger: IBlockchainLedger,
): Promise<BlockchainIntegrityView> {
  const election = await prisma.election.findUnique({
    where: { id: electionId },
  });

  if (!election) {
    throw new NotFoundError('Election not found');
  }

  const [ballots, tally, state, records] = await Promise.all([
    prisma.ballot.findMany({
      where: { electionId },
      orderBy: [{ ciphertextHash: 'asc' }, { id: 'asc' }],
    }),
    prisma.electionTally.findUnique({
      where: { electionId },
    }),
    ledger.getElectionState(electionId),
    ledger.getBallotRecords(electionId),
  ]);

  const job = await prisma.chainAnchorJob.findUnique({
    where: { electionId },
    select: { orderSeed: true },
  });

  return evaluateBlockchainIntegrity(
    electionId,
    ballots.map((ballot) => ({
      ciphertextHash: ballot.ciphertextHash,
      nullifier: ballot.nullifier,
      ciphertext: Buffer.from(ballot.ciphertext),
    })),
    records,
    state,
    tally?.ballotSetHash ?? null,
    resolveElectionStatus(election, systemClock.now()) === 'CLOSED',
    job?.orderSeed ?? undefined,
  );
}
