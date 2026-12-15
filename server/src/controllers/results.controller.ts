import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { routeParam } from '../utils/params.js';
import { sendSuccess } from '../utils/response.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';
import type { IClock } from '../lib/clock.js';
import {
  getPublishedVoterResults,
  getResultPublicationStatus,
  publishElectionResults,
} from '../services/results.service.js';

export const status = asyncHandler(async (req: Request, res: Response) => {
  sendSuccess(res, await getResultPublicationStatus(
    routeParam(req, 'id'),
    req.app.locals.blockchainLedger as IBlockchainLedger | null,
    req.app.locals.clock as IClock,
  ));
});

export const publish = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  sendSuccess(res, await publishElectionResults(
    routeParam(req, 'id'),
    req.user.id,
    req.app.locals.blockchainLedger as IBlockchainLedger | null,
    req.app.locals.clock as IClock,
  ));
});

export const voterResults = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  sendSuccess(res, await getPublishedVoterResults(routeParam(req, 'id'), req.user.id));
});
