import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { candidateCreateSchema, candidateUpdateSchema, reorderSchema } from '../validators/phase2.js';
import { createCandidate, deleteCandidate, deleteCandidatePhoto, listCandidates, reorderCandidates, setCandidatePhoto, updateCandidate } from '../services/candidate.service.js';
import type { IStorageService } from '../lib/storageService.js';
import { validateMagicBytes } from '../lib/magicBytes.js';
import { ValidationError } from '../utils/errors.js';
import { routeParam } from '../utils/params.js';

export const list = asyncHandler(async (req: Request, res: Response) => {
  sendSuccess(res, await listCandidates(routeParam(req, 'id')));
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const input = candidateCreateSchema.parse(req.body);
  const candidate = await createCandidate(routeParam(req, 'id'), req.user.id, input);
  sendSuccess(res, candidate, 201);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const input = candidateUpdateSchema.parse(req.body);
  const candidate = await updateCandidate(routeParam(req, 'id'), routeParam(req, 'candidateId'), req.user.id, input);
  sendSuccess(res, candidate);
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  await deleteCandidate(routeParam(req, 'id'), routeParam(req, 'candidateId'), req.user.id, req.app.locals.storage as IStorageService);
  sendSuccess(res, { deleted: true });
});

export const reorder = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const input = reorderSchema.parse(req.body);
  await reorderCandidates(routeParam(req, 'id'), req.user.id, input.orderedIds);
  sendSuccess(res, { reordered: true });
});

export const uploadPhoto = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  if (!req.file) throw new ValidationError('Photo file is required');
  const mime = validateMagicBytes(req.file.buffer);
  const candidate = await setCandidatePhoto(routeParam(req, 'id'), routeParam(req, 'candidateId'), req.user.id, req.file.buffer, mime, req.app.locals.storage as IStorageService);
  sendSuccess(res, candidate);
});

export const removePhoto = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  await deleteCandidatePhoto(routeParam(req, 'id'), routeParam(req, 'candidateId'), req.user.id, req.app.locals.storage as IStorageService);
  sendSuccess(res, { deleted: true });
});
