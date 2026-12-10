import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { RSABSSA } from '@cloudflare/blindrsa-ts';
import { prisma } from '../config/database.js';
import type { IClock } from '../lib/clock.js';
import { resolveElectionStatus } from '../lib/electionStatus.js';
import { importEncryptionPublicKey } from '../lib/votingKeys.js';
import { AppError, ConflictError, NotFoundError, ValidationError } from '../utils/errors.js';

export type CastBallotInput = {
  electionId: string;
  token: Buffer;
  signature: Buffer;
  candidateId: string;
  clock: IClock;
};

export function hashCiphertext(ciphertext: Buffer): string {
  return crypto.createHash('sha256').update(ciphertext).digest('hex');
}

export function tokenNullifier(electionId: string, token: Buffer): string {
  return crypto
    .createHash('sha256')
    .update(`evote:nullifier:v1:${electionId}:`)
    .update(token)
    .digest('hex');
}

async function recordAnonymousEvent(
  electionId: string,
  type: 'DUPLICATE_BALLOT_ATTEMPT' | 'INVALID_TOKEN_ATTEMPT',
  tx: Prisma.TransactionClient = prisma,
) {
  await tx.securityEvent.create({
    data: {
      voterId: null,
      ipHash: null,
      type,
      severity: type === 'DUPLICATE_BALLOT_ATTEMPT' ? 'WARNING' : 'CRITICAL',
      metadata: { electionId },
    },
  });
}

export async function castAnonymousBallot(input: CastBallotInput) {
  if (input.token.length < 32 || input.token.length > 64) {
    await recordAnonymousEvent(input.electionId, 'INVALID_TOKEN_ATTEMPT');
    throw new AppError('Invalid voting credential', 401, 'INVALID_TOKEN');
  }

  const election = await prisma.election.findUnique({
    where: { id: input.electionId },
    include: { keys: true },
  });
  if (!election) {
    await recordAnonymousEvent(input.electionId, 'INVALID_TOKEN_ATTEMPT');
    throw new NotFoundError('Election not found');
  }
  if (!election.keys) {
    throw new AppError('Election keys are missing', 409, 'ELECTION_KEYS_MISSING');
  }

  const now = input.clock.now();
  if (resolveElectionStatus(election, now) !== 'ACTIVE') {
    throw new ConflictError('Election is not active');
  }

  const suite = RSABSSA.SHA384.PSS.Deterministic();
  const tokenCopy = new Uint8Array(input.token.length);
  tokenCopy.set(input.token);
  const prepared = suite.prepare(tokenCopy);
  let verified = false;
  try {
    const publicKey = crypto.createPublicKey({
      key: Buffer.from(election.keys.signingPublicKey, 'base64'),
      format: 'der',
      type: 'spki',
    });
    const signatureCopy = new Uint8Array(input.signature.length);
    signatureCopy.set(input.signature);
    verified = crypto.verify(
      'sha384',
      prepared,
      {
        key: publicKey,
        padding: crypto.constants.RSA_PKCS1_PSS_PADDING,
        saltLength: crypto.constants.RSA_PSS_SALTLEN_MAX_SIGN,
      },
      signatureCopy,
    );
  } catch {
    verified = false;
  }
  if (!verified) {
    await recordAnonymousEvent(input.electionId, 'INVALID_TOKEN_ATTEMPT');
    throw new AppError('Invalid voting credential', 401, 'INVALID_TOKEN');
  }

  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${input.electionId} FOR SHARE`;
      const lockedElection = await tx.election.findUnique({
        where: { id: input.electionId },
        include: { keys: true },
      });
      if (!lockedElection) throw new NotFoundError('Election not found');
      if (resolveElectionStatus(lockedElection, input.clock.now()) !== 'ACTIVE') {
        throw new ConflictError('Election is closed');
      }
      if (!lockedElection.keys) throw new AppError('Election keys are missing', 409, 'ELECTION_KEYS_MISSING');

      const candidate = await tx.candidate.findFirst({
        where: { id: input.candidateId, electionId: input.electionId },
        select: { id: true },
      });
      if (!candidate) throw new ValidationError('Candidate is not in this election');

      const plaintext = Buffer.from(JSON.stringify({
        v: 1,
        electionId: input.electionId,
        candidateId: input.candidateId,
        nonce: crypto.randomBytes(16).toString('base64url'),
      }));
      const encryptionKey = importEncryptionPublicKey(lockedElection.keys.encryptionPublicKey);
      const ciphertext = crypto.publicEncrypt(
        { key: encryptionKey, padding: crypto.constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' },
        plaintext,
      );
      const ciphertextHash = hashCiphertext(ciphertext);
      const nullifier = tokenNullifier(input.electionId, input.token);
      const existingDuplicate = await tx.ballot.findUnique({
        where: { electionId_nullifier: { electionId: input.electionId, nullifier } },
      });
      if (existingDuplicate) {
        throw new AppError(
          'This voting credential was already cast',
          409,
          'ALREADY_CAST',
          { ballotReference: existingDuplicate.ciphertextHash },
        );
      }

      try {
        const ballot = await tx.ballot.create({
          data: {
            electionId: input.electionId,
            nullifier,
            ciphertext,
            ciphertextHash,
            keyVersion: lockedElection.keys.keyVersion,
            castHour: new Date(Date.UTC(
              input.clock.now().getUTCFullYear(),
              input.clock.now().getUTCMonth(),
              input.clock.now().getUTCDate(),
              input.clock.now().getUTCHours(),
            )),
          },
        });
        await tx.chainAnchorJob.upsert({
          where: { electionId: input.electionId },
          create: { electionId: input.electionId, status: 'PENDING' },
          update: { status: 'PENDING', nextAttemptAt: new Date(), updatedAt: new Date() },
        });
        return { ballotReference: ballot.ciphertextHash };
      } catch (error) {
        if (typeof error === 'object' && error !== null && 'code' in error && (error as { code?: string }).code === 'P2002') {
          throw error;
        }
        throw error;
      }
    });
  } catch (error) {
    const isP2002 =
      typeof error === 'object' &&
      error !== null &&
      'code' in error &&
      (error as { code?: string }).code === 'P2002';
    const isAlreadyCast =
      error instanceof AppError && error.code === 'ALREADY_CAST';
    if (isP2002 || isAlreadyCast) {
      await recordAnonymousEvent(input.electionId, 'DUPLICATE_BALLOT_ATTEMPT');
      const nullifier = tokenNullifier(input.electionId, input.token);
      const existing = await prisma.ballot.findUnique({
        where: { electionId_nullifier: { electionId: input.electionId, nullifier } },
      });
      throw new AppError(
        'This voting credential was already cast',
        409,
        'ALREADY_CAST',
        existing ? { ballotReference: existing.ciphertextHash } : undefined,
      );
    }
    throw error;
  }
}
