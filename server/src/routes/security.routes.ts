import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { riskEvaluate } from '../controllers/security.controller.js';

const router = Router();
router.post('/risk-evaluate', authenticate, requireRole('VOTER'), riskEvaluate);
export default router;
