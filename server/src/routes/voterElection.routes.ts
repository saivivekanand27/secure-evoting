import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as voterElectionController from '../controllers/voterElection.controller.js';

const router = Router();
router.use(authenticate, requireRole('VOTER'));

router.get('/elections', voterElectionController.list);
router.get('/elections/:id', voterElectionController.get);

export default router;
