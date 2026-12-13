
import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { RSABSSA } from '@cloudflare/blindrsa-ts';
import { prisma } from '../config/database.js';
import { systemClock } from '../lib/clock.js';
import {
  generateElectionKeyMaterial,
  importSigningPrivateKey,
  importSigningPublicKey,
} from '../lib/votingKeys.js';
import { transitionElection } from '../services/election.service.js';
import { castAnonymousBallot } from '../services/ballot.service.js';
import { getOrTallyElection } from '../services/votingTally.service.js';

async function fixture(suffix = '') {
  const admin = await prisma.adminUser.create({
    data: {
      fullName: 'Voting Admin',
      email: `voting-admin${suffix}@example.test`,
      passwordHash: 'test-hash',
    },
  });

  const voter = await prisma.voter.create({
    data: {
      fullName: 'Voting Voter',
      voterId: `VOTE-001${suffix}`,
      email: `voting-voter${suffix}@example.test`,
      passwordHash: 'test-hash',
    },
  });

  const now = new Date();

  const election = await prisma.election.create({
    data: {
      title: `Phase 5 Election${suffix}`,
      status: 'PUBLISHED',
      startTime: new Date(now.getTime() - 60_000),
      endTime: new Date(now.getTime() + 60 * 60_000),
      createdById: admin.id,
    },
  });

  const candidates = await Promise.all([
    prisma.candidate.create({
      data: {
        electionId: election.id,
        name: 'Candidate A',
        nameKey: 'candidate a',
        displayOrder: 1,
      },
    }),
    prisma.candidate.create({
      data: {
        electionId: election.id,
        name: 'Candidate B',
        nameKey: 'candidate b',
        displayOrder: 2,
      },
    }),
  ]);

  await prisma.electionVoter.create({
    data: {
      electionId: election.id,
      voterId: voter.id,
      addedById: admin.id,
    },
  });

  const material = await generateElectionKeyMaterial(election.id);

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

  return { admin, voter, election, candidates };
}

async function blindCredential(electionId: string) {
  const keys = await prisma.electionKeys.findUniqueOrThrow({
    where: { electionId },
  });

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

  expect(await suite.verify(publicKey, signature, prepared)).toBe(true);

  return { token, signature };
}

describe('Phase 5 voting core', () => {
  it('allows only one of two parallel casts using the same credential', async () => {
    const { election, candidates } = await fixture();
    const credential = await blindCredential(election.id);

    const attempts = await Promise.allSettled([
      castAnonymousBallot({
        electionId: election.id,
        token: Buffer.from(credential.token),
        signature: Buffer.from(credential.signature),
        candidateId: candidates[0]!.id,
        clock: systemClock,
      }),
      castAnonymousBallot({
        electionId: election.id,
        token: Buffer.from(credential.token),
        signature: Buffer.from(credential.signature),
        candidateId: candidates[0]!.id,
        clock: systemClock,
      }),
    ]);

    expect(attempts.filter((attempt) => attempt.status === 'fulfilled')).toHaveLength(1);
    expect(attempts.filter((attempt) => attempt.status === 'rejected')).toHaveLength(1);

    expect(await prisma.ballot.count({
      where: { electionId: election.id },
    })).toBe(1);
  });

  it('casts once, rejects replay, and tallies aggregate ciphertext ballots', async () => {
    const { admin, election, candidates } = await fixture();
    const credential = await blindCredential(election.id);

    const keys = await prisma.electionKeys.findUniqueOrThrow({
      where: { electionId: election.id },
    });

    const suite = RSABSSA.SHA384.PSS.Deterministic();

    const signatureCopy = new Uint8Array(credential.signature.length);
    signatureCopy.set(credential.signature);

    const tokenCopy = new Uint8Array(credential.token.length);
    tokenCopy.set(credential.token);

    const spki = crypto.createPublicKey({
      key: Buffer.from(keys.signingPublicKey, 'base64'),
      format: 'der',
      type: 'spki',
    });

    expect(crypto.verify(
      'sha384',
      suite.prepare(tokenCopy),
      {
        key: spki,
        padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
        saltLength: crypto.constants.RSA_PSS_SALTLEN_MAX_SIGN,
      },
      signatureCopy,
    )).toBe(true);

    const first = await castAnonymousBallot({
      electionId: election.id,
      token: Buffer.from(credential.token),
      signature: Buffer.from(credential.signature),
      candidateId: candidates[0]!.id,
      clock: systemClock,
    });

    expect(first.ballotReference).toMatch(/^[a-f0-9]{64}$/);
    expect(await prisma.securityEvent.count()).toBe(0);

    await expect(castAnonymousBallot({
      electionId: election.id,
      token: Buffer.from(credential.token),
      signature: Buffer.from(credential.signature),
      candidateId: candidates[1]!.id,
      clock: systemClock,
    })).rejects.toMatchObject({ code: 'ALREADY_CAST' });

    await prisma.election.update({
      where: { id: election.id },
      data: { status: 'CLOSED', closedAt: new Date() },
    });

    const tally = await getOrTallyElection(election.id, admin.id, systemClock);

    expect(tally.results).toEqual({
      [candidates[0]!.id]: 1,
      [candidates[1]!.id]: 0,
    });
    expect(tally.invalidCount).toBe(0);
    expect(tally.totalBallots).toBe(1);
  });

  it('serializes a ballot cast against election close', async () => {
    const { admin, election, candidates } = await fixture();
    const credential = await blindCredential(election.id);

    const [castResult, closeResult] = await Promise.allSettled([
      castAnonymousBallot({
        electionId: election.id,
        token: Buffer.from(credential.token),
        signature: Buffer.from(credential.signature),
        candidateId: candidates[0]!.id,
        clock: systemClock,
      }),
      transitionElection(election.id, admin.id, 'close', systemClock),
    ]);

    expect(closeResult.status).toBe('fulfilled');

    expect(await prisma.election.findUniqueOrThrow({
      where: { id: election.id },
    })).toMatchObject({
      status: 'CLOSED',
    });

    expect(await prisma.ballot.count({
      where: { electionId: election.id },
    })).toBe(castResult.status === 'fulfilled' ? 1 : 0);
  });

  it('stores encrypted ciphertext and no plaintext choice', async () => {
    const { election, candidates } = await fixture();
    const credential = await blindCredential(election.id);

    await castAnonymousBallot({
      electionId: election.id,
      token: Buffer.from(credential.token),
      signature: Buffer.from(credential.signature),
      candidateId: candidates[0]!.id,
      clock: systemClock,
    });

    const ballot = await prisma.ballot.findFirstOrThrow({
      where: { electionId: election.id },
    });

    expect(ballot.ciphertext.length).toBeGreaterThanOrEqual(256);
    expect(ballot.ciphertextHash).toMatch(/^[a-f0-9]{64}$/);
    expect(ballot.ciphertext.toString('utf8')).not.toContain(candidates[0]!.id);
  });

  it('rejects an invalid signature and records a security event', async () => {
    const { election, candidates } = await fixture();
    const credential = await blindCredential(election.id);

    const invalidSignature = Buffer.from(credential.signature);
    invalidSignature[0] = invalidSignature[0]! ^ 0xff;

    await expect(castAnonymousBallot({
      electionId: election.id,
      token: Buffer.from(credential.token),
      signature: invalidSignature,
      candidateId: candidates[0]!.id,
      clock: systemClock,
    })).rejects.toMatchObject({
      code: 'INVALID_TOKEN',
    });

    expect(await prisma.ballot.count({
      where: { electionId: election.id },
    })).toBe(0);

    expect(await prisma.securityEvent.count({
      where: { type: 'INVALID_TOKEN_ATTEMPT' },
    })).toBe(1);
  });

  it('rejects a candidate belonging to another election', async () => {
    const { election } = await fixture();
    const otherElection = await fixture('-other');

    const credential = await blindCredential(election.id);

    await expect(castAnonymousBallot({
      electionId: election.id,
      token: Buffer.from(credential.token),
      signature: Buffer.from(credential.signature),
      candidateId: otherElection.candidates[0]!.id,
      clock: systemClock,
    })).rejects.toThrow('Candidate is not in this election');

    expect(await prisma.ballot.count({
      where: { electionId: election.id },
    })).toBe(0);

    expect(await prisma.ballot.count({
      where: { electionId: otherElection.election.id },
    })).toBe(0);
  });
});
