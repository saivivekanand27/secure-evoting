import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { getVoterProfile } from '../services/voter.service.js';

export const getDashboardSummary = asyncHandler(async (req: Request, res: Response) => {
  const voter = await getVoterProfile(req.user!.id);
  sendSuccess(res, voter);
});
