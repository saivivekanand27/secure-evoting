import crypto from 'node:crypto';
import { spawn, type ChildProcess } from 'node:child_process';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import { JsonRpcProvider } from 'ethers';
import { RSABSSA } from '@cloudflare/blindrsa-ts';
import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { prisma } from '../config/database.js';
import { createApp } from '../app.js';
import { createActiveDeploymentLedger, createBlockchainLedger } from '../blockchain/ledgerClient.js';
import { systemClock } from '../lib/clock.js';
import { importSigningPrivateKey, importSigningPublicKey } from '../lib/votingKeys.js';
import { transitionElection } from '../services/election.service.js';
import { castAnonymousBallot } from '../services/ballot.service.js';
import { processAnchorWorkerOnce } from '../services/anchorWorker.service.js';
import { getElectionBlockchainView } from '../services/blockchainAnchor.service.js';
import { getOrTallyElection } from '../services/votingTally.service.js';

const enabled = process.env.CHAIN_RESYNC_INTEGRATION_TEST === '1';
const localKey = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80';
const blockchainRoot = fileURLToPath(new URL('../../../blockchain/', import.meta.url));
const hardhatCli = fileURLToPath(new URL('../../../blockchain/node_modules/hardhat/dist/src/cli.js', import.meta.url));
const tsxCli = fileURLToPath(new URL('../../node_modules/tsx/dist/cli.mjs', import.meta.url));

async function reservePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const listener = net.createServer();
    listener.once('error', reject);
    listener.listen(0, '127.0.0.1', () => {
      const address = listener.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      listener.close(() => resolve(port));
    });
  });
}

async function startNode(port: number): Promise<{ child: ChildProcess; provider: JsonRpcProvider }> {
  const child = spawn(process.execPath, [
    hardhatCli,
    'node',
    '--hostname',
    '127.0.0.1',
    '--port',
    String(port),
  ], { cwd: blockchainRoot, stdio: ['ignore', 'ignore', 'pipe'] });
  let stderr = '';
  child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
  const provider = new JsonRpcProvider(`http://127.0.0.1:${port}`);
  const deadline = Date.now() + 15_000;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`Hardhat exited during startup (${child.exitCode}): ${stderr}`);
    }
    try {
      await provider.getNetwork();
      return { child, provider };
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  child.kill();
  provider.destroy();
  throw new Error('Hardhat node did not become ready');
}

async function stopNode(child: ChildProcess, provider: JsonRpcProvider): Promise<void> {
  provider.destroy();
  if (child.exitCode !== null || child.signalCode !== null) return;
  child.kill();
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, 5_000);
    child.once('exit', () => {
      clearTimeout(timer);
      resolve();
    });
  });
}

async function makeCredential(electionId: string) {
  const keys = await prisma.electionKeys.findUniqueOrThrow({ where: { electionId } });
  const privateKey = await importSigningPrivateKey(
    electionId,
    'ACTIVE',
    keys.signingPrivateKeyEnc,
    keys.signingPrivateIv,
    keys.signingPrivateTag,
  );
  const publicKey = await importSigningPublicKey(keys.signingPublicKey);
  const suite = RSABSSA.SHA384.PSS.Deterministic();
  const token = crypto.randomBytes(32);
  const prepared = suite.prepare(token);
  const { blindedMsg, inv } = await suite.blind(publicKey, prepared);
  const blindSignature = await suite.blindSign(privateKey, blindedMsg);
  const signature = await suite.finalize(publicKey, prepared, blindSignature, inv);
  return { token, signature };
}

async function runServerScript(scriptPath: string, port: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [tsxCli, scriptPath], {
      cwd: fileURLToPath(new URL('../../', import.meta.url)),
      env: {
        ...process.env,
        NODE_ENV: 'test',
        BLOCKCHAIN_ENABLED: 'true',
        CHAIN_RPC_URL: `http://127.0.0.1:${port}`,
        CHAIN_ID: '31337',
        RELAYER_PRIVATE_KEY: localKey,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    child.stdout?.on('data', (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr?.on('data', (chunk: Buffer) => { stderr += chunk.toString(); });
    child.once('error', reject);
    child.once('exit', (code) => {
      if (code === 0) resolve(stdout);
      else reject(new Error(`${scriptPath} exited ${code}: ${stderr}`));
    });
  });
}

describe('real Hardhat chain reset and database resync', () => {
  const test = enabled ? it : it.skip;
  test('recovers published election state after a fresh chain restart and is idempotent', async () => {
    const port = await reservePort();
    const rpcUrl = `http://127.0.0.1:${port}`;
    let node = await startNode(port);
    let activeLedger: ReturnType<typeof createActiveDeploymentLedger>;

    try {
      expect(await runServerScript('scripts/chain-deploy.ts', port)).toContain('Deployment recorded:');
      const firstDeployment = await prisma.chainDeployment.findFirstOrThrow({ where: { status: 'ACTIVE' } });
      const chainLedger = createBlockchainLedger(true, {
        rpcUrl,
        chainId: 31337,
        contractAddress: firstDeployment.contractAddress,
        operatorPrivateKey: localKey,
        maxBatchSize: 10,
        expectedDeploymentBlockNumber: firstDeployment.deploymentBlockNumber,
        expectedDeploymentBlockHash: firstDeployment.deploymentBlockHash,
      });
      if (!chainLedger) throw new Error('Ledger configuration failed');

      const admin = await prisma.adminUser.create({
        data: { fullName: 'Resync Admin', email: 'resync-admin@example.test', passwordHash: 'test-hash' },
      });
      const voter = await prisma.voter.create({
        data: { fullName: 'Resync Voter', voterId: 'RESYNC-001', email: 'resync-voter@example.test', passwordHash: 'test-hash' },
      });
      const now = new Date();
      const election = await prisma.election.create({
        data: {
          title: 'Chain resync integration election',
          status: 'DRAFT',
          startTime: new Date(now.getTime() + 15 * 60_000),
          endTime: new Date(now.getTime() + 45 * 60_000),
          createdById: admin.id,
        },
      });
      const candidates = await Promise.all([
        prisma.candidate.create({
          data: { electionId: election.id, name: 'Candidate A', nameKey: 'candidate a', displayOrder: 1 },
        }),
        prisma.candidate.create({
          data: { electionId: election.id, name: 'Candidate B', nameKey: 'candidate b', displayOrder: 2 },
        }),
      ]);
      await prisma.electionVoter.create({
        data: { electionId: election.id, voterId: voter.id, addedById: admin.id },
      });
      await transitionElection(election.id, admin.id, 'publish', systemClock, chainLedger);
      await transitionElection(election.id, admin.id, 'open-now', systemClock, chainLedger);

      for (let index = 0; index < 2; index++) {
        const credential = await makeCredential(election.id);
        await castAnonymousBallot({
          electionId: election.id,
          token: Buffer.from(credential.token),
          signature: Buffer.from(credential.signature),
          candidateId: candidates[index]!.id,
          clock: systemClock,
        });
      }
      await transitionElection(election.id, admin.id, 'close', systemClock, chainLedger);
      expect(await prisma.ballot.count({ where: { electionId: election.id } })).toBe(2);
      const workerResult = await processAnchorWorkerOnce(chainLedger, 10, systemClock, 'resync-integration-worker');
      await processAnchorWorkerOnce(chainLedger, 10, systemClock, 'resync-integration-worker');
      const jobState = await prisma.chainAnchorJob.findUniqueOrThrow({ where: { electionId: election.id } });
      expect(workerResult.processed, jobState.lastError ?? '').toBe(2);
      await getOrTallyElection(election.id, admin.id, systemClock, chainLedger, 10);
      const preResetVerification = await getElectionBlockchainView(election.id, chainLedger);
      expect(preResetVerification.status, JSON.stringify(preResetVerification.checks)).toBe('VERIFIED');

      const publishedElection = await prisma.election.create({
        data: {
          title: 'Published election resync integration',
          status: 'DRAFT',
          startTime: new Date(Date.now() + 15 * 60_000),
          endTime: new Date(Date.now() + 45 * 60_000),
          createdById: admin.id,
        },
      });
      const publishedVoter = await prisma.voter.create({
        data: {
          fullName: 'Published Resync Voter',
          voterId: 'RESYNC-PUBLISHED-001',
          email: 'resync-published-voter@example.test',
          passwordHash: 'test-hash',
        },
      });
      await Promise.all([
        prisma.candidate.create({
          data: { electionId: publishedElection.id, name: 'Published A', nameKey: 'published a', displayOrder: 1 },
        }),
        prisma.candidate.create({
          data: { electionId: publishedElection.id, name: 'Published B', nameKey: 'published b', displayOrder: 2 },
        }),
        prisma.electionVoter.create({
          data: { electionId: publishedElection.id, voterId: publishedVoter.id, addedById: admin.id },
        }),
      ]);
      await transitionElection(publishedElection.id, admin.id, 'publish', systemClock, chainLedger);

      activeLedger = createActiveDeploymentLedger(
        true,
        {
          rpcUrl,
          chainId: 31337,
          bootstrapContractAddress: firstDeployment.contractAddress,
          operatorPrivateKey: localKey,
          maxBatchSize: 10,
        },
        async () => prisma.chainDeployment.findFirst({
          where: { status: 'ACTIVE' },
          select: {
            id: true,
            chainId: true,
            contractAddress: true,
            deploymentBlockNumber: true,
            deploymentBlockHash: true,
          },
        }),
        async (bootstrap) => {
          const created = await prisma.chainDeployment.create({
            data: {
              ...bootstrap,
              deploymentTxHash: `0x${'0'.repeat(64)}`,
              status: 'ACTIVE',
            },
          });
          return created;
        },
      );
      if (!activeLedger) throw new Error('Dynamic active ledger was not created');

      const oldBatches = await prisma.chainAnchorBatch.findMany({ where: { electionId: election.id } });
      expect(oldBatches.length).toBeGreaterThan(0);
      await stopNode(node.child, node.provider);
      node = await startNode(port);
      await expect(activeLedger.getChainStatus()).rejects.toThrow();
      const app = createApp({
        blockchainLedger: activeLedger,
        faceClient: { analyze: async () => { throw new Error('not used'); }, health: async () => true },
        mailer: {
          sendOtp: async () => {},
          sendSecurityAlert: async () => {},
          health: async () => true,
        },
      });
      const degradedHealth = await request(app).get('/api/health');
      expect(degradedHealth.body.data.blockchain.status).toBe('degraded');

      const firstResyncOutput = await runServerScript('scripts/chain-resync.ts', port);
      expect(firstResyncOutput).toContain('newDeployment=true');
      expect((await getElectionBlockchainView(election.id, activeLedger)).status).toBe('VERIFIED');
      const deploymentsAfterFirstResync = await prisma.chainDeployment.findMany({
        orderBy: { createdAt: 'asc' },
      });
      expect(deploymentsAfterFirstResync).toHaveLength(2);
      expect(deploymentsAfterFirstResync.map((row) => row.status)).toEqual(['INVALID', 'ACTIVE']);
      const newDeployment = deploymentsAfterFirstResync[1]!;
      expect(newDeployment.contractAddress).toBe((await activeLedger.getChainStatus()).contractAddress);
      expect(await prisma.electionChain.findUnique({
        where: { electionId_deploymentId: { electionId: election.id, deploymentId: newDeployment.id } },
      })).not.toBeNull();
      expect(await prisma.electionChain.findUnique({
        where: {
          electionId_deploymentId: {
            electionId: publishedElection.id,
            deploymentId: newDeployment.id,
          },
        },
      })).not.toBeNull();
      expect((await activeLedger.getElectionState(publishedElection.id)).registered).toBe(true);
      const currentBatches = await prisma.chainAnchorBatch.findMany({
        where: { electionId: election.id, deploymentId: newDeployment.id },
        select: { id: true, updatedAt: true, minedAt: true },
      });
      expect(currentBatches.length).toBeGreaterThan(0);
      expect(await prisma.chainAnchorBatch.count({
        where: { electionId: election.id, status: 'SUPERSEDED' },
      })).toBeGreaterThan(0);
      const electionChainBeforeRetry = await prisma.electionChain.findUniqueOrThrow({
        where: { electionId_deploymentId: { electionId: election.id, deploymentId: newDeployment.id } },
      });
      const jobBeforeRetry = await prisma.chainAnchorJob.findUniqueOrThrow({ where: { electionId: election.id } });

      const secondResyncOutput = await runServerScript('scripts/chain-resync.ts', port);
      expect(secondResyncOutput).toContain('newDeployment=false');
      expect(await prisma.chainDeployment.count()).toBe(2);
      expect((await getElectionBlockchainView(election.id, activeLedger)).status).toBe('VERIFIED');
      expect(await prisma.chainAnchorBatch.findMany({
        where: { electionId: election.id, deploymentId: newDeployment.id },
        select: { id: true, updatedAt: true, minedAt: true },
      })).toEqual(currentBatches);
      expect((await prisma.electionChain.findUniqueOrThrow({
        where: { electionId_deploymentId: { electionId: election.id, deploymentId: newDeployment.id } },
      })).registeredAt).toEqual(electionChainBeforeRetry.registeredAt);
      expect((await prisma.chainAnchorJob.findUniqueOrThrow({
        where: { electionId: election.id },
      })).updatedAt).toEqual(jobBeforeRetry.updatedAt);
    } finally {
      await stopNode(node.child, node.provider);
    }
  }, 180_000);
});
