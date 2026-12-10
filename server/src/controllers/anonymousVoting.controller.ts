import type { Request, Response } from 'express';
import { z } from 'zod';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { castAnonymousBallot } from '../services/ballot.service.js';
import type { IClock } from '../lib/clock.js';

function strictBase64(maxBytes: number) {
  return z.string().min(1).max(4096).superRefine((value, ctx) => {
    const bytes = Buffer.from(value, 'base64');
    if (bytes.length < 32 || bytes.length > maxBytes || bytes.toString('base64').replace(/=+$/, '') !== value.replace(/=+$/, '')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Invalid base64 value' });
    }
  });
}

const castSchema = z.object({
  electionId: z.string().uuid(),
  token: strictBase64(64),
  signature: strictBase64(1024),
  candidateId: z.string().uuid(),
}).strict();

export const cast = asyncHandler(async (req: Request, res: Response) => {
  const body = castSchema.parse(req.body);
  const result = await castAnonymousBallot({
    electionId: body.electionId,
    token: Buffer.from(body.token, 'base64'),
    signature: Buffer.from(body.signature, 'base64'),
    candidateId: body.candidateId,
    clock: req.app.locals.clock as IClock,
  });
  sendSuccess(res, result);
});
