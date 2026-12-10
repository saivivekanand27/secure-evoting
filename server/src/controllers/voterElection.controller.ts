import type { Request, Response } from 'express';
import crypto from 'node:crypto';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import type { IClock } from '../lib/clock.js';
import type { IStorageService } from '../lib/storageService.js';
import { routeParam } from '../utils/params.js';
import { getBallotInfo, getCandidatePhoto, getVoterElection, listVoterElections } from '../services/voterElection.service.js';

export const list = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  sendSuccess(res, await listVoterElections(req.user.id, req.app.locals.clock as IClock));
});

export const get = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  sendSuccess(res, await getVoterElection(req.user.id, routeParam(req, 'id'), req.app.locals.clock as IClock));
});

export const ballotInfo = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  sendSuccess(res, await getBallotInfo(req.user.id, routeParam(req, 'id'), req.app.locals.clock as IClock));
});

export const photo = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const file = await getCandidatePhoto(routeParam(req, 'candidateId'), req.user, req.app.locals.clock as IClock, req.app.locals.storage as IStorageService);
  res.setHeader('Content-Type', file.mime);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, no-store');
  res.setHeader('ETag', `"${crypto.createHash('sha256').update(file.buffer).digest('hex')}"`);
  res.send(file.buffer);
});
