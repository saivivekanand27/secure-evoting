import { createHash, randomUUID } from 'node:crypto';
import { ZeroHash } from 'ethers';
import { describe, expect, it } from 'vitest';
import {
  computeBallotChainHead,
  createAnchorOrder,
  createRandomAnchorOrder,
  electionChainId,
  serializeAnchorOrder,
  sortedBallotSetHash,
} from '../blockchain/anchorUtils.js';
import type {
  IBlockchainLedger,
  LedgerBallot,
  LedgerBallotRecord,
  LedgerElectionState,
} from '../blockchain/ledgerClient.js';
import { prisma } from '../config/database.js';
import { processAnchorWorkerOnce } from '../services/anchorWorker.service.js';
import {
  anchorClosedElectionBallots,
  evaluateBlockchainIntegrity,
} from '../services/blockchainAnchor.service.js';

class MemoryLedger implements IBlockchainLedger {
  readonly maxBatchSize = 50;
  readonly batches: number[] = [];
  readonly records: LedgerBallotRecord[] = [];
  readonly usedNullifiers = new Set<string>();
  failAfterNextBatch = false;
  state: LedgerElectionState = {
    registered: true,
    closed: false,
    finalized: false,
    expectedBallots: 0,
    ballotsRecorded: 0,
    chainHead: ZeroHash,
    tallyHash: ZeroHash,
  };

  async getChainStatus() {
    return { chainId: 31337, contractAddress: '0x0000000000000000000000000000000000000000', connected: true as const };
  }

  async registerElection() {}
  async reRegisterElection() {}
  async isNullifierUsed(_electionId: string, nullifier: string) {
    return this.usedNullifiers.has(nullifier) || this.records.some((record) => record.nullifier === nullifier);
  }

  async closeElection(_electionId: string, expectedBallotCount: number) {
    if (this.state.closed && this.state.expectedBallots !== expectedBallotCount) {
      throw new Error('conflicting expected ballot count');
    }
    this.state = { ...this.state, closed: true, expectedBallots: expectedBallotCount };
  }

  async getElectionState() {
    return { ...this.state };
  }

  async getBallotRecords() {
    return this.records.map((record) => ({ ...record, ciphertext: Buffer.from(record.ciphertext) }));
  }

  async getFinalizationTransactionHash() {
    return this.state.finalized ? `0x${'f'.repeat(64)}` : null;
  }

  async recordBallots(electionId: string, startIndex: number, ballots: LedgerBallot[]): Promise<string> {
    expect(startIndex).toBe(this.records.length);
    this.batches.push(ballots.length);
    let chainHead = this.state.chainHead;
    const transactionHash = `0x${(startIndex + 1).toString(16).padStart(64, '0')}`;
    for (let offset = 0; offset < ballots.length; offset++) {
      const ballot = ballots[offset];
      if (!ballot) throw new Error('missing fixture ballot');
      const index = startIndex + offset;
      this.usedNullifiers.add(ballot.nullifier);
      chainHead = computeBallotChainHead(
        chainHead,
        electionChainId(electionId),
        index,
        ballot.ciphertextHash,
        ballot.nullifier,
        ballot.ciphertext,
      );
      this.records.push({
        ...ballot,
        ciphertext: Buffer.from(ballot.ciphertext),
        electionId: electionChainId(electionId),
        index,
        chainHead,
        transactionHash,
        logIndex: offset,
        blockNumber: index + 1,
        blockHash: `0x${(index + 10).toString(16).padStart(64, '0')}`,
        parentHash: `0x${(index + 9).toString(16).padStart(64, '0')}`,
        timestamp: 1_700_000_000 + index,
      });
    }
    this.state = {
      ...this.state,
      ballotsRecorded: this.records.length,
      chainHead,
    };
    if (this.failAfterNextBatch) {
      this.failAfterNextBatch = false;
      throw new Error('RPC response lost after transaction inclusion');
    }
    return `0x${(startIndex + 1).toString(16).padStart(64, '0')}`;
  }

  async anchorTally(_electionId: string, ballotSetHash: string) {
    this.state = { ...this.state, tallyHash: `0x${ballotSetHash}` };
  }
}

function ballotFixture(count: number): LedgerBallot[] {
  return Array.from({ length: count }, (_, index) => {
    const ciphertext = Buffer.alloc(384, index + 1);
    return {
      ciphertext,
      ciphertextHash: createHash('sha256').update(ciphertext).digest('hex'),
      nullifier: (index + 100).toString(16).padStart(64, '0'),
    };
  });
}

describe('blockchain ballot anchoring', () => {
  it('creates a CSPRNG-shuffled order and restores that exact persisted permutation', () => {
    const electionId = 'election-random-order';
    const ballots = ballotFixture(8);
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    const randomized = createRandomAnchorOrder(ballots);
    const persistedOrder = serializeAnchorOrder(randomized);

    expect(randomized.map((ballot) => ballot.ciphertextHash).sort()).toEqual(
      ballots.map((ballot) => ballot.ciphertextHash).sort(),
    );
    expect(
      createAnchorOrder(ballots, electionId, setHash, persistedOrder).map((ballot) => ballot.ciphertextHash),
    ).toEqual(randomized.map((ballot) => ballot.ciphertextHash));
  });

  it('anchors a bounded batch through AnchorWorker while the election is ACTIVE', async () => {
    const now = new Date();
    const admin = await prisma.adminUser.create({
      data: {
        fullName: 'Anchor Worker Test Admin',
        email: `anchor-worker-${randomUUID()}@example.test`,
        passwordHash: 'not-used-in-test',
      },
    });
    const election = await prisma.election.create({
      data: {
        title: 'Active anchor worker test',
        status: 'PUBLISHED',
        startTime: new Date(now.getTime() - 60_000),
        endTime: new Date(now.getTime() + 60 * 60_000),
        createdById: admin.id,
      },
    });
    const ballots = ballotFixture(3);
    await prisma.chainAnchorJob.create({ data: { electionId: election.id } });
    await prisma.ballot.createMany({
      data: ballots.map((ballot, index) => ({
        electionId: election.id,
        nullifier: ballot.nullifier,
        ciphertext: ballot.ciphertext,
        ciphertextHash: ballot.ciphertextHash,
        keyVersion: 1,
        castHour: now,
        id: `anchor-worker-ballot-${index}`,
      })),
    });
    const ledger = new MemoryLedger();

    const result = await processAnchorWorkerOnce(
      ledger,
      2,
      { now: () => now },
      'anchor-worker-test',
    );
    const job = await prisma.chainAnchorJob.findUniqueOrThrow({ where: { electionId: election.id } });

    expect(result.processed).toBe(2);
    expect(ledger.records).toHaveLength(2);
    expect(ledger.state.closed).toBe(false);
    expect(job.status).toBe('PENDING');
    expect(job.orderSeed).toMatch(/^order-v1:/);
    expect(await prisma.chainAnchorBatch.count({ where: { electionId: election.id } })).toBe(1);
  });

  it('records complete ciphertexts in bounded shuffled batches and verifies the linked block view', async () => {
    const electionId = 'election-test';
    const ballots = ballotFixture(3);
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    const orderSeed = serializeAnchorOrder(createRandomAnchorOrder(ballots));

    await anchorClosedElectionBallots(ledger, electionId, ballots, setHash, 2, orderSeed);

    expect(ledger.batches).toEqual([2, 1]);
    expect(ledger.records).toHaveLength(3);
    for (const record of ledger.records) {
      const source = ballots.find((ballot) => ballot.ciphertextHash === record.ciphertextHash);
      expect(source).toBeDefined();
      expect(record.ciphertext).toEqual(source?.ciphertext);
      expect(record.ciphertext).toHaveLength(384);
    }
    const view = evaluateBlockchainIntegrity(
      electionId,
      ballots,
      ledger.records,
      ledger.state,
      null,
      true,
      orderSeed,
    );
    expect(view.status).toBe('VERIFIED');
    expect(view.checks).toMatchObject({
      ciphertextBytes: true,
      sequentialIndexes: true,
      linkedHashes: true,
    });
    expect(view.blocks[0]).not.toHaveProperty('ciphertext');
    expect(view.blocks[0]).toHaveProperty('parentHash');
  });

  it('resumes a matching partial anchor but refuses a mismatched existing ciphertext', async () => {
    const electionId = 'election-resume';
    const ballots = ballotFixture(3);
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    const order = createAnchorOrder(ballots, electionId, setHash);

    await ledger.closeElection(electionId, ballots.length);
    await ledger.recordBallots(electionId, 0, order.slice(0, 1));
    await anchorClosedElectionBallots(ledger, electionId, ballots, setHash, 2);
    expect(ledger.batches).toEqual([1, 2]);

    ledger.records[0]!.ciphertext[0] ^= 0xff;
    await expect(
      anchorClosedElectionBallots(ledger, electionId, ballots, setHash, 2),
    ).rejects.toThrow(/does not match the database ballot/);
  });

  it('recovers when a batch was included but its RPC response was lost', async () => {
    const electionId = 'election-timeout';
    const ballots = ballotFixture(3);
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    ledger.failAfterNextBatch = true;

    await anchorClosedElectionBallots(ledger, electionId, ballots, setHash, 2);

    expect(ledger.records).toHaveLength(3);
    expect(ledger.batches).toEqual([2, 1]);
  });

  it('flags ciphertext-byte and tally-hash mismatches in integrity results', async () => {
    const electionId = 'election-integrity';
    const ballots = ballotFixture(1);
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    await anchorClosedElectionBallots(ledger, electionId, ballots, setHash, 1);
    ledger.records[0]!.ciphertext[10] ^= 0xff;

    const view = evaluateBlockchainIntegrity(
      electionId,
      ballots,
      ledger.records,
      { ...ledger.state, tallyHash: `0x${'f'.repeat(64)}` },
      setHash,
    );
    expect(view.status).toBe('MISMATCH');
    expect(view.checks.ciphertextBytes).toBe(false);
    expect(view.checks.tallyHash).toBe(false);
  });

  it('case 3: detects and restores a modified database ballotHash/ciphertextHash', () => {
    const electionId = 'tamper-case-3';
    const ballots = ballotFixture(2);
    const ledger = new MemoryLedger();
    const orderSeed = serializeAnchorOrder(createRandomAnchorOrder(ballots));
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    ledger.closeElection(electionId, 2);
    return ledger.recordBallots(electionId, 0, createAnchorOrder(ballots, electionId, setHash, orderSeed)).then(() => {
      const original = ballots[0]!.ciphertextHash;
      ballots[0]!.ciphertextHash = '0'.repeat(64);
      const mismatch = evaluateBlockchainIntegrity(electionId, ballots, ledger.records, ledger.state, null, true, orderSeed);
      expect(mismatch.status).toBe('MISMATCH');
      expect(mismatch.checks.ballotHashes).toBe(false);
      ballots[0]!.ciphertextHash = original;
      const restored = evaluateBlockchainIntegrity(electionId, ballots, ledger.records, ledger.state, null, true, orderSeed);
      expect(restored.status).toBe('VERIFIED');
    });
  });

  it('case 4: detects and restores a modified database nullifier', () => {
    const electionId = 'tamper-case-4';
    const ballots = ballotFixture(1);
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    const orderSeed = serializeAnchorOrder(createRandomAnchorOrder(ballots));
    return ledger.closeElection(electionId, 1)
      .then(() => ledger.recordBallots(electionId, 0, createAnchorOrder(ballots, electionId, setHash, orderSeed)))
      .then(() => {
        const original = ballots[0]!.nullifier;
        ballots[0]!.nullifier = '1'.repeat(64);
        const mismatch = evaluateBlockchainIntegrity(electionId, ballots, ledger.records, ledger.state, null, true, orderSeed);
        expect(mismatch.status).toBe('MISMATCH');
        expect(mismatch.checks.nullifiers).toBe(false);
        ballots[0]!.nullifier = original;
        const restored = evaluateBlockchainIntegrity(electionId, ballots, ledger.records, ledger.state, null, true, orderSeed);
        expect(restored.status).toBe('VERIFIED');
      });
  });

  it('case 5: detects an on-chain event missing from the DB and a DB ballot missing on-chain', () => {
    const electionId = 'tamper-case-5';
    const ballots = ballotFixture(2);
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    const orderSeed = serializeAnchorOrder(createRandomAnchorOrder(ballots));
    return ledger.closeElection(electionId, 2)
      .then(() => ledger.recordBallots(electionId, 0, createAnchorOrder(ballots, electionId, setHash, orderSeed)))
      .then(() => {
        const missingOnChainFromDb = ledger.records.slice(0, 1);
        const dbMissingEvent = evaluateBlockchainIntegrity(electionId, ballots, missingOnChainFromDb, ledger.state, null, true, orderSeed);
        expect(dbMissingEvent.status).toBe('MISMATCH');
        expect(dbMissingEvent.checks.ballotCounts).toBe(false);

        const chainMissingDbBallot = evaluateBlockchainIntegrity(electionId, ballots.slice(0, 1), ledger.records, ledger.state, null, true, orderSeed);
        expect(chainMissingDbBallot.status).toBe('MISMATCH');
        expect(chainMissingDbBallot.checks.ballotCounts).toBe(false);

        const restored = evaluateBlockchainIntegrity(electionId, ballots, ledger.records, ledger.state, null, true, orderSeed);
        expect(restored.status).toBe('VERIFIED');
      });
  });

  it('case 6: detects event index or chainHead inconsistency and restores it', () => {
    const electionId = 'tamper-case-6';
    const ballots = ballotFixture(2);
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    const orderSeed = serializeAnchorOrder(createRandomAnchorOrder(ballots));
    return ledger.closeElection(electionId, 2)
      .then(() => ledger.recordBallots(electionId, 0, createAnchorOrder(ballots, electionId, setHash, orderSeed)))
      .then(() => {
        const originalIndex = ledger.records[1]!.index;
        const originalHead = ledger.records[1]!.chainHead;
        ledger.records[1]!.index = 99;
        ledger.records[1]!.chainHead = '0x' + 'f'.repeat(64);
        const mismatch = evaluateBlockchainIntegrity(electionId, ballots, ledger.records, ledger.state, null, true, orderSeed);
        expect(mismatch.status).toBe('MISMATCH');
        expect(mismatch.checks.sequentialIndexes).toBe(false);
        expect(mismatch.checks.linkedHashes).toBe(false);
        ledger.records[1]!.index = originalIndex;
        ledger.records[1]!.chainHead = originalHead;
        const restored = evaluateBlockchainIntegrity(electionId, ballots, ledger.records, ledger.state, null, true, orderSeed);
        expect(restored.status).toBe('VERIFIED');
      });
  });

  it('case 7: detects contract chainHead or finalBallotSetHash mismatch and restores it', () => {
    const electionId = 'tamper-case-7';
    const ballots = ballotFixture(1);
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    const orderSeed = serializeAnchorOrder(createRandomAnchorOrder(ballots));
    return ledger.closeElection(electionId, 1)
      .then(() => ledger.recordBallots(electionId, 0, createAnchorOrder(ballots, electionId, setHash, orderSeed)))
      .then(() => ledger.anchorTally(electionId, setHash))
      .then(() => {
        const originalChainHead = ledger.state.chainHead;
        const originalTallyHash = ledger.state.tallyHash;
        ledger.state = {
          ...ledger.state,
          chainHead: '0x' + 'a'.repeat(64),
          tallyHash: '0x' + 'b'.repeat(64),
        };
        const mismatch = evaluateBlockchainIntegrity(electionId, ballots, ledger.records, ledger.state, setHash, true, orderSeed);
        expect(mismatch.status).toBe('MISMATCH');
        expect(mismatch.checks.finalChainHead).toBe(false);
        expect(mismatch.checks.tallyHash).toBe(false);
        ledger.state = { ...ledger.state, chainHead: originalChainHead, tallyHash: originalTallyHash };
        const restored = evaluateBlockchainIntegrity(electionId, ballots, ledger.records, ledger.state, setHash, true, orderSeed);
        expect(restored.status).toBe('VERIFIED');
      });
  });

  it('concurrent workers atomically claim one job and never record one ballot twice', async () => {
    const now = new Date();
    const admin = await prisma.adminUser.create({
      data: { fullName: 'Concurrent Worker Admin', email: `anchor-concurrent-${randomUUID()}@example.test`, passwordHash: 'unused' },
    });
    const election = await prisma.election.create({
      data: {
        title: 'Concurrent anchor test',
        status: 'PUBLISHED',
        startTime: new Date(now.getTime() - 60_000),
        endTime: new Date(now.getTime() + 60 * 60_000),
        createdById: admin.id,
      },
    });
    await prisma.chainAnchorJob.create({ data: { electionId: election.id } });
    await prisma.ballot.createMany({
      data: ballotFixture(4).map((ballot, index) => ({
        electionId: election.id,
        nullifier: ballot.nullifier,
        ciphertext: ballot.ciphertext,
        ciphertextHash: ballot.ciphertextHash,
        keyVersion: 1,
        castHour: now,
        id: `concurrent-ballot-${index}`,
      })),
    });
    const ledger = new MemoryLedger();
    await Promise.all([
      processAnchorWorkerOnce(ledger, 2, { now: () => now }, 'worker-a', 120),
      processAnchorWorkerOnce(ledger, 2, { now: () => now }, 'worker-b', 120),
    ]);

    expect(ledger.records).toHaveLength(4);
    expect(new Set(ledger.records.map((record) => record.nullifier)).size).toBe(4);
    expect(ledger.batches).toEqual([2, 2]);
  });

  it('recovers a worker crash after claim', async () => {
    const now = new Date();
    const admin = await prisma.adminUser.create({
      data: { fullName: 'Crash Claim Admin', email: `crash-claim-${randomUUID()}@example.test`, passwordHash: 'unused' },
    });
    const election = await prisma.election.create({
      data: { title: 'Crash claim', status: 'PUBLISHED', startTime: new Date(now.getTime() - 60_000), endTime: new Date(now.getTime() + 60 * 60_000), createdById: admin.id },
    });
    await prisma.chainAnchorJob.create({
      data: { electionId: election.id, status: 'LOCKED', claimedAt: new Date(now.getTime() - 300_000), lockedAt: new Date(now.getTime() - 300_000), lockedBy: 'crashed-worker' },
    });
    const ledger = new MemoryLedger();
    await processAnchorWorkerOnce(ledger, 2, { now: () => now }, 'recovery-worker', 120);
    const job = await prisma.chainAnchorJob.findUniqueOrThrow({ where: { electionId: election.id } });
    expect(job.status).toBe('PENDING');
    expect(job.claimedAt).toBeNull();
    expect(ledger.records).toHaveLength(0);
  });

  it('reconciles a crash after a transaction was mined before DB update', async () => {
    const now = new Date();
    const admin = await prisma.adminUser.create({
      data: { fullName: 'Mined Crash Admin', email: `crash-mined-${randomUUID()}@example.test`, passwordHash: 'unused' },
    });
    const election = await prisma.election.create({
      data: { title: 'Mined crash', status: 'PUBLISHED', startTime: new Date(now.getTime() - 60_000), endTime: new Date(now.getTime() + 60 * 60_000), createdById: admin.id },
    });
    const ballots = ballotFixture(2);
    await prisma.ballot.createMany({
      data: ballots.map((ballot, index) => ({
        electionId: election.id,
        nullifier: ballot.nullifier,
        ciphertext: ballot.ciphertext,
        ciphertextHash: ballot.ciphertextHash,
        keyVersion: 1,
        castHour: now,
        id: `mined-crash-${index}`,
      })),
    });
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
    const ordered = createAnchorOrder(ballots, election.id, setHash);
    await ledger.recordBallots(election.id, 0, ordered);
    const job = await prisma.chainAnchorJob.create({
      data: {
        electionId: election.id,
        status: 'LOCKED',
        claimedAt: new Date(now.getTime() - 300_000),
        lockedAt: new Date(now.getTime() - 300_000),
        lockedBy: 'crashed-worker',
      },
    });
    await prisma.chainAnchorBatch.create({
      data: {
        jobId: job.id,
        electionId: election.id,
        startIndex: 0,
        ballotCount: 2,
        orderSeed: 'order-v1:test',
        ballotHashes: ordered.map((ballot) => ballot.ciphertextHash),
        nullifiers: ordered.map((ballot) => ballot.nullifier),
        status: 'SUBMITTING',
      },
    });
    await processAnchorWorkerOnce(ledger, 2, { now: () => now }, 'recovery-worker', 120);
    const batches = await prisma.chainAnchorBatch.findMany({ where: { jobId: job.id } });
    expect(batches).toHaveLength(1);
    expect(batches[0]?.status).toBe('MINED');
  });

  it('handles a dropped transaction safely and pre-checks nullifiers before resubmission', async () => {
    const now = new Date();
    const admin = await prisma.adminUser.create({
      data: { fullName: 'Dropped Tx Admin', email: `dropped-tx-${randomUUID()}@example.test`, passwordHash: 'unused' },
    });
    const election = await prisma.election.create({
      data: { title: 'Dropped transaction', status: 'PUBLISHED', startTime: new Date(now.getTime() - 60_000), endTime: new Date(now.getTime() + 60 * 60_000), createdById: admin.id },
    });
    const ballots = ballotFixture(1);
    await prisma.ballot.create({
      data: { electionId: election.id, nullifier: ballots[0]!.nullifier, ciphertext: ballots[0]!.ciphertext, ciphertextHash: ballots[0]!.ciphertextHash, keyVersion: 1, castHour: now },
    });
    const ledger = new MemoryLedger();
    const job = await prisma.chainAnchorJob.create({
      data: { electionId: election.id, status: 'LOCKED', claimedAt: new Date(now.getTime() - 300_000), lockedAt: new Date(now.getTime() - 300_000), lockedBy: 'crashed-worker' },
    });
    await prisma.chainAnchorBatch.create({
      data: { jobId: job.id, electionId: election.id, startIndex: 0, ballotCount: 1, orderSeed: 'order-v1:test', ballotHashes: [ballots[0]!.ciphertextHash], nullifiers: [ballots[0]!.nullifier], status: 'SUBMITTING' },
    });

    await processAnchorWorkerOnce(ledger, 2, { now: () => now }, 'recovery-worker', 120);
    const dropped = await prisma.chainAnchorJob.findUniqueOrThrow({ where: { electionId: election.id } });
    expect(dropped.status).not.toBe('LOCKED');
    expect(ledger.records).toHaveLength(1);

    const precheckLedger = new MemoryLedger();
    precheckLedger.usedNullifiers.add(ballots[0]!.nullifier);
    await prisma.chainAnchorBatch.updateMany({
      where: { electionId: election.id },
      data: { status: 'SUBMITTING' },
    });
    await prisma.chainAnchorJob.update({
      where: { electionId: election.id },
      data: { status: 'LOCKED', claimedAt: new Date(now.getTime() - 300_000), lockedAt: new Date(now.getTime() - 300_000), lockedBy: 'crashed-worker' },
    });
    await processAnchorWorkerOnce(precheckLedger, 2, { now: () => now }, 'nullifier-recovery-worker', 120);
    expect(precheckLedger.records).toHaveLength(0);
  });
});
