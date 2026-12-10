import type { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { authorizeVotingCredential } from '../services/votingAuthorization.service.js';
import type { IClock } from '../lib/clock.js';
import { getIpHash } from '../services/security.service.js';
import { AuthError } from '../utils/errors.js';

const authorizeSchema = z.object({
  electionId: z.string().uuid(),
  blindedMessage: z.string().min(1).max(2048).superRefine((value, ctx) => {
    const bytes = Buffer.from(value, 'base64');
    if (bytes.length < 256 || bytes.length > 512 || bytes.toString('base64').replace(/=+$/, '') !== value.replace(/=+$/, '')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid base64 blinded message' });
    }
  }),
}).strict();

export const authorize = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new AuthError('Authentication required');
  const body = authorizeSchema.parse(req.body);
  const result = await authorizeVotingCredential({
    voterId: req.user.id,
    electionId: body.electionId,
    blindedMessage: body.blindedMessage,
    ipHash: getIpHash(req.ip),
    clock: req.app.locals.clock as IClock,
  });
  sendSuccess(res, result);
});
