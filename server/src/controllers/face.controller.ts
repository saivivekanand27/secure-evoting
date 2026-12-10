import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { ValidationError } from '../utils/errors.js';
import { validateMagicBytes } from '../lib/magicBytes.js';
import { routeParam } from '../utils/params.js';
import type { IClock } from '../lib/clock.js';
import type { IFaceServiceClient } from '../lib/faceServiceClient.js';
import { faceChallengeSchema, faceDeleteSchema, faceRegisterFieldsSchema, faceVerifyFieldsSchema } from '../validators/face.js';
import { deleteOwnFaceProfile, FaceVerificationError, getFaceStatus, issueFaceChallenge, registerFace, resetFaceProfile, verifyFace } from '../services/face.service.js';
import { getIpHash, recordSecurityEvent } from '../services/security.service.js';

export const status = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const result = await getFaceStatus(req.user.id, req.app.locals.faceClient as IFaceServiceClient, req.app.locals.clock as IClock);
  sendSuccess(res, result);
});

export const challenge = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const input = faceChallengeSchema.parse(req.body);
  const result = await issueFaceChallenge(req.user.id, input.purpose, req.app.locals.clock as IClock);
  await recordSecurityEvent({ voterId: req.user.id, type: 'FACE_CHALLENGE_REQUESTED', severity: 'INFO', ipHash: getIpHash(req.ip) });
  sendSuccess(res, result);
});

export const register = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const parsed = zodRegisterFields(req.body);
  const files = Array.isArray(req.files) ? req.files : [];
  const frames = verifiedFrames(files);
  const result = await registerFace({ voterId: req.user.id, password: parsed.password ?? '', consent: parsed.consent, consentVersion: parsed.consentVersion, challengeId: parsed.challengeId, frames, ipHash: getIpHash(req.ip) }, req.app.locals.faceClient as IFaceServiceClient, req.app.locals.clock as IClock);
  sendSuccess(res, result, 201);
});

export const verify = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const parsed = faceVerifyFieldsSchema.parse(req.body);
  const files = Array.isArray(req.files) ? req.files : [];
  const frames = verifiedFrames(files);
  try {
    const result = await verifyFace({ voterId: req.user.id, challengeId: parsed.challengeId, frames }, req.app.locals.faceClient as IFaceServiceClient, req.app.locals.clock as IClock);
    await recordSecurityEvent({ voterId: req.user.id, type: 'FACE_VERIFICATION_PASSED', severity: 'INFO', ipHash: getIpHash(req.ip) });
    sendSuccess(res, result);
  } catch (error) {
    if (error instanceof FaceVerificationError) {
      await recordSecurityEvent({ voterId: req.user.id, type: 'FACE_VERIFICATION_FAILED', severity: 'WARNING', ipHash: getIpHash(req.ip) });
    }
    throw error;
  }
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const input = faceDeleteSchema.parse(req.body);
  await deleteOwnFaceProfile(req.user.id, input.password);
  sendSuccess(res, { deleted: true });
});

export const adminReset = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  await resetFaceProfile(routeParam(req, 'id'), req.user.id);
  sendSuccess(res, { deleted: true });
});

function zodRegisterFields(body: unknown) {
  const parsed = faceRegisterFieldsSchema.parse(body);
  const consent = parsed.consent === true || parsed.consent === 'true';
  return { ...parsed, consent };
}

function verifiedFrames(files: Express.Multer.File[]): Buffer[] {
  if (files.length < 1) throw new ValidationError('At least one JPEG frame is required');
  if (files.length > 15) throw new ValidationError('No more than 15 frames are allowed');
  return files.map((file) => {
    validateMagicBytes(file.buffer);
    if (file.size > 2 * 1024 * 1024) throw new ValidationError('Each frame must be no larger than 2 MB');
    return file.buffer;
  });
}
