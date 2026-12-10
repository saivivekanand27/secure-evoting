import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as controller from '../controllers/adminSecurity.controller.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));
router.get('/security-events', controller.events);
router.get('/security/blocks', controller.blocks);
router.post('/voters/:id/unblock', controller.unblock);
router.get('/risk-assessments', controller.assessments);
export default router;
