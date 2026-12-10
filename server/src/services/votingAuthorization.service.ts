import crypto from 'node:crypto';
import { RSABSSA } from '@cloudflare/blindrsa-ts';
import { prisma } from '../config/database.js';
import type { IClock } from '../lib/clock.js';
import { resolveElectionStatus } from '../lib/electionStatus.js';
import { importSigningPrivateKey } from '../lib/votingKeys.js';
import { evaluateRisk, recordSecurityEvent } from './security.service.js';
import { AppError, ConflictError, InvalidTransitionError, NotFoundError, ValidationError } from '../utils/errors.js';

function blindedMessageHash(blindedMessage: Buffer): string {
  return crypto.createHash('sha256').update(blindedMessage).digest('hex');
}

function hourFloor(date: Date): Date {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), date.getUTCHours()));
}

export async function authorizeVotingCredential(input: {
  voterId: string;
  electionId: string;
  blindedMessage: string;
  ipHash: string | null;
  clock: IClock;
}) {
  const now = input.clock.now();
  const blinded = Buffer.from(input.blindedMessage, 'base64');
  if (blinded.length < 256 || blinded.length > 512) {
    throw new ValidationError('Invalid blinded message');
  }
  const hash = blindedMessageHash(blinded);

  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${input.electionId} FOR SHARE`;
    await tx.$queryRaw`SELECT "id" FROM "Voter" WHERE "id" = ${input.voterId} FOR UPDATE`;

    const election = await tx.election.findUnique({
      where: { id: input.electionId },
      include: { keys: true },
    });
    if (!election) throw new NotFoundError('Election not found');
    if (resolveElectionStatus(election, now) !== 'ACTIVE') {
      throw new ConflictError('Election is not active');
    }
    if (!election.keys) throw new AppError('Election keys are missing', 409, 'ELECTION_KEYS_MISSING');

    const voter = await tx.voter.findUnique({ where: { id: input.voterId }, select: { id: true, status: true } });
    if (!voter) throw new InvalidTransitionError('Voter account is unavailable');
    if (voter.status !== 'ACTIVE') throw new InvalidTransitionError('Voter account is suspended');

    const eligible = await tx.electionVoter.findUnique({
      where: { electionId_voterId: { electionId: election.id, voterId: input.voterId } },
      select: { electionId: true },
    });
    if (!eligible) throw new InvalidTransitionError('Voter is not eligible for this election');

    const existing = await tx.electionParticipation.findUnique({
      where: { electionId_voterId: { electionId: election.id, voterId: input.voterId } },
    });
    if (existing) {
      if (existing.blindedMessageHash !== hash) {
        await recordSecurityEvent(
          {
            voterId: input.voterId,
            type: 'VOTE_DUPLICATE_ATTEMPT',
            severity: 'WARNING',
            ipHash: input.ipHash,
            metadata: { electionId: election.id },
          },
          tx,
        );
        await evaluateRisk(input.voterId, 'ON_DEMAND', input.ipHash, input.clock);
        throw new AppError('Credential already issued', 409, 'ALREADY_AUTHORIZED');
      }
    } else {
      const consumed = await tx.authGrant.updateMany({
        where: {
          voterId: input.voterId,
          consumedAt: null,
          expiresAt: { gt: now },
        },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) throw new InvalidTransitionError('A valid authentication grant is required');

      await tx.electionParticipation.create({
        data: {
          electionId: election.id,
          voterId: input.voterId,
          blindedMessageHash: hash,
          authorizedHour: hourFloor(now),
        },
      });
    }

    const privateKey = await importSigningPrivateKey(
      election.id,
      'ACTIVE',
      election.keys.signingPrivateKeyEnc,
      election.keys.signingPrivateIv,
      election.keys.signingPrivateTag,
    );
    const suite = RSABSSA.SHA384.PSS.Deterministic();
    let blindSignature: Uint8Array;
    try {
      blindSignature = await suite.blindSign(privateKey, blinded);
    } catch {
      throw new ConflictError('Blind-signing failed');
    }

    if (!existing) {
      await recordSecurityEvent(
        {
          voterId: input.voterId,
          type: 'VOTE_AUTHORIZED',
          severity: 'INFO',
          ipHash: input.ipHash,
          metadata: { electionId: election.id },
        },
        tx,
      );
    }

    return { blindSignature: Buffer.from(blindSignature).toString('base64') };
  });
}
