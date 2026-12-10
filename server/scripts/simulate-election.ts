import crypto from 'node:crypto';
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

const voterCountArg = process.argv.find((arg) => arg.startsWith('--voters='));
const voterCount = voterCountArg ? Number(voterCountArg.split('=')[1]) : 50;
const chainEnabled = process.argv.includes('--chain');
if (!Number.isInteger(voterCount) || voterCount < 1 || voterCount > 500) {
  throw new Error('--voters must be an integer from 1 to 500');
}
if (process.env.NODE_ENV === 'production') {
  throw new Error('Election simulation refuses to run in production');
}

async function main() {
  const ledger = chainEnabled
    ? createBlockchainLedger(
        env.BLOCKCHAIN_ENABLED === 'true',
        (env.CHAIN_CONTRACT_ADDRESS ?? env.BLOCKCHAIN_CONTRACT_ADDRESS) &&
          (env.RELAYER_PRIVATE_KEY ?? env.BLOCKCHAIN_OPERATOR_PRIVATE_KEY)
          ? {
              rpcUrl: env.CHAIN_RPC_URL ?? env.BLOCKCHAIN_RPC_URL,
              chainId: env.CHAIN_ID ?? env.BLOCKCHAIN_CHAIN_ID,
              contractAddress: env.CHAIN_CONTRACT_ADDRESS ?? env.BLOCKCHAIN_CONTRACT_ADDRESS!,
              operatorPrivateKey: env.RELAYER_PRIVATE_KEY ?? env.BLOCKCHAIN_OPERATOR_PRIVATE_KEY!,
              maxBatchSize: env.ANCHOR_MAX_BATCH_SIZE,
            }
          : null,
      )
    : null;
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

  await prisma.election.update({
    where: { id: election.id },
    data: { status: 'CLOSED', closedAt: new Date() },
  });
  let tamperCheck = 'skipped';
  if (ledger) {
    const firstBallot = await prisma.ballot.findFirst({ where: { electionId: election.id } });
    if (firstBallot) {
      const originalCiphertext = Buffer.from(firstBallot.ciphertext);
      await prisma.ballot.update({
        where: { id: firstBallot.id },
        data: { ciphertext: Buffer.concat([Buffer.from([originalCiphertext[0]! ^ 1]), originalCiphertext.subarray(1)]) },
      });
      const tampered = await getElectionBlockchainView(election.id, ledger);
      if (tampered.status !== 'MISMATCH') throw new Error('Tamper check did not detect ciphertext mismatch');
      tamperCheck = 'MISMATCH detected';
      await prisma.ballot.update({ where: { id: firstBallot.id }, data: { ciphertext: originalCiphertext } });
    }
  }
  const tally = await getOrTallyElection(
    election.id,
    admin.id,
    systemClock,
    ledger ?? undefined,
    env.ANCHOR_MAX_BATCH_SIZE,
  );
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

  process.stdout.write(
    `Phase 5 simulation passed: voters=${voterCount} credentialsIssued=${credentialsIssued} ballotsRecorded=${ballotsRecorded} duplicateAttempts=${duplicateAttempts} tamperCheck=${tamperCheck} chain=${ledger ? 'enabled' : 'disabled'} tally=${JSON.stringify(tally.results)}\n`,
  );
  await prisma.$disconnect();
}

main().catch(async (error: unknown) => {
  await prisma.$disconnect();
  const message = error instanceof Error ? error.message : 'Unknown simulation error';
  process.stderr.write(`Phase 5 simulation failed: ${message}\n`);
  process.exitCode = 1;
});
