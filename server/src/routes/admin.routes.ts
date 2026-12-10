import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as phase2Controller from '../controllers/adminPhase2.controller.js';
import * as faceController from '../controllers/face.controller.js';
import * as faceAdminController from '../controllers/faceAdmin.controller.js';

const router = Router();

router.get('/dashboard-summary', authenticate, requireRole('ADMIN'), phase2Controller.dashboard);
router.get('/voters', authenticate, requireRole('ADMIN'), phase2Controller.listVotersHandler);
router.patch('/voters/:id/status', authenticate, requireRole('ADMIN'), phase2Controller.setStatus);
router.get('/audit-logs', authenticate, requireRole('ADMIN'), phase2Controller.auditLogs);
router.get('/face/attempts', authenticate, requireRole('ADMIN'), faceAdminController.attempts);
router.delete('/voters/:id/face-profile', authenticate, requireRole('ADMIN'), faceController.adminReset);

export default router;
