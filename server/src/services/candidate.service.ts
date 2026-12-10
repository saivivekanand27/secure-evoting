import { randomUUID } from 'node:crypto';
import type { IStorageService } from '../lib/storageService.js';
import { prisma } from '../config/database.js';
import { ELECTION } from '../config/constants.js';
import { InvalidTransitionError, NotFoundError, ValidationError } from '../utils/errors.js';
import { logAdminAction } from './audit.service.js';

export interface CandidateInput {
  name: string;
  party?: string;
  position?: string;
  bio?: string;
  displayOrder?: number;
}

export async function listCandidates(electionId: string) {
  const election = await prisma.election.findUnique({ where: { id: electionId } });
  if (!election) throw new NotFoundError('Election not found');
  return prisma.candidate.findMany({ where: { electionId }, orderBy: [{ displayOrder: 'asc' }, { createdAt: 'asc' }] });
}

export async function createCandidate(electionId: string, adminId: string, input: CandidateInput) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${electionId} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id: electionId } });
    if (!election) throw new NotFoundError('Election not found');
    if (election.status !== 'DRAFT') throw new InvalidTransitionError('Candidates can only be changed while DRAFT');

    const count = await tx.candidate.count({ where: { electionId } });
    if (count >= ELECTION.MAX_CANDIDATES) throw new ValidationError(`A maximum of ${ELECTION.MAX_CANDIDATES} candidates is allowed`);

    const nameKey = input.name.trim().toLowerCase();
    const candidate = await tx.candidate.create({
      data: {
        electionId,
        name: input.name.trim(),
        nameKey,
        party: input.party?.trim() || null,
        position: input.position?.trim() || null,
        bio: input.bio?.trim() || null,
        displayOrder: input.displayOrder ?? count,
      },
    });
    await logAdminAction(tx, {
      adminId,
      action: 'candidate.create',
      entityType: 'Candidate',
      entityId: candidate.id,
      electionId,
      metadata: { name: candidate.name },
    });
    return candidate;
  });
}

export async function updateCandidate(electionId: string, candidateId: string, adminId: string, input: CandidateInput) {
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${electionId} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id: electionId } });
    if (!election) throw new NotFoundError('Election not found');
    if (election.status !== 'DRAFT') throw new InvalidTransitionError('Candidates can only be changed while DRAFT');
    const candidate = await tx.candidate.findFirst({ where: { id: candidateId, electionId } });
    if (!candidate) throw new NotFoundError('Candidate not found');

    const updated = await tx.candidate.update({
      where: { id: candidateId },
      data: {
        name: input.name.trim(),
        nameKey: input.name.trim().toLowerCase(),
        party: input.party?.trim() || null,
        position: input.position?.trim() || null,
        bio: input.bio?.trim() || null,
      },
    });
    await logAdminAction(tx, {
      adminId,
      action: 'candidate.update',
      entityType: 'Candidate',
      entityId: candidateId,
      electionId,
      metadata: { name: updated.name },
    });
    return updated;
  });
}

export async function deleteCandidate(electionId: string, candidateId: string, adminId: string, storage: IStorageService) {
  let removedPhotoKey: string | undefined;
  const candidate = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${electionId} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id: electionId } });
    if (!election) throw new NotFoundError('Election not found');
    if (election.status !== 'DRAFT') throw new InvalidTransitionError('Candidates can only be changed while DRAFT');
    const found = await tx.candidate.findFirst({ where: { id: candidateId, electionId } });
    if (!found) throw new NotFoundError('Candidate not found');
    removedPhotoKey = found.photoKey ?? undefined;

    await tx.candidate.delete({ where: { id: candidateId } });
    await logAdminAction(tx, {
      adminId,
      action: 'candidate.delete',
      entityType: 'Candidate',
      entityId: candidateId,
      electionId,
      metadata: { name: found.name },
    });
    return found;
  });

  if (removedPhotoKey) await bestEffortDelete(storage, removedPhotoKey);
  return candidate;
}

export async function reorderCandidates(electionId: string, adminId: string, orderedIds: string[]) {
  if (orderedIds.length !== new Set(orderedIds).size) throw new ValidationError('Candidate ID list contains duplicates');
  return prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${electionId} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id: electionId } });
    if (!election) throw new NotFoundError('Election not found');
    if (election.status !== 'DRAFT') throw new InvalidTransitionError('Candidates can only be reordered while DRAFT');

    const candidates = await tx.candidate.findMany({ where: { electionId }, select: { id: true } });
    const existingIds = candidates.map((candidate) => candidate.id).sort();
    const requestedIds = [...orderedIds].sort();
    if (existingIds.length !== requestedIds.length || existingIds.some((id, index) => id !== requestedIds[index])) {
      throw new ValidationError('Ordered ID list must match exactly the election candidates');
    }

    await Promise.all(orderedIds.map((candidateId, displayOrder) =>
      tx.candidate.update({ where: { id: candidateId }, data: { displayOrder } }),
    ));
    await logAdminAction(tx, {
      adminId,
      action: 'candidate.reorder',
      entityType: 'Election',
      entityId: electionId,
      electionId,
      metadata: { candidateIds: orderedIds },
    });
  });
}

export async function setCandidatePhoto(electionId: string, candidateId: string, adminId: string, buffer: Buffer, mime: string, storage: IStorageService) {
  const candidate = await prisma.candidate.findFirst({ where: { id: candidateId, electionId } });
  if (!candidate) throw new NotFoundError('Candidate not found');

  const extension = mime === 'image/jpeg' ? '.jpg' : mime === 'image/png' ? '.png' : '.webp';
  const key = `${randomUUID()}${extension}`;
  await storage.put(key, buffer, mime);

  try {
    const result = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${electionId} FOR UPDATE`;
      const election = await tx.election.findUnique({ where: { id: electionId } });
      if (!election) throw new NotFoundError('Election not found');
      if (election.status !== 'DRAFT') throw new InvalidTransitionError('Candidate photos can only be changed while DRAFT');
      const lockedCandidate = await tx.candidate.findFirst({ where: { id: candidateId, electionId } });
      if (!lockedCandidate) throw new NotFoundError('Candidate not found');

      const updated = await tx.candidate.update({ where: { id: candidateId }, data: { photoKey: key } });
      await logAdminAction(tx, {
        adminId,
        action: 'candidate.photo.update',
        entityType: 'Candidate',
        entityId: candidateId,
        electionId,
        metadata: { photoKey: key },
      });
      return { updated, replacedKey: lockedCandidate.photoKey ?? undefined };
    });

    if (result.replacedKey) await bestEffortDelete(storage, result.replacedKey);
    return result.updated;
  } catch (error) {
    await bestEffortDelete(storage, key);
    throw error;
  }
}

export async function deleteCandidatePhoto(electionId: string, candidateId: string, adminId: string, storage: IStorageService) {
  let removedKey: string | undefined;
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "id" FROM "Election" WHERE "id" = ${electionId} FOR UPDATE`;
    const election = await tx.election.findUnique({ where: { id: electionId } });
    if (!election) throw new NotFoundError('Election not found');
    if (election.status !== 'DRAFT') throw new InvalidTransitionError('Candidate photos can only be changed while DRAFT');
    const candidate = await tx.candidate.findFirst({ where: { id: candidateId, electionId } });
    if (!candidate) throw new NotFoundError('Candidate not found');

    removedKey = candidate.photoKey ?? undefined;
    await tx.candidate.update({ where: { id: candidateId }, data: { photoKey: null } });
    await logAdminAction(tx, {
      adminId,
      action: 'candidate.photo.delete',
      entityType: 'Candidate',
      entityId: candidateId,
      electionId,
    });
  });
  if (removedKey) await bestEffortDelete(storage, removedKey);
}

async function bestEffortDelete(storage: IStorageService, key: string) {
  try {
    await storage.delete(key);
  } catch {
    // Storage cleanup is deliberately best-effort after commit or rollback.
  }
}
