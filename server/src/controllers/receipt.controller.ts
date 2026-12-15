import type { Request, Response } from 'express';
import { z } from 'zod';
import { verifyPublicReceipt } from '../services/receipt.service.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { routeParam } from '../utils/params.js';
import { sendSuccess } from '../utils/response.js';

const ballotReferenceSchema = z.string().regex(/^[a-f0-9]{64}$/);

export const verify = asyncHandler(async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const ballotReference = ballotReferenceSchema.parse(routeParam(req, 'ballotReference'));
  const ledger = req.app.locals.blockchainLedger as IBlockchainLedger | null;
  sendSuccess(res, await verifyPublicReceipt(ballotReference, ledger));
});
