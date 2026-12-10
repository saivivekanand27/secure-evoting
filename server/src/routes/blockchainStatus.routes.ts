import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import type { IBlockchainLedger } from '../blockchain/ledgerClient.js';

const router = Router();

router.get('/status', authenticate, requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const ledger = req.app.locals.blockchainLedger as IBlockchainLedger | null;
  if (!ledger) {
    sendSuccess(res, { configured: false, status: 'NOT_CONFIGURED', connected: false });
    return;
  }
  try {
    sendSuccess(res, { configured: true, status: 'CONNECTED', ...await ledger.getChainStatus() });
  } catch (error) {
    sendSuccess(res, {
      configured: true,
      status: 'DEGRADED',
      connected: false,
      error: error instanceof Error ? error.message : 'Chain unavailable',
    });
  }
}));

export default router;
