import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { AuthError } from '../utils/errors.js';
import type { IClock } from '../lib/clock.js';
import { evaluateRisk, getIpHash } from '../services/security.service.js';

export const riskEvaluate = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new AuthError('Authentication required');
  const result = await evaluateRisk(req.user.id, 'ON_DEMAND', getIpHash(req.ip), req.app.locals.clock as IClock, true);
  sendSuccess(res, { level: result.level, action: result.action });
});
