import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as voterElectionController from '../controllers/voterElection.controller.js';
import * as resultsController from '../controllers/results.controller.js';

const router = Router();
router.use(authenticate, requireRole('VOTER'));

router.get('/elections', voterElectionController.list);
router.get('/elections/:id', voterElectionController.get);
router.get('/elections/:id/results', resultsController.voterResults);

export default router;
