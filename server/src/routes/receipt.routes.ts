import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { verify } from '../controllers/receipt.controller.js';

const router = Router();
router.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  next();
});
const receiptVerifierLimiter = rateLimit({
  windowMs: 60_000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, error: { code: 'RATE_LIMITED', message: 'Too many receipt verification requests' } },
});

router.get('/:ballotReference/verify', receiptVerifierLimiter, verify);

export default router;
