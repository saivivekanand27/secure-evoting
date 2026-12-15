import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { auditListSchema, voterListSchema, voterStatusSchema } from '../validators/phase2.js';
import { getExtendedDashboard, listAuditLogs, listVoters, setVoterStatus } from '../services/adminPhase2.service.js';
import { routeParam } from '../utils/params.js';
import type { IClock } from '../lib/clock.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';

export const listVotersHandler = asyncHandler(async (req: Request, res: Response) => {
  const input = voterListSchema.parse(req.query);
  sendSuccess(res, await listVoters(input, req.app.locals.clock as IClock));
});

export const setStatus = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const input = voterStatusSchema.parse(req.body);
  const voter = await setVoterStatus(routeParam(req, 'id'), input.status, req.user.id);
  sendSuccess(res, { id: voter.id, fullName: voter.fullName, voterId: voter.voterId, email: voter.email, status: voter.status });
});

export const auditLogs = asyncHandler(async (req: Request, res: Response) => {
  const input = auditListSchema.parse(req.query);
  sendSuccess(res, await listAuditLogs(input));
});

export const dashboard = asyncHandler(async (req: Request, res: Response) => {
  sendSuccess(res, await getExtendedDashboard(
    req.app.locals.clock as IClock,
    req.app.locals.blockchainLedger as IBlockchainLedger | null,
  ));
});
