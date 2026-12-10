import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { getAdminDashboardSummary } from '../services/admin.service.js';
import type { IClock } from '../lib/clock.js';

export const getDashboardSummary = asyncHandler(async (req: Request, res: Response) => {
  const summary = await getAdminDashboardSummary(req.app.locals.clock as IClock);
  sendSuccess(res, summary);
});
