import type { Prisma } from '@prisma/client';
import { prisma } from '../config/database.js';
import type { IClock } from '../lib/clock.js';
import type { IStorageService } from '../lib/storageService.js';
import { resolveElectionStatus } from '../lib/electionStatus.js';
import { NotFoundError } from '../utils/errors.js';
import { BLIND_SIGNATURE_SUITE } from '../lib/votingKeys.js';

export async function listVoterElections(voterId: string, clock: IClock) {
  const now = clock.now();
  const where: Prisma.ElectionWhereInput = {
    voters: { some: { voterId } },
    NOT: { status: 'DRAFT' },
  };
  const elections = await prisma.election.findMany({
    where,
    orderBy: [{ startTime: 'asc' }, { createdAt: 'desc' }],
    include: { _count: { select: { candidates: true } } },
  });
  return elections
    .map((election) => ({
      ...election,
      effectiveStatus: resolveElectionStatus(election, now),
      candidateCount: election._count.candidates,
    }))
    .filter((election) => election.effectiveStatus !== 'DRAFT');
}

export async function getVoterElection(voterId: string, electionId: string, clock: IClock) {
  const now = clock.now();
  const election = await prisma.election.findFirst({
    where: { id: electionId, NOT: { status: 'DRAFT' }, voters: { some: { voterId } } },
    include: {
      candidates: { orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }], select: { id: true, name: true, party: true, position: true, bio: true, photoKey: true, displayOrder: true } },
      resultPublication: { select: { electionId: true } },
    },
  });
  if (!election) throw new NotFoundError('Election not found');
  const effectiveStatus = resolveElectionStatus(election, now);
  if (effectiveStatus === 'DRAFT') throw new NotFoundError('Election not found');
  const { resultPublication, ...safeElection } = election;
  return { ...safeElection, effectiveStatus, resultsPublished: Boolean(resultPublication) };
}

export async function getBallotInfo(voterId: string, electionId: string, clock: IClock) {
  const now = clock.now();
  const election = await prisma.election.findFirst({
    where: { id: electionId, NOT: { status: 'DRAFT' }, voters: { some: { voterId } } },
    include: {
      keys: true,
      candidates: {
        orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }],
        select: { id: true, name: true, party: true, position: true, bio: true, photoKey: true, displayOrder: true },
      },
    },
  });
  if (!election) throw new NotFoundError('Election not found');

  const effectiveStatus = resolveElectionStatus(election, now);
  const [participation, grant] = await Promise.all([
    prisma.electionParticipation.findUnique({
      where: { electionId_voterId: { electionId, voterId } },
      select: { electionId: true },
    }),
    prisma.authGrant.findFirst({
      where: { voterId, consumedAt: null, expiresAt: { gt: now } },
      orderBy: { expiresAt: 'desc' },
      select: { expiresAt: true },
    }),
  ]);

  return {
    electionId,
    title: election.title,
    effectiveStatus,
    eligible: true,
    candidates: election.candidates,
    participationState: participation ? 'CREDENTIAL_ISSUED' : 'NOT_AUTHORIZED',
    grantValid: Boolean(grant),
    grantExpiresAt: grant?.expiresAt ?? null,
    signingPublicKey:
      effectiveStatus === 'ACTIVE' && election.keys ? election.keys.signingPublicKey : null,
    suite:
      effectiveStatus === 'ACTIVE' && election.keys ? BLIND_SIGNATURE_SUITE : null,
  };
}

export async function getCandidatePhoto(candidateId: string, reqUser: { id: string; role: 'VOTER' | 'ADMIN' }, clock: IClock, storage: IStorageService) {
  const candidate = await prisma.candidate.findUnique({
    where: { id: candidateId },
    include: { election: { include: { voters: reqUser.role === 'VOTER' ? { where: { voterId: reqUser.id } } : true } } },
  });
  if (!candidate) throw new NotFoundError('Candidate not found');

  if (reqUser.role === 'VOTER') {
    if (candidate.election.status === 'DRAFT' || candidate.election.voters.length === 0) throw new NotFoundError('Candidate not found');
  }
  if (!candidate.photoKey) throw new NotFoundError('Candidate photo not found');

  return storage.get(candidate.photoKey);
}
