import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ContractFactory, JsonRpcProvider } from 'ethers';
import { RSABSSA } from '@cloudflare/blindrsa-ts';
import { prisma } from '../src/config/database.js';
import { systemClock } from '../src/lib/clock.js';
import { generateElectionKeyMaterial, importSigningPrivateKey, importSigningPublicKey } from '../src/lib/votingKeys.js';
import { authorizeVotingCredential } from '../src/services/votingAuthorization.service.js';
import { castAnonymousBallot } from '../src/services/ballot.service.js';
import { getOrTallyElection } from '../src/services/votingTally.service.js';
import { env } from '../src/config/env.js';
import { createBlockchainLedger } from '../src/blockchain/ledgerClient.js';
import { getElectionBlockchainView } from '../src/services/blockchainAnchor.service.js';
import { processAnchorWorkerOnce } from '../src/services/anchorWorker.service.js';
import { verifyPublicReceipt } from '../src/services/receipt.service.js';
import { getPublishedVoterResults, publishElectionResults } from '../src/services/results.service.js';
import type { IBlockchainLedger } from '../src/blockchain/ledgerClient.js';

let chainNode: ReturnType<typeof spawn> | undefined;
let chainProvider: JsonRpcProvider | undefined;

async function reservePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      const port = typeof address === 'object' && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

async function stopChainNode(): Promise<void> {
  chainProvider?.destroy();
  chainProvider = undefined;
  if (!chainNode || chainNode.exitCode !== null || chainNode.signalCode !== null) return;
  chainNode.kill();
  await new Promise<void>((resolve) => {
    const timeout = setTimeout(resolve, 5_000);
    chainNode?.once('exit', () => {
      clearTimeout(timeout);
      resolve();
    });
  });
  chainNode = undefined;
}

const voterCountArg = process.argv.find((arg) => arg.startsWith('--voters='));
const voterCountIndex = process.argv.indexOf('--voters');
const voterCount = voterCountArg
  ? Number(voterCountArg.slice('--voters='.length))
  : voterCountIndex >= 0
    ? Number(process.argv[voterCountIndex + 1])
    : 50;
const chainEnabled = process.argv.includes('--chain');
if (!Number.isInteger(voterCount) || voterCount < 1 || voterCount > 500) {
  throw new Error('--voters must be an integer from 1 to 500');
}
if (process.env.NODE_ENV === 'production') {
  throw new Error('Election simulation refuses to run in production');
}

async function main() {
  let ledger: IBlockchainLedger | null = null;
  if (chainEnabled) {
    const port = await reservePort();
    chainNode = spawn(
      process.execPath,
      [
        fileURLToPath(new URL('../../blockchain/node_modules/hardhat/dist/src/cli.js', import.meta.url)),
        'node',
        '--hostname',
        '127.0.0.1',
        '--port',
        String(port),
      ],
      {
        stdio: 'ignore',
        windowsHide: true,
        cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../blockchain'),
      },
    );
    const rpcUrl = `http://127.0.0.1:${port}`;
    let ready = false;
    for (let attempt = 0; attempt < 100; attempt++) {
      if (chainNode.exitCode !== null || chainNode.signalCode !== null) {
        throw new Error('Temporary Hardhat node exited before readiness');
      }
      try {
        chainProvider = new JsonRpcProvider(rpcUrl);
        await chainProvider.getNetwork();
        ready = true;
        break;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 100));
      }
    }
    if (!ready || !chainProvider) throw new Error('Temporary Hardhat node did not become ready');

    const artifactPath = fileURLToPath(new URL('../../blockchain/artifacts/contracts/EVoteLedger.sol/EVoteLedger.json', import.meta.url));
    const artifact = JSON.parse(readFileSync(artifactPath, 'utf8')) as { abi: unknown[]; bytecode: string };
    const signer = await chainProvider.getSigner(0);
    const factory = new ContractFactory(artifact.abi, artifact.bytecode, signer);
    const contract = await factory.deploy();
    await contract.waitForDeployment();
    const operatorPrivateKey = env.RELAYER_PRIVATE_KEY ?? env.BLOCKCHAIN_OPERATOR_PRIVATE_KEY;
    if (!operatorPrivateKey) throw new Error('A relayer private key is required for the chain simulation');
    ledger = createBlockchainLedger(true, {
      rpcUrl,
      chainId: 31337,
      contractAddress: await contract.getAddress(),
      operatorPrivateKey,
      maxBatchSize: env.ANCHOR_MAX_BATCH_SIZE,
    });
  }
  const admin = await prisma.adminUser.create({
    data: {
      fullName: 'Simulation Admin',
      email: `simulation-admin-${crypto.randomUUID()}@example.test`,
      passwordHash: 'not-used-in-simulation',
    },
  });
  const now = new Date();
  const election = await prisma.election.create({
    data: {
      title: `Phase 5 Simulation ${now.toISOString()}`,
      status: 'PUBLISHED',
      startTime: new Date(now.getTime() - 60_000),
      endTime: new Date(now.getTime() + 60 * 60_000),
      createdById: admin.id,
    },
  });
  const candidates = await Promise.all([
    prisma.candidate.create({ data: { electionId: election.id, name: 'Simulation Alpha', nameKey: 'simulation alpha', displayOrder: 1 } }),
    prisma.candidate.create({ data: { electionId: election.id, name: 'Simulation Beta', nameKey: 'simulation beta', displayOrder: 2 } }),
  ]);
  const material = await generateElectionKeyMaterial(election.id);
  if (ledger) await ledger.registerElection(election.id);
  await prisma.electionKeys.create({
    data: {
      electionId: election.id,
      signingPublicKey: material.signingPublicKey,
      signingPrivateKeyEnc: material.signingPrivateKeyEnc,
      signingPrivateIv: material.signingPrivateIv,
      signingPrivateTag: material.signingPrivateTag,
      encryptionPublicKey: material.encryptionPublicKey,
      encryptionPrivateKeyEnc: material.encryptionPrivateKeyEnc,
      encryptionPrivateIv: material.encryptionPrivateIv,
      encryptionPrivateTag: material.encryptionPrivateTag,
      keyVersion: material.keyVersion,
      signingKeyFingerprint: material.signingKeyFingerprint,
      encryptionKeyFingerprint: material.encryptionKeyFingerprint,
    },
  });

  const expected = new Map(candidates.map((candidate) => [candidate.id, 0]));
  const ballotReferences: string[] = [];
  let firstVoterId = '';
  let credentialsIssued = 0;
  let ballotsRecorded = 0;
  let duplicateAttempts = 0;
  const publicKey = await importSigningPublicKey(material.signingPublicKey);
  const privateKey = await importSigningPrivateKey(
    election.id,
    'ACTIVE',
    material.signingPrivateKeyEnc,
    material.signingPrivateIv,
    material.signingPrivateTag,
  );

  for (let index = 0; index < voterCount; index += 1) {
    const voter = await prisma.voter.create({
      data: {
        fullName: `Simulation Voter ${index + 1}`,
        voterId: `SIM-${crypto.randomUUID()}`,
        email: `simulation-${crypto.randomUUID()}@example.test`,
        passwordHash: 'not-used-in-simulation',
      },
    });
    if (!firstVoterId) firstVoterId = voter.id;
    await prisma.electionVoter.create({
      data: { electionId: election.id, voterId: voter.id, addedById: admin.id },
    });
    const face = await prisma.faceAttempt.create({
      data: { voterId: voter.id, kind: 'VERIFICATION', outcome: 'PASSED', expiresAt: new Date(now.getTime() + 10 * 60_000) },
    });
    const otp = await prisma.otpChallenge.create({
      data: {
        voterId: voter.id,
        faceAttemptId: face.id,
        codeHash: 'simulation',
        status: 'VERIFIED',
        expiresAt: new Date(now.getTime() + 5 * 60_000),
        attempts: 1,
        maxAttempts: 3,
        resendCount: 0,
        lastSentAt: now,
        verifiedAt: now,
        riskLevelAtIssue: 'LOW',
      },
    });
    await prisma.authGrant.create({
      data: {
        voterId: voter.id,
        otpChallengeId: otp.id,
        faceAttemptId: face.id,
        riskScore: 0,
        riskLevel: 'LOW',
        issuedAt: now,
        expiresAt: new Date(now.getTime() + 15 * 60_000),
      },
    });

    const suite = RSABSSA.SHA384.PSS.Deterministic();
    const token = crypto.randomBytes(32);
    const prepared = suite.prepare(token);
    const { blindedMsg, inv } = await suite.blind(publicKey, prepared);
    const authorization = await authorizeVotingCredential({
      voterId: voter.id,
      electionId: election.id,
      blindedMessage: Buffer.from(blindedMsg).toString('base64'),
      ipHash: null,
      clock: systemClock,
    });
    credentialsIssued += 1;
    const blindSignature = Buffer.from(authorization.blindSignature, 'base64');
    const signature = await suite.finalize(publicKey, prepared, blindSignature, inv);

    if (index % 5 === 0) continue;
    const candidate = candidates[index % candidates.length]!;
    const cast = await castAnonymousBallot({
      electionId: election.id,
      token,
      signature,
      candidateId: candidate.id,
      clock: systemClock,
    });
    ballotReferences.push(cast.ballotReference);
    ballotsRecorded += 1;
    expected.set(candidate.id, (expected.get(candidate.id) ?? 0) + 1);

    try {
      await castAnonymousBallot({
        electionId: election.id,
        token,
        signature,
        candidateId: candidate.id,
        clock: systemClock,
      });
    } catch (error) {
      if (error instanceof Error && 'code' in error && (error as { code?: string }).code === 'ALREADY_CAST') {
        duplicateAttempts += 1;
      }
    }
  }

  if (ledger) {
    const anchoring = await processAnchorWorkerOnce(
      ledger,
      env.ANCHOR_MAX_BATCH_SIZE,
      systemClock,
      'phase7-simulation-worker',
    );
    if (anchoring.processed !== ballotsRecorded) {
      throw new Error(`Anchor worker processed ${anchoring.processed} ballots; expected ${ballotsRecorded}`);
    }
  }

  await prisma.election.update({
    where: { id: election.id },
    data: { status: 'CLOSED', closedAt: new Date() },
  });
  const tally = await getOrTallyElection(
    election.id,
    admin.id,
    systemClock,
    ledger ?? undefined,
    env.ANCHOR_MAX_BATCH_SIZE,
  );
  let tamperCheck = 'skipped';
  if (ledger) {
    const firstBallot = await prisma.ballot.findFirst({ where: { electionId: election.id } });
    if (firstBallot) {
      const originalCiphertext = Buffer.from(firstBallot.ciphertext);
      try {
        await prisma.ballot.update({
          where: { id: firstBallot.id },
          data: { ciphertext: Buffer.concat([Buffer.from([originalCiphertext[0]! ^ 1]), originalCiphertext.subarray(1)]) },
        });
        const tampered = await getElectionBlockchainView(election.id, ledger);
        if (tampered.status !== 'MISMATCH') throw new Error('Tamper check did not detect ciphertext mismatch');
        tamperCheck = 'MISMATCH detected';
      } finally {
        await prisma.ballot.update({ where: { id: firstBallot.id }, data: { ciphertext: originalCiphertext } });
      }
      const restored = await getElectionBlockchainView(election.id, ledger);
      if (restored.status !== 'VERIFIED') throw new Error('Blockchain integrity did not recover after restoring the database ballot');
      tamperCheck += '; restore VERIFIED';
    }
  }
  for (const [candidateId, count] of expected) {
    if ((tally.results as Record<string, number>)[candidateId] !== count) {
      throw new Error('Simulation tally mismatch');
    }
  }
  if (credentialsIssued < ballotsRecorded) throw new Error('Credentials issued must cover ballots recorded');
  if (duplicateAttempts !== ballotsRecorded) throw new Error('Duplicate replay count mismatch');
  const ballotCount = await prisma.ballot.count({ where: { electionId: election.id } });
  if (ballotCount !== ballotsRecorded) throw new Error('Ballot count mismatch');
  const participationCount = await prisma.electionParticipation.count({ where: { electionId: election.id } });
  if (participationCount !== credentialsIssued) throw new Error('Participation count mismatch');

  let verifiedReceipts = 0;
  let publishedResults = false;
  if (ledger) {
    for (const reference of ballotReferences) {
      const verification = await verifyPublicReceipt(reference, ledger);
      if (verification.status !== 'FINALIZED' || verification.checks.ciphertextMatches !== true ||
        verification.checks.ballotHashMatches !== true) {
        throw new Error(`Receipt verification failed for ballot reference ${reference}`);
      }
      verifiedReceipts += 1;
    }
    if (verifiedReceipts !== ballotsRecorded) {
      throw new Error(`Verified ${verifiedReceipts} receipts; expected ${ballotsRecorded}`);
    }
    await publishElectionResults(election.id, admin.id, ledger, systemClock);
    const publicResults = await getPublishedVoterResults(election.id, firstVoterId);
    for (const [candidateId, count] of expected) {
      const publishedCount = publicResults.candidates.find((candidate) => candidate.candidateId === candidateId)?.count;
      if (publishedCount !== count) throw new Error('Published candidate result differs from the simulated count');
    }
    if (publicResults.totalValidBallots !== ballotsRecorded ||
      publicResults.turnout.ballots !== ballotsRecorded ||
      publicResults.turnout.eligible !== voterCount) {
      throw new Error('Published results totals do not match simulation expectations');
    }
    publishedResults = true;
  }

  process.stdout.write(
    `Phase 7 simulation passed: voters=${voterCount} credentialsIssued=${credentialsIssued} ballotsRecorded=${ballotsRecorded} duplicateAttempts=${duplicateAttempts} tamperCheck=${tamperCheck} verifiedReceipts=${verifiedReceipts} resultsPublished=${publishedResults} chain=${ledger ? 'enabled' : 'disabled'} tally=${JSON.stringify(tally.results)}\n`,
  );
  await stopChainNode();
  await prisma.$disconnect();
}

main().catch(async (error: unknown) => {
  await stopChainNode();
  await prisma.$disconnect();
  const message = error instanceof Error ? error.message : 'Unknown simulation error';
  process.stderr.write(`Phase 7 simulation failed: ${message}\n`);
  process.exitCode = 1;
});
