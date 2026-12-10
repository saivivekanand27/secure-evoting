import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { eligibleVotersListSchema, eligibilityBatchSchema } from '../validators/phase2.js';
import type { IClock } from '../lib/clock.js';
import { routeParam } from '../utils/params.js';
import { addAllActive, addEligibleVoters, listEligibleVoters, removeEligibleVoter } from '../services/eligibility.service.js';

export const list = asyncHandler(async (req: Request, res: Response) => {
  const input = eligibleVotersListSchema.parse(req.query);
  sendSuccess(res, await listEligibleVoters(routeParam(req, 'id'), input.search, input.page, input.pageSize));
});

export const add = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const input = eligibilityBatchSchema.parse(req.body);
  sendSuccess(res, await addEligibleVoters(routeParam(req, 'id'), req.user.id, input.voterIds, req.app.locals.clock as IClock));
});

export const addAll = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  sendSuccess(res, await addAllActive(routeParam(req, 'id'), req.user.id, req.app.locals.clock as IClock));
});

export const remove = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  await removeEligibleVoter(routeParam(req, 'id'), routeParam(req, 'voterId'), req.user.id, req.app.locals.clock as IClock);
  sendSuccess(res, { removed: true });
});
