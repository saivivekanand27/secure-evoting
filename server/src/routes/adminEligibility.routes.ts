import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as eligibilityController from '../controllers/eligibility.controller.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

router.get('/:id/eligible-voters', eligibilityController.list);
router.post('/:id/eligible-voters', eligibilityController.add);
router.post('/:id/eligible-voters/add-all-active', eligibilityController.addAll);
router.delete('/:id/eligible-voters/:voterId', eligibilityController.remove);

export default router;
