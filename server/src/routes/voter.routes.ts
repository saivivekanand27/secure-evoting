import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as voterController from '../controllers/voter.controller.js';

const router = Router();

router.get('/dashboard-summary', authenticate, requireRole('VOTER'), voterController.getDashboardSummary);

export default router;
