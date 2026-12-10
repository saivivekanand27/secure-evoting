import { Router } from 'express';
import { authenticate } from '../middleware/auth.js';
import * as voterElectionController from '../controllers/voterElection.controller.js';

const router = Router();
router.get('/api/candidates/:candidateId/photo', authenticate, voterElectionController.photo);

export default router;
