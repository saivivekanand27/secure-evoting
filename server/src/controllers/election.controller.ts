import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { electionCreateSchema, electionUpdateSchema, electionListSchema } from '../validators/phase2.js';
import { createElection, deleteElection, getElection, listAdminElections, transitionElection, updateElection } from '../services/election.service.js';
import type { IClock } from '../lib/clock.js';
import { routeParam } from '../utils/params.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';

export const listElections = asyncHandler(async (req: Request, res: Response) => {
  const input = electionListSchema.parse(req.query);
  const clock = req.app.locals.clock as IClock;
  const result = await listAdminElections(input, clock);
  sendSuccess(res, result);
});

export const create = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const input = electionCreateSchema.parse(req.body);
  const election = await createElection(req.user.id, input, req.app.locals.clock as IClock);
  sendSuccess(res, election, 201);
});

export const get = asyncHandler(async (req: Request, res: Response) => {
  const election = await getElection(routeParam(req, 'id'), req.app.locals.clock as IClock);
  sendSuccess(res, election);
});

export const update = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const input = electionUpdateSchema.parse(req.body);
  const election = await updateElection(routeParam(req, 'id'), req.user.id, input, req.app.locals.clock as IClock);
  sendSuccess(res, election);
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  await deleteElection(routeParam(req, 'id'), req.user.id);
  sendSuccess(res, { deleted: true });
});

export const transition = (action: 'publish' | 'unpublish' | 'open-now' | 'close') => asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const election = await transitionElection(
    routeParam(req, 'id'),
    req.user.id,
    action,
    req.app.locals.clock as IClock,
    req.app.locals.blockchainLedger as IBlockchainLedger | null,
  );
  sendSuccess(res, election);
});
