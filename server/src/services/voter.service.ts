import type { Voter } from '@prisma/client';
import { prisma } from '../config/database.js';
import { NotFoundError } from '../utils/errors.js';

type SafeVoter = Omit<Voter, 'passwordHash'>;

export async function getVoterProfile(voterId: string): Promise<SafeVoter> {
  const voter = await prisma.voter.findUnique({ where: { id: voterId } });

  if (!voter) {
    throw new NotFoundError('Voter not found');
  }

  const safeVoter = Object.fromEntries(
    Object.entries(voter).filter(([key]) => key !== 'passwordHash'),
  ) as unknown as SafeVoter;
  return safeVoter;
}
