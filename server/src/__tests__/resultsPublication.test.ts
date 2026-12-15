import { createHash, randomUUID } from 'node:crypto';
import { ZeroHash } from 'ethers';
import { describe, expect, it } from 'vitest';
import { prisma } from '../config/database.js';
import type {
  IBlockchainLedger,
  LedgerBallotRecord,
  LedgerElectionState,
} from '../blockchain/ledgerClient.js';
import { computeBallotChainHead, electionChainId, sortedBallotSetHash } from '../blockchain/anchorUtils.js';
import { getPublishedVoterResults, getResultPublicationStatus, publishElectionResults } from '../services/results.service.js';
import { systemClock } from '../lib/clock.js';

class ResultsLedger implements IBlockchainLedger {
  readonly maxBatchSize = 50;
  records: LedgerBallotRecord[] = [];
  state: LedgerElectionState = {
    registered: true,
    closed: true,
    finalized: true,
    expectedBallots: 1,
    ballotsRecorded: 1,
    chainHead: ZeroHash,
    tallyHash: ZeroHash,
  };
  finalizationHash: string | null = `0x${'d'.repeat(64)}`;

  async getChainStatus() {
    return { chainId: 31337, contractAddress: `0x${'a'.repeat(40)}`, connected: true as const };
  }
  async registerElection() {}
  async reRegisterElection() {}
  async closeElection() {}
  async getElectionState() { return { ...this.state }; }
  async getBallotRecords() { return this.records; }
  async getFinalizationTransactionHash() { return this.finalizationHash; }
  async isNullifierUsed() { return false; }
  async recordBallots() { return `0x${'e'.repeat(64)}`; }
  async anchorTally() {}
}

async function createGateFixture() {
  const now = new Date();
  const admin = await prisma.adminUser.create({
    data: { fullName: 'Results Gate Admin', email: `results-admin-${randomUUID()}@example.test`, passwordHash: 'unused' },
  });
  const election = await prisma.election.create({
    data: {
      title: 'Results Gate Election',
      status: 'CLOSED',
      startTime: new Date(now.getTime() - 3_600_000),
      endTime: new Date(now.getTime() - 60_000),
      closedAt: new Date(now.getTime() - 60_000),
      createdById: admin.id,
    },
  });
  const candidate = await prisma.candidate.create({
    data: { electionId: election.id, name: 'Gate Candidate', nameKey: 'gate candidate', displayOrder: 1 },
  });
  const ciphertext = Buffer.alloc(384, 23);
  const ballotHash = createHash('sha256').update(ciphertext).digest('hex');
  const nullifier = '4'.repeat(64);
  await prisma.ballot.create({
    data: { electionId: election.id, nullifier, ciphertext, ciphertextHash: ballotHash, keyVersion: 1, castHour: now },
  });
  const setHash = sortedBallotSetHash([ballotHash]);
  const previous = ZeroHash;
  const chainHead = computeBallotChainHead(previous, electionChainId(election.id), 0, ballotHash, nullifier, ciphertext);
  await prisma.electionTally.create({
    data: {
      electionId: election.id,
      results: { [candidate.id]: 1 },
      invalidCount: 0,
      totalBallots: 1,
      ballotSetHash: setHash,
      talliedAt: now,
      talliedById: admin.id,
    },
  });
  const ledger = new ResultsLedger();
  ledger.state = {
    registered: true,
    closed: true,
    finalized: true,
    expectedBallots: 1,
    ballotsRecorded: 1,
    chainHead,
    tallyHash: `0x${setHash}`,
  };
  ledger.records = [{
    electionId: electionChainId(election.id),
    index: 0,
    ciphertextHash: ballotHash,
    nullifier,
    ciphertext,
    chainHead,
    transactionHash: `0x${'f'.repeat(64)}`,
    logIndex: 0,
    blockNumber: 8,
    blockHash: `0x${'2'.repeat(64)}`,
    parentHash: `0x${'3'.repeat(64)}`,
    timestamp: Math.floor(now.getTime() / 1000),
  }];
  return { admin, election, candidate, ciphertext, ballotHash, ledger };
}

describe('verified results publication gate', () => {
  const gateFailures: Array<[string, (fixture: Awaited<ReturnType<typeof createGateFixture>>) => Promise<void>]> = [
    ['closed', async (fixture: Awaited<ReturnType<typeof createGateFixture>>) => {
      await prisma.election.update({
        where: { id: fixture.election.id },
        data: { status: 'PUBLISHED', endTime: new Date(Date.now() + 60_000), closedAt: null },
      });
    }],
    ['finalized', async (fixture: Awaited<ReturnType<typeof createGateFixture>>) => {
      fixture.ledger.state.finalized = false;
    }],
    ['noPendingBallots', async (fixture: Awaited<ReturnType<typeof createGateFixture>>) => {
      const job = await prisma.chainAnchorJob.create({
        data: { electionId: fixture.election.id, status: 'PENDING' },
      });
      await prisma.chainAnchorBatch.create({
        data: {
          jobId: job.id,
          electionId: fixture.election.id,
          startIndex: 0,
          ballotCount: 1,
          orderSeed: randomUUID(),
          status: 'PENDING',
        },
      });
    }],
    ['tallied', async (fixture: Awaited<ReturnType<typeof createGateFixture>>) => {
      await prisma.electionTally.delete({ where: { electionId: fixture.election.id } });
    }],
    ['tallyCountMatches', async (fixture: Awaited<ReturnType<typeof createGateFixture>>) => {
      await prisma.electionTally.update({
        where: { electionId: fixture.election.id },
        data: { totalBallots: 2 },
      });
    }],
    ['tallyConsistent', async (fixture: Awaited<ReturnType<typeof createGateFixture>>) => {
      await prisma.electionTally.update({
        where: { electionId: fixture.election.id },
        data: { invalidCount: 1 },
      });
    }],
    ['verified', async (fixture: Awaited<ReturnType<typeof createGateFixture>>) => {
      const record = fixture.ledger.records[0]!;
      fixture.ledger.records[0] = { ...record, ciphertext: Buffer.from(record.ciphertext).fill(17) };
    }],
    ['tallyHashMatches', async (fixture: Awaited<ReturnType<typeof createGateFixture>>) => {
      fixture.ledger.state.tallyHash = `0x${'9'.repeat(64)}`;
    }],
    ['finalizationTransaction', async (fixture: Awaited<ReturnType<typeof createGateFixture>>) => {
      fixture.ledger.finalizationHash = null;
    }],
  ];

  it.each(gateFailures)('reports %s as an unmet condition', async (key, invalidate) => {
    const fixture = await createGateFixture();
    await invalidate(fixture);
    const status = await getResultPublicationStatus(fixture.election.id, fixture.ledger, systemClock);
    expect(status.conditions.find((condition) => condition.key === key)?.passed).toBe(false);
    expect(status.unmetConditions.length).toBeGreaterThan(0);
  });

  it('passes every condition, publishes idempotently, and audits once', async () => {
    const fixture = await createGateFixture();
    const status = await getResultPublicationStatus(fixture.election.id, fixture.ledger, systemClock);
    expect(status.ready).toBe(true);
    expect(status.unmetConditions).toEqual([]);
    const first = await publishElectionResults(fixture.election.id, fixture.admin.id, fixture.ledger, systemClock);
    const second = await publishElectionResults(fixture.election.id, fixture.admin.id, fixture.ledger, systemClock);
    expect(second).toEqual(first);
    expect(await prisma.adminAuditLog.count({
      where: { action: 'election.results.publish', electionId: fixture.election.id },
    })).toBe(1);
  });

  it('blocks publication when an anchored database ballot ciphertext is tampered with', async () => {
    const fixture = await createGateFixture();
    const tamperedCiphertext = Buffer.from(fixture.ciphertext);
    tamperedCiphertext[0] = (tamperedCiphertext[0] ?? 0) ^ 1;
    await prisma.ballot.update({
      where: { electionId_nullifier: { electionId: fixture.election.id, nullifier: '4'.repeat(64) } },
      data: { ciphertext: tamperedCiphertext },
    });

    await expect(
      publishElectionResults(fixture.election.id, fixture.admin.id, fixture.ledger, systemClock),
    ).rejects.toMatchObject({
      statusCode: 409,
      details: {
        unmetConditions: expect.arrayContaining(['Fresh blockchain integrity verification passes']),
      },
    });
    expect(await prisma.electionResultPublication.findUnique({
      where: { electionId: fixture.election.id },
    })).toBeNull();
  });

  it('hides unpublished results and returns 404 to voters who are not eligible', async () => {
    const fixture = await createGateFixture();
    const eligible = await prisma.voter.create({
      data: { fullName: 'Eligible Result Voter', voterId: `RESULT-${randomUUID()}`, email: `eligible-${randomUUID()}@example.test`, passwordHash: 'unused' },
    });
    await prisma.electionVoter.create({
      data: { electionId: fixture.election.id, voterId: eligible.id, addedById: fixture.admin.id },
    });
    await expect(getPublishedVoterResults(fixture.election.id, eligible.id)).rejects.toMatchObject({ statusCode: 404 });
    const ineligible = await prisma.voter.create({
      data: { fullName: 'Ineligible Result Voter', voterId: `RESULT-${randomUUID()}`, email: `ineligible-${randomUUID()}@example.test`, passwordHash: 'unused' },
    });
    await expect(getPublishedVoterResults(fixture.election.id, ineligible.id)).rejects.toMatchObject({ statusCode: 404 });
  });

  it('returns accurate winner, tie, valid-ballot percentages, and turnout', async () => {
    const admin = await prisma.adminUser.create({
      data: { fullName: 'Published Result Admin', email: `published-${randomUUID()}@example.test`, passwordHash: 'unused' },
    });
    const election = await prisma.election.create({
      data: {
        title: 'Published Results',
        status: 'CLOSED',
        startTime: new Date(Date.now() - 3_600_000),
        endTime: new Date(Date.now() - 60_000),
        closedAt: new Date(),
        createdById: admin.id,
      },
    });
    const voters = await Promise.all(Array.from({ length: 4 }, (_, index) =>
      prisma.voter.create({
        data: {
          fullName: `Results Voter ${index}`,
          voterId: `RESULT-${randomUUID()}`,
          email: `results-${randomUUID()}@example.test`,
          passwordHash: 'unused',
        },
      }),
    ));
    const voter = voters[0]!;
    await prisma.electionVoter.createMany({
      data: voters.map((entry) => ({
        electionId: election.id,
        voterId: entry.id,
        addedById: admin.id,
      })),
    });
    const candidates = await Promise.all([
      prisma.candidate.create({ data: { electionId: election.id, name: 'Alpha', nameKey: 'alpha', displayOrder: 1 } }),
      prisma.candidate.create({ data: { electionId: election.id, name: 'Beta', nameKey: 'beta', displayOrder: 2 } }),
    ]);
    await prisma.electionTally.create({
      data: {
        electionId: election.id,
        results: { [candidates[0]!.id]: 2, [candidates[1]!.id]: 1 },
        invalidCount: 1,
        totalBallots: 4,
        ballotSetHash: 'b'.repeat(64),
        talliedAt: new Date(),
        talliedById: admin.id,
      },
    });
    await prisma.electionResultPublication.create({
      data: {
        electionId: election.id,
        publishedById: admin.id,
        finalizationTxHash: `0x${'e'.repeat(64)}`,
        ballotSetHash: 'b'.repeat(64),
      },
    });

    const results = await getPublishedVoterResults(election.id, voter.id);
    expect(results.totalValidBallots).toBe(3);
    expect(results.turnout).toEqual({ ballots: 4, eligible: 4, percentage: 100 });
    expect(results.winner).toBe('Alpha');
    expect(results.candidates[0]!.percentage).toBeCloseTo(200 / 3);
    expect(results.candidates[1]!.percentage).toBeCloseTo(100 / 3);

    await prisma.electionTally.update({
      where: { electionId: election.id },
      data: { results: { [candidates[0]!.id]: 2, [candidates[1]!.id]: 2 }, totalBallots: 4, invalidCount: 0 },
    });
    const tie = await getPublishedVoterResults(election.id, voter.id);
    expect(tie.winner).toBe('TIE');
  });
});
