import { createHash, randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../config/database.js';
import { createApp } from '../app.js';
import { generateToken } from '../services/auth.service.js';
import type {
  IBlockchainLedger,
  LedgerBallotRecord,
  LedgerElectionState,
} from '../blockchain/ledgerClient.js';

class ReceiptLedger implements IBlockchainLedger {
  readonly maxBatchSize = 50;
  records: LedgerBallotRecord[] = [];
  finalized = false;
  unavailable = false;

  async getChainStatus() {
    if (this.unavailable) throw new Error('RPC unavailable');
    return { chainId: 31337, contractAddress: `0x${'a'.repeat(40)}`, connected: true as const };
  }
  async registerElection() {}
  async reRegisterElection() {}
  async closeElection() {}
  async getElectionState(): Promise<LedgerElectionState> {
    if (this.unavailable) throw new Error('RPC unavailable');
    return {
      registered: true,
      closed: true,
      finalized: this.finalized,
      expectedBallots: this.records.length,
      ballotsRecorded: this.records.length,
      chainHead: `0x${'b'.repeat(64)}`,
      tallyHash: this.finalized ? `0x${'c'.repeat(64)}` : `0x${'0'.repeat(64)}`,
    };
  }
  async getBallotRecords() {
    if (this.unavailable) throw new Error('RPC unavailable');
    return this.records;
  }
  async getFinalizationTransactionHash() {
    return this.finalized ? `0x${'d'.repeat(64)}` : null;
  }
  async isNullifierUsed() { return false; }
  async recordBallots() { return `0x${'e'.repeat(64)}`; }
  async anchorTally() {}
}

async function createReceiptFixture(withBatch = false) {
  const now = new Date();
  const admin = await prisma.adminUser.create({
    data: { fullName: 'Receipt Test Admin', email: `receipt-${randomUUID()}@example.test`, passwordHash: 'unused' },
  });
  const election = await prisma.election.create({
    data: {
      title: 'Receipt Test Election',
      status: 'PUBLISHED',
      startTime: new Date(now.getTime() - 60_000),
      endTime: new Date(now.getTime() + 60 * 60_000),
      createdById: admin.id,
    },
  });
  const ciphertext = Buffer.alloc(384, 19);
  const ciphertextHash = createHash('sha256').update(ciphertext).digest('hex');
  const nullifier = '1'.repeat(64);
  await prisma.ballot.create({
    data: { electionId: election.id, nullifier, ciphertext, ciphertextHash, keyVersion: 1, castHour: now },
  });
  if (withBatch) {
    const job = await prisma.chainAnchorJob.create({ data: { electionId: election.id, status: 'PENDING' } });
    await prisma.chainAnchorBatch.create({
      data: {
        jobId: job.id,
        electionId: election.id,
        startIndex: 0,
        ballotCount: 1,
        orderSeed: ciphertextHash,
        ballotHashes: [ciphertextHash],
        nullifiers: [nullifier],
        status: 'MINED',
        transactionHash: `0x${'f'.repeat(64)}`,
      },
    });
  }
  const ledger = new ReceiptLedger();
  ledger.records = [{
    electionId: election.id,
    index: 0,
    ciphertextHash,
    nullifier,
    ciphertext,
    chainHead: `0x${'b'.repeat(64)}`,
    transactionHash: `0x${'f'.repeat(64)}`,
    logIndex: 0,
    blockNumber: 8,
    blockHash: `0x${'2'.repeat(64)}`,
    parentHash: `0x${'3'.repeat(64)}`,
    timestamp: Math.floor(now.getTime() / 1000),
  }];
  return { admin, election, ciphertext, ciphertextHash, ledger };
}

describe('public device receipt verification', () => {
  it('rejects invalid input and sets no-store', async () => {
    const response = await request(createApp({ blockchainLedger: new ReceiptLedger() }))
      .get(`/api/receipts/${'A'.repeat(64)}/verify`);
    expect(response.status).toBe(400);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('returns a generic 404 for an unknown reference without echoing it', async () => {
    const reference = '9'.repeat(64);
    const response = await request(createApp({ blockchainLedger: new ReceiptLedger() }))
      .get(`/api/receipts/${reference}/verify`);
    expect(response.status).toBe(404);
    expect(JSON.stringify(response.body)).not.toContain(reference);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('reports a database ballot as pending before a confirmed batch exists', async () => {
    const fixture = await createReceiptFixture();
    const response = await request(createApp({ blockchainLedger: fixture.ledger }))
      .get(`/api/receipts/${fixture.ciphertextHash}/verify`);
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('PENDING_ANCHOR');
    expect(response.body.data.chain).toBeNull();
  });

  it('reports a matching confirmed on-chain event as anchored', async () => {
    const fixture = await createReceiptFixture(true);
    const response = await request(createApp({ blockchainLedger: fixture.ledger }))
      .get(`/api/receipts/${fixture.ciphertextHash}/verify`);
    expect(response.body.data.status).toBe('ANCHORED');
    expect(response.body.data.chain.txHash).toBe(fixture.ledger.records[0]?.transactionHash);
    expect(response.body.data.checks.ciphertextMatches).toBe(true);
    expect(response.body.data.checks.ballotHashMatches).toBe(true);
    expect(response.headers['cache-control']).toBe('no-store');
  });

  it('reports finalized only when the matching ballot is on-chain and the election is finalized', async () => {
    const fixture = await createReceiptFixture(true);
    fixture.ledger.finalized = true;
    const response = await request(createApp({ blockchainLedger: fixture.ledger }))
      .get(`/api/receipts/${fixture.ciphertextHash}/verify`);
    expect(response.body.data.status).toBe('FINALIZED');
    expect(response.body.data.checks.electionFinalized).toBe(true);
  });

  it('retains the database-derived status and marks the chain unavailable', async () => {
    const fixture = await createReceiptFixture(true);
    fixture.ledger.unavailable = true;
    const response = await request(createApp({ blockchainLedger: fixture.ledger }))
      .get(`/api/receipts/${fixture.ciphertextHash}/verify`);
    expect(response.body.data.status).toBe('ANCHORED');
    expect(response.body.data.checks.chainEvent).toBe('UNAVAILABLE');
    expect(response.body.data.chain).toBeNull();
  });

  it('detects database ciphertext tampering against the matching chain event', async () => {
    const fixture = await createReceiptFixture(true);
    const changed = Buffer.from(fixture.ciphertext);
    changed[0] = (changed[0] ?? 0) ^ 1;
    await prisma.ballot.update({
      where: { ciphertextHash: fixture.ciphertextHash },
      data: { ciphertext: changed },
    });
    const response = await request(createApp({ blockchainLedger: fixture.ledger }))
      .get(`/api/receipts/${fixture.ciphertextHash}/verify`);
    expect(response.body.data.status).toBe('MISMATCH');
    expect(response.body.data.checks.ciphertextMatches).toBe(false);
  });

  it('ignores a valid session cookie and never includes request IP or reference in a successful response', async () => {
    const fixture = await createReceiptFixture(true);
    const voter = await prisma.voter.create({
      data: {
        fullName: 'Receipt Anonymous Route',
        voterId: `RECEIPT-${randomUUID()}`,
        email: `receipt-voter-${randomUUID()}@example.test`,
        passwordHash: 'unused',
      },
    });
    const response = await request(createApp({ blockchainLedger: fixture.ledger }))
      .get(`/api/receipts/${fixture.ciphertextHash}/verify`)
      .set('Cookie', `token=${generateToken(voter.id, 'VOTER')}`)
      .set('X-Forwarded-For', '198.51.100.27');
    expect(response.status).toBe(200);
    expect(response.body.data.status).toBe('ANCHORED');
    expect(response.body.data).not.toHaveProperty('voterId');
    expect(JSON.stringify(response.body)).not.toContain('198.51.100.27');
  });
});
