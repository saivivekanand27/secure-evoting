import bcrypt from 'bcryptjs';
import { prisma } from '../config/database.js';
import { env } from '../config/env.js';
import { CONSENT_VERSION } from '../config/face.js';
import type { IClock } from '../lib/clock.js';
import { maxTemplateSimilarity, meanProbe } from '../lib/faceMatching.js';
import { decryptTemplates } from '../lib/faceEncryption.js';
import { encryptTemplates, decodeEncryptionKey } from '../lib/faceEncryption.js';
import type { FaceAnalyzeResult, IFaceServiceClient } from '../lib/faceServiceClient.js';
import { FaceServiceUnavailableError } from '../lib/faceServiceClient.js';
import { AppError, AuthError, ConflictError, InvalidTransitionError, NotFoundError, ValidationError } from '../utils/errors.js';
import { logAdminAction } from './audit.service.js';
import { recordSecurityEvent } from './security.service.js';

function outcomeForResult(result: FaceAnalyzeResult): 'PASSED' | 'NO_FACE' | 'MULTIPLE_FACES' | 'LOW_QUALITY' {
  if (result.aggregate_issues.includes('MULTIPLE_FACES')) return 'MULTIPLE_FACES';
  if (result.aggregate_issues.includes('IDENTITY_INCONSISTENT')) return 'LOW_QUALITY';
  if (result.usable_embeddings.length === 0) {
    return result.aggregate_issues.includes('NO_FACE') ? 'NO_FACE' : 'LOW_QUALITY';
  }
  return 'PASSED';
}

export async function getFaceStatus(voterId: string, faceClient: IFaceServiceClient, clock: IClock) {
  const profile = await prisma.faceProfile.findUnique({ where: { voterId } });
  const latest = await prisma.faceAttempt.findFirst({
    where: { voterId, kind: 'VERIFICATION', outcome: 'PASSED', consumedAt: null, expiresAt: { gt: clock.now() } },
    orderBy: { createdAt: 'desc' },
  });
  return {
    enrolled: Boolean(profile),
    enrolledAt: profile?.enrolledAt ?? null,
    verification: { valid: Boolean(latest), expiresAt: latest?.expiresAt ?? null },
    serviceAvailable: await faceClient.health(),
  };
}

export async function issueFaceChallenge(voterId: string, purpose: 'ENROLLMENT' | 'VERIFICATION', clock: IClock) {
  await prisma.faceChallenge.deleteMany({ where: { voterId, expiresAt: { lt: clock.now() } } });
  const expiresAt = new Date(clock.now().getTime() + env.FACE_CHALLENGE_TTL_SECONDS * 1000);
  const challenge = await prisma.faceChallenge.create({ data: { voterId, purpose, type: 'NONE', expiresAt } });
  return { challengeId: challenge.id, expiresAt };
}

export async function consumeChallenge(voterId: string, purpose: 'ENROLLMENT' | 'VERIFICATION', challengeId: string, clock: IClock) {
  const now = clock.now();
  const challenge = await prisma.faceChallenge.findUnique({ where: { id: challengeId } });
  if (!challenge) throw new ConflictError('Face challenge is invalid or expired');
  if (challenge.voterId !== voterId) throw new InvalidTransitionError('Face challenge does not belong to this voter');
  if (challenge.purpose !== purpose) throw new InvalidTransitionError('Face challenge has the wrong purpose');
  if (challenge.usedAt) throw new ConflictError('Face challenge has already been used');
  if (challenge.expiresAt <= now) throw new ConflictError('Face challenge has expired');

  const result = await prisma.faceChallenge.updateMany({
    where: { id: challengeId, voterId, purpose, usedAt: null, expiresAt: { gt: now } },
    data: { usedAt: now },
  });
  if (result.count !== 1) throw new ConflictError('Face challenge could not be consumed');
}

export async function registerFace(input: {
  voterId: string;
  password: string;
  consent: boolean;
  consentVersion: string;
  challengeId: string;
  frames: Buffer[];
  ipHash?: string | null;
}, faceClient: IFaceServiceClient, clock: IClock) {
  if (!input.consent || input.consentVersion !== CONSENT_VERSION) throw new ValidationError('Informed consent is required');

  const voter = await prisma.voter.findUnique({ where: { id: input.voterId } });
  if (!voter) throw new NotFoundError('Voter not found');
  const existing = await prisma.faceProfile.findUnique({ where: { voterId: input.voterId } });
  if (existing) {
    if (!(await bcrypt.compare(input.password, voter.passwordHash))) throw new AuthError('Password confirmation is required');
    const activeElection = await prisma.electionVoter.findFirst({
      where: {
        voterId: input.voterId,
        election: { status: 'PUBLISHED', startTime: { lte: clock.now() }, endTime: { gt: clock.now() } },
      },
      select: { electionId: true },
    });
    if (activeElection) throw new ConflictError('Face re-enrollment is blocked while an eligible election is ACTIVE');
  }

  await consumeChallenge(input.voterId, 'ENROLLMENT', input.challengeId, clock);

  let analysis: FaceAnalyzeResult;
  try {
    analysis = await faceClient.analyze(input.frames);
  } catch (error) {
    await recordAttempt(input.voterId, 'ENROLLMENT', 'SERVICE_ERROR', null, null, error instanceof FaceServiceUnavailableError ? 'FACE_SERVICE_UNAVAILABLE' : 'FACE_SERVICE_ERROR', null);
    throw new AppError('Face analysis service is unavailable', 503, 'FACE_SERVICE_UNAVAILABLE');
  }

  const enrollmentOutcome = outcomeForResult(analysis);
  if (enrollmentOutcome !== 'PASSED') {
    await recordAttempt(input.voterId, 'ENROLLMENT', enrollmentOutcome, null, null, enrollmentOutcome, null);
    throw new FaceEnrollmentError(enrollmentOutcome);
  }
  if (analysis.usable_embeddings.length < env.FACE_ENROLL_MIN_USABLE_FRAMES) {
    await recordAttempt(input.voterId, 'ENROLLMENT', 'LOW_QUALITY', null, null, 'INSUFFICIENT_USABLE_FRAMES', null);
    throw new FaceEnrollmentError('LOW_QUALITY');
  }

  const probe = meanProbe(analysis.usable_embeddings);
  const key = decodeEncryptionKey(env.FACE_DATA_ENCRYPTION_KEY);

  const otherProfiles = await prisma.faceProfile.findMany({ where: { voterId: { not: input.voterId } } });
  for (const profile of otherProfiles) {
    let templates: number[][];
    try {
      templates = decryptTemplates(profile.encryptedTemplates, profile.voterId, profile.modelVersion, key);
    } catch {
      throw new Error('Encrypted face template corruption detected');
    }
    if (maxTemplateSimilarity(probe, templates) >= env.FACE_DUPLICATE_THRESHOLD) {
      await recordAttempt(input.voterId, 'ENROLLMENT', 'DUPLICATE_FACE', null, profile.voterId, 'DUPLICATE_FACE', null);
      await recordSecurityEvent({
        voterId: input.voterId,
        type: 'DUPLICATE_FACE_ATTEMPT',
        severity: 'CRITICAL',
        ipHash: input.ipHash,
      });
      throw new FaceEnrollmentError('DUPLICATE_FACE');
    }
  }

  const templates = selectEnrollmentTemplates(analysis.usable_embeddings, 3);
  const encrypted = encryptTemplates(templates, input.voterId, analysis.model.version, key, 1);
  await prisma.$transaction(async (tx) => {
    await tx.faceProfile.upsert({
      where: { voterId: input.voterId },
      update: {
        encryptedTemplates: encrypted.ciphertext,
        keyVersion: encrypted.keyVersion,
        modelName: analysis.model.name,
        modelVersion: analysis.model.version,
        embeddingDim: analysis.model.embedding_dim,
        templateCount: templates.length,
        consentAt: clock.now(),
        consentVersion: CONSENT_VERSION,
        updatedAt: clock.now(),
      },
      create: {
        voterId: input.voterId,
        encryptedTemplates: encrypted.ciphertext,
        keyVersion: encrypted.keyVersion,
        modelName: analysis.model.name,
        modelVersion: analysis.model.version,
        embeddingDim: analysis.model.embedding_dim,
        templateCount: templates.length,
        consentAt: clock.now(),
        consentVersion: CONSENT_VERSION,
      },
    });
    await tx.faceAttempt.create({
      data: {
        voterId: input.voterId,
        kind: 'ENROLLMENT',
        outcome: 'PASSED',
        detail: 'PASSED',
      },
    });
  });
  return { enrolled: true, enrolledAt: clock.now() };
}

export class FaceEnrollmentError extends ValidationError {
  constructor(reason: 'NO_FACE' | 'MULTIPLE_FACES' | 'LOW_QUALITY' | 'NOT_MATCHED' | 'DUPLICATE_FACE') {
    super(reason === 'DUPLICATE_FACE' ? 'A face profile already exists for this enrollment' : 'Face enrollment could not be completed', { reason });
  }
}

export async function verifyFace(input: { voterId: string; challengeId: string; frames: Buffer[] }, faceClient: IFaceServiceClient, clock: IClock) {
  await consumeChallenge(input.voterId, 'VERIFICATION', input.challengeId, clock);
  let analysis: FaceAnalyzeResult;
  try {
    analysis = await faceClient.analyze(input.frames);
  } catch {
    await recordAttempt(input.voterId, 'VERIFICATION', 'SERVICE_ERROR', null, null, 'FACE_SERVICE_UNAVAILABLE', null);
    throw new AppError('Face analysis service is unavailable', 503, 'FACE_SERVICE_UNAVAILABLE');
  }

  const outcome = outcomeForResult(analysis);
  if (outcome !== 'PASSED') {
    await recordAttempt(input.voterId, 'VERIFICATION', outcome, null, null, outcome, null);
    throw new FaceVerificationError(outcome);
  }
  if (analysis.usable_embeddings.length < env.FACE_VERIFY_MIN_USABLE_FRAMES) {
    await recordAttempt(input.voterId, 'VERIFICATION', 'LOW_QUALITY', null, null, 'INSUFFICIENT_USABLE_FRAMES', null);
    throw new FaceVerificationError('LOW_QUALITY');
  }

  const profile = await prisma.faceProfile.findUnique({ where: { voterId: input.voterId } });
  if (!profile) throw new FaceVerificationError('NOT_MATCHED');
  const key = decodeEncryptionKey(env.FACE_DATA_ENCRYPTION_KEY);
  let templates: number[][];
  try {
    templates = decryptTemplates(profile.encryptedTemplates, input.voterId, profile.modelVersion, key);
  } catch {
    throw new Error('Encrypted face template corruption detected');
  }
  const probe = meanProbe(analysis.usable_embeddings);
  const similarity = maxTemplateSimilarity(probe, templates);
  if (similarity < env.FACE_MATCH_THRESHOLD) {
    await recordAttempt(input.voterId, 'VERIFICATION', 'NOT_MATCHED', similarity, null, 'NOT_MATCHED', null);
    throw new FaceVerificationError('NOT_MATCHED');
  }

  const expiresAt = new Date(clock.now().getTime() + env.FACE_VERIFICATION_TTL_MINUTES * 60_000);
  await recordAttempt(input.voterId, 'VERIFICATION', 'PASSED', similarity, null, 'PASSED', expiresAt);
  return { verified: true, expiresAt };
}

export class FaceVerificationError extends ValidationError {
  constructor(reason: 'NO_FACE' | 'MULTIPLE_FACES' | 'LOW_QUALITY' | 'NOT_MATCHED') {
    super('Face verification could not be completed', { reason });
  }
}

export async function deleteOwnFaceProfile(voterId: string, password: string) {
  const voter = await prisma.voter.findUnique({ where: { id: voterId } });
  if (!voter) throw new NotFoundError('Voter not found');
  if (!(await bcrypt.compare(password, voter.passwordHash))) throw new AuthError('Password confirmation is required');
  await prisma.faceProfile.deleteMany({ where: { voterId } });
}

export async function resetFaceProfile(voterId: string, adminId: string) {
  return prisma.$transaction(async (tx) => {
    const voter = await tx.voter.findUnique({ where: { id: voterId } });
    if (!voter) throw new NotFoundError('Voter not found');
    await tx.faceProfile.deleteMany({ where: { voterId } });
    await logAdminAction(tx, { adminId, action: 'face.profile.reset', entityType: 'Voter', entityId: voterId });
  });
}

export async function getValidVerification(voterId: string, clock: IClock) {
  return prisma.faceAttempt.findFirst({
    where: { voterId, kind: 'VERIFICATION', outcome: 'PASSED', consumedAt: null, expiresAt: { gt: clock.now() } },
    orderBy: { createdAt: 'desc' },
  });
}

async function recordAttempt(voterId: string, kind: 'ENROLLMENT' | 'VERIFICATION', outcome: 'PASSED' | 'NO_FACE' | 'MULTIPLE_FACES' | 'LOW_QUALITY' | 'NOT_MATCHED' | 'DUPLICATE_FACE' | 'SERVICE_ERROR', similarity: number | null, matchedVoterId: string | null, detail: string, expiresAt: Date | null) {
  await prisma.faceAttempt.create({ data: { voterId, kind, outcome, similarity: similarity === null ? undefined : Number(similarity.toFixed(6)), matchedVoterId: matchedVoterId ?? undefined, detail, expiresAt: expiresAt ?? undefined } });
}

function selectEnrollmentTemplates(embeddings: number[][], count: number): number[][] {
  if (embeddings.length <= count) return embeddings.map((item) => [...item]);
  const indices = new Set<number>();
  for (let i = 0; i < count; i += 1) indices.add(Math.round((i * (embeddings.length - 1)) / (count - 1)));
  return [...indices].map((index) => [...embeddings[index]!]);
}
