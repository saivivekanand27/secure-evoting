import 'dotenv/config';
import { ContractFactory, JsonRpcProvider, Wallet, type InterfaceAbi } from 'ethers';
import { readFileSync } from 'node:fs';
import { env } from '../src/config/env.js';
import { createBlockchainLedger, type IBlockchainLedger } from '../src/blockchain/ledgerClient.js';
import { prisma } from '../src/config/database.js';
import {
  createAnchorOrder,
  createRandomAnchorOrder,
  serializeAnchorOrder,
  sortedBallotSetHash,
} from '../src/blockchain/anchorUtils.js';

if (env.NODE_ENV === 'production') {
  throw new Error('Chain resync is forbidden in production');
}
const databaseName = decodeURIComponent(new URL(env.DATABASE_URL).pathname.replace(/^\/+/, ''));
if (databaseName.toLowerCase() === 'evoting_db') {
  throw new Error('Chain resync refuses the verified evoting_db; use a separate disposable database');
}
if (env.BLOCKCHAIN_ENABLED !== 'true') {
  throw new Error('BLOCKCHAIN_ENABLED must be true before chain resync');
}

const rpcUrl = env.CHAIN_RPC_URL ?? env.BLOCKCHAIN_RPC_URL;
const expectedChainId = env.CHAIN_ID ?? env.BLOCKCHAIN_CHAIN_ID;
const privateKey = env.RELAYER_PRIVATE_KEY ?? env.BLOCKCHAIN_OPERATOR_PRIVATE_KEY;
if (!privateKey) throw new Error('RELAYER_PRIVATE_KEY is required for chain resync');

const provider = new JsonRpcProvider(rpcUrl);
const network = await provider.getNetwork();
if (Number(network.chainId) !== expectedChainId) {
  throw new Error(`Chain ID mismatch: expected ${expectedChainId}, received ${network.chainId}`);
}

function ledgerFor(deployment: {
  id: string;
  chainId: number;
  contractAddress: string;
  deploymentBlockNumber: number;
  deploymentBlockHash: string;
}): IBlockchainLedger {
  const ledger = createBlockchainLedger(true, {
    rpcUrl,
    chainId: deployment.chainId,
    contractAddress: deployment.contractAddress,
    operatorPrivateKey: privateKey!,
    maxBatchSize: env.ANCHOR_MAX_BATCH_SIZE,
    expectedDeploymentBlockNumber: deployment.deploymentBlockNumber,
    expectedDeploymentBlockHash: deployment.deploymentBlockHash,
  });
  if (!ledger) throw new Error('Unable to create blockchain ledger');
  return ledger;
}

async function deployFreshLedger() {
  const artifact = JSON.parse(readFileSync(
    new URL('../../blockchain/artifacts/contracts/EVoteLedger.sol/EVoteLedger.json', import.meta.url),
    'utf8',
  )) as { abi: InterfaceAbi; bytecode: string };
  const signer = new Wallet(privateKey!, provider);
  const contract = await new ContractFactory(artifact.abi, artifact.bytecode, signer).deploy();
  const transaction = contract.deploymentTransaction();
  if (!transaction) throw new Error('New ledger deployment transaction is unavailable');
  const receipt = await transaction.wait();
  if (!receipt || receipt.status !== 1 || !receipt.blockHash) {
    throw new Error('New ledger deployment transaction did not complete successfully');
  }
  await contract.waitForDeployment();
  return {
    chainId: Number(network.chainId),
    contractAddress: await contract.getAddress(),
    deploymentTxHash: transaction.hash,
    deploymentBlockNumber: receipt.blockNumber,
    deploymentBlockHash: receipt.blockHash,
    status: 'ACTIVE' as const,
    deployedAt: new Date(),
  };
}

async function activeDeploymentIsValid(deployment: {
  chainId: number;
  contractAddress: string;
  deploymentBlockNumber: number;
  deploymentBlockHash: string;
}): Promise<boolean> {
  const block = await provider.getBlock(deployment.deploymentBlockNumber);
  if (block?.hash?.toLowerCase() !== deployment.deploymentBlockHash.toLowerCase()) return false;
  return (await provider.getCode(deployment.contractAddress)) !== '0x';
}

async function getActiveDeployment() {
  return prisma.chainDeployment.findFirst({ where: { status: 'ACTIVE' } });
}

async function activateDeployment(candidate: Awaited<ReturnType<typeof deployFreshLedger>>) {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('secure-evoting-active-chain-deployment'))`;
    await tx.chainDeployment.updateMany({
      where: { status: 'ACTIVE' },
      data: { status: 'INVALID', invalidatedAt: new Date() },
    });
    const deployment = await tx.chainDeployment.create({ data: candidate });
    await tx.$executeRaw`
      UPDATE "ChainAnchorBatch"
      SET "status" = 'SUPERSEDED', "updatedAt" = NOW()
      WHERE "deploymentId" IS DISTINCT FROM ${deployment.id}
        AND "status" <> 'SUPERSEDED'
    `;
    return deployment;
  });
}

async function persistBatch(
  deploymentId: string,
  jobId: string,
  electionId: string,
  startIndex: number,
  ballots: Array<{ ciphertextHash: string; nullifier: string }>,
  orderSeed: string,
  transactionHash: string,
) {
  const where = {
    deploymentId_electionId_startIndex: { deploymentId, electionId, startIndex },
  };
  const existing = await prisma.chainAnchorBatch.findUnique({ where });
  const ballotHashes = ballots.map((ballot) => ballot.ciphertextHash);
  const nullifiers = ballots.map((ballot) => ballot.nullifier);
  if (
    existing?.status === 'MINED' &&
    existing.transactionHash === transactionHash &&
    existing.ballotCount === ballots.length &&
    existing.orderSeed === orderSeed &&
    JSON.stringify(existing.ballotHashes) === JSON.stringify(ballotHashes) &&
    JSON.stringify(existing.nullifiers) === JSON.stringify(nullifiers)
  ) {
    return;
  }
  if (!existing) {
    await prisma.chainAnchorBatch.create({
      data: {
        deploymentId,
        jobId,
        electionId,
        startIndex,
        ballotCount: ballots.length,
        orderSeed,
        ballotHashes,
        nullifiers,
        transactionHash,
        status: 'MINED',
        attempts: 1,
        minedAt: new Date(),
      },
    });
    return;
  }
  await prisma.chainAnchorBatch.update({
    where: { id: existing.id },
    data: {
      jobId,
      ballotCount: ballots.length,
      orderSeed,
      ballotHashes,
      nullifiers,
      transactionHash,
      status: 'MINED',
      lastError: null,
      minedAt: existing.minedAt ?? new Date(),
    },
  });
}

async function resyncElection(
  election: { id: string; status: string },
  deploymentId: string,
  ledger: IBlockchainLedger,
  newDeployment: boolean,
): Promise<number> {
  let state = await ledger.getElectionState(election.id);
  if (!state.registered) await ledger.registerElection(election.id);
  await prisma.electionChain.upsert({
    where: { electionId_deploymentId: { electionId: election.id, deploymentId } },
    create: { electionId: election.id, deploymentId },
    update: {},
  });

  const rows = await prisma.ballot.findMany({
    where: { electionId: election.id },
    orderBy: [{ ciphertextHash: 'asc' }, { id: 'asc' }],
  });
  const ballots = rows.map((ballot) => ({
    ciphertextHash: ballot.ciphertextHash,
    nullifier: ballot.nullifier,
    ciphertext: Buffer.from(ballot.ciphertext),
  }));
  const ballotSetHash = sortedBallotSetHash(ballots.map((ballot) => ballot.ciphertextHash));
  const existingJob = await prisma.chainAnchorJob.findUnique({ where: { electionId: election.id } });
  const initialOrder = existingJob?.orderSeed
    ? createAnchorOrder(ballots, election.id, ballotSetHash, existingJob.orderSeed)
    : createRandomAnchorOrder(ballots);
  const orderSeed = existingJob?.orderSeed ?? serializeAnchorOrder(initialOrder);
  const staleClaim = Boolean(existingJob?.claimedAt || existingJob?.lockedAt || existingJob?.lockedBy);
  let job = existingJob;
  if (!job) {
    job = await prisma.chainAnchorJob.create({
      data: { electionId: election.id, status: 'PENDING', orderSeed },
    });
  } else if (newDeployment || staleClaim || !job.orderSeed) {
    job = await prisma.chainAnchorJob.update({
      where: { id: job.id },
      data: {
        status: 'PENDING',
        claimedAt: null,
        lockedAt: null,
        lockedBy: null,
        lastError: null,
        nextAttemptAt: new Date(),
        orderSeed,
      },
    });
  }
  const ordered = createAnchorOrder(ballots, election.id, ballotSetHash, orderSeed);
  let records = await ledger.getBallotRecords(election.id);
  if (records.length > ordered.length) {
    throw new Error(`Chain contains more ballots than the database for election ${election.id}`);
  }
  for (let index = 0; index < records.length; index++) {
    const record = records[index];
    const expected = ordered[index];
    if (
      !record ||
      !expected ||
      record.index !== index ||
      record.ciphertextHash.replace(/^0x/, '').toLowerCase() !== expected.ciphertextHash.replace(/^0x/, '').toLowerCase() ||
      record.nullifier.replace(/^0x/, '').toLowerCase() !== expected.nullifier.replace(/^0x/, '').toLowerCase()
    ) {
      throw new Error(
        `Existing chain records differ from the database order at ballot ${index}: ` +
        `chain=${record?.ciphertextHash ?? 'missing'} database=${expected?.ciphertextHash ?? 'missing'}`,
      );
    }
  }

  let cursor = 0;
  while (cursor < records.length) {
    const transactionHash = records[cursor]!.transactionHash;
    const start = cursor;
    while (cursor < records.length && records[cursor]!.transactionHash === transactionHash) cursor++;
    await persistBatch(
      deploymentId,
      job.id,
      election.id,
      start,
      ordered.slice(start, cursor),
      orderSeed,
      transactionHash,
    );
  }

  let resynced = 0;
  while (records.length < ordered.length) {
    const startIndex = records.length;
    const batch = ordered.slice(startIndex, startIndex + ledger.maxBatchSize);
    const transactionHash = await ledger.recordBallots(election.id, startIndex, batch);
    await persistBatch(deploymentId, job.id, election.id, startIndex, batch, orderSeed, transactionHash);
    records = await ledger.getBallotRecords(election.id);
    resynced += batch.length;
  }

  if (election.status === 'CLOSED') {
    state = await ledger.getElectionState(election.id);
    if (!state.closed) await ledger.closeElection(election.id, ordered.length);
    await ledger.anchorTally(election.id, ballotSetHash);
    if (job.status !== 'FINALIZED' || job.claimedAt || job.lockedAt || job.lockedBy) {
      job = await prisma.chainAnchorJob.update({
        where: { id: job.id },
        data: {
          status: 'FINALIZED',
          claimedAt: null,
          lockedAt: null,
          lockedBy: null,
        },
      });
    }
  } else if (job.status !== 'PENDING' || job.claimedAt || job.lockedAt || job.lockedBy) {
    await prisma.chainAnchorJob.update({
      where: { id: job.id },
      data: { status: 'PENDING', claimedAt: null, lockedAt: null, lockedBy: null },
    });
  }
  return resynced;
}

let deployment = await getActiveDeployment();
let newDeployment = false;
if (!deployment || !(await activeDeploymentIsValid(deployment))) {
  deployment = await activateDeployment(await deployFreshLedger());
  newDeployment = true;
}

const ledger = ledgerFor(deployment);
await ledger.getChainStatus();
const elections = await prisma.election.findMany({
  where: { status: { in: ['PUBLISHED', 'CLOSED'] } },
  select: { id: true, status: true },
});
let resyncedBallots = 0;
for (const election of elections) {
  resyncedBallots += await resyncElection(election, deployment.id, ledger, newDeployment);
}

process.stdout.write(
  `Chain resync complete: deployment=${deployment.contractAddress} deploymentId=${deployment.id} ` +
  `newDeployment=${newDeployment} elections=${elections.length} ballots=${resyncedBallots}\n`,
);
provider.destroy();
await prisma.$disconnect();
