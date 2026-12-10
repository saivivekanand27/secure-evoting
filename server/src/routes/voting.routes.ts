import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { riskGateMiddleware } from '../middleware/riskGate.js';
import { authorize } from '../controllers/votingAuthorization.controller.js';
import { ballotInfo } from '../controllers/voterElection.controller.js';

const router = Router();

router.post('/authorize', authenticate, requireRole('VOTER'), riskGateMiddleware('GRANT'), authorize);
router.get('/elections/:id/ballot-info', authenticate, requireRole('VOTER'), ballotInfo);

export default router;
