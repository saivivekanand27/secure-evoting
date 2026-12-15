import { createHash } from 'node:crypto';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';
import { prisma } from '../config/database.js';
import { NotFoundError } from '../utils/errors.js';

export type ReceiptVerification = {
  status: 'PENDING_ANCHOR' | 'ANCHORED' | 'FINALIZED' | 'MISMATCH';
  chain: {
    chainId: number;
    contractAddress: string;
    txHash: string;
    blockNumber: number;
    blockHash: string;
    parentHash: string;
  } | null;
  checks: {
    databaseBallot: boolean;
    batchConfirmed: boolean;
    chainEvent: 'MATCH' | 'MISSING' | 'UNAVAILABLE';
    ciphertextMatches: boolean | null;
    ballotHashMatches: boolean | null;
    electionFinalized: boolean | null;
  };
};

function normalizedHash(value: string): string {
  return value.replace(/^0x/i, '').toLowerCase();
}

export async function verifyPublicReceipt(
  ballotReference: string,
  ledger: IBlockchainLedger | null,
): Promise<ReceiptVerification> {
  const ballot = await prisma.ballot.findUnique({
    where: { ciphertextHash: ballotReference },
    select: { id: true, electionId: true, ciphertext: true, ciphertextHash: true },
  });
  if (!ballot) throw new NotFoundError('Receipt not found');

  const batches = await prisma.chainAnchorBatch.findMany({
    where: { electionId: ballot.electionId, status: { in: ['MINED', 'CONFIRMED'] } },
    select: { ballotHashes: true },
  });
  const batchConfirmed = batches.some((batch) =>
    Array.isArray(batch.ballotHashes) &&
    batch.ballotHashes.some((hash) => typeof hash === 'string' && normalizedHash(hash) === ballotReference),
  );
  const anchorJob = await prisma.chainAnchorJob.findUnique({
    where: { electionId: ballot.electionId },
    select: { status: true },
  });
  const databaseStatus = !batchConfirmed
    ? 'PENDING_ANCHOR'
    : anchorJob?.status === 'FINALIZED'
      ? 'FINALIZED'
      : 'ANCHORED';
  const checks: ReceiptVerification['checks'] = {
    databaseBallot: true,
    batchConfirmed,
    chainEvent: 'MISSING',
    ciphertextMatches: null,
    ballotHashMatches: null,
    electionFinalized: null,
  };

  if (!batchConfirmed) {
    return { status: databaseStatus, chain: null, checks };
  }

  if (!ledger) {
    checks.chainEvent = 'UNAVAILABLE';
    return { status: databaseStatus, chain: null, checks };
  }

  let chainStatus: Awaited<ReturnType<IBlockchainLedger['getChainStatus']>>;
  let records: Awaited<ReturnType<IBlockchainLedger['getBallotRecords']>>;
  let electionState: Awaited<ReturnType<IBlockchainLedger['getElectionState']>>;
  try {
    [chainStatus, records, electionState] = await Promise.all([
      ledger.getChainStatus(),
      ledger.getBallotRecords(ballot.electionId),
      ledger.getElectionState(ballot.electionId),
    ]);
  } catch {
    checks.chainEvent = 'UNAVAILABLE';
    return { status: databaseStatus, chain: null, checks };
  }

  const record = records.find(
    (item) => normalizedHash(item.ciphertextHash) === ballotReference,
  );
  if (!record) {
    checks.chainEvent = 'MISSING';
    return { status: 'MISMATCH', chain: null, checks };
  }

  checks.chainEvent = 'MATCH';
  checks.ciphertextMatches = Buffer.from(record.ciphertext).equals(Buffer.from(ballot.ciphertext));
  checks.ballotHashMatches =
    normalizedHash(record.ciphertextHash) === normalizedHash(ballot.ciphertextHash) &&
    normalizedHash(record.ciphertextHash) ===
      createHash('sha256').update(record.ciphertext).digest('hex');
  checks.electionFinalized = electionState.finalized;

  if (!checks.ciphertextMatches || !checks.ballotHashMatches) {
    return {
      status: 'MISMATCH',
      chain: {
        chainId: chainStatus.chainId,
        contractAddress: chainStatus.contractAddress,
        txHash: record.transactionHash,
        blockNumber: record.blockNumber,
        blockHash: record.blockHash,
        parentHash: record.parentHash,
      },
      checks,
    };
  }

  const chain = {
    chainId: chainStatus.chainId,
    contractAddress: chainStatus.contractAddress,
    txHash: record.transactionHash,
    blockNumber: record.blockNumber,
    blockHash: record.blockHash,
    parentHash: record.parentHash,
  };
  return {
    status: electionState.finalized ? 'FINALIZED' : 'ANCHORED',
    chain,
    checks,
  };
}
