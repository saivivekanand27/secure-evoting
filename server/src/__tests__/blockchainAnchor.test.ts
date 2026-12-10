import { createHash } from 'node:crypto';
import { ZeroHash } from 'ethers';
import { describe, expect, it } from 'vitest';
import {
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
import {
  anchorClosedElectionBallots,
  evaluateBlockchainIntegrity,
} from '../services/blockchainAnchor.service.js';

class MemoryLedger implements IBlockchainLedger {
  readonly maxBatchSize = 50;
  readonly batches: number[] = [];
  readonly records: LedgerBallotRecord[] = [];
  failAfterNextBatch = false;
  state: LedgerElectionState = {
    closed: false,
    expectedBallots: 0,
    ballotsRecorded: 0,
    chainHead: ZeroHash,
    tallyHash: ZeroHash,
  };

  async getChainStatus() {
    return { chainId: 31337, contractAddress: '0x0000000000000000000000000000000000000000', connected: true as const };
  }

  async registerElection(_electionId: string) {}
  async reRegisterElection(_electionId: string) {}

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

  async recordBallots(electionId: string, startIndex: number, ballots: LedgerBallot[]) {
    expect(startIndex).toBe(this.records.length);
    this.batches.push(ballots.length);
    let chainHead = this.state.chainHead;
    for (let offset = 0; offset < ballots.length; offset++) {
      const ballot = ballots[offset];
      if (!ballot) throw new Error('missing fixture ballot');
      const index = startIndex + offset;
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
        transactionHash: `0x${(index + 1).toString(16).padStart(64, '0')}`,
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
  it('records complete ciphertexts in bounded shuffled batches and verifies the linked block view', async () => {
    const electionId = 'election-test';
    const ballots = ballotFixture(3);
    const ledger = new MemoryLedger();
    const setHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));

    await anchorClosedElectionBallots(ledger, electionId, ballots, setHash, 2);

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
});
