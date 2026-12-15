import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as electionController from '../controllers/election.controller.js';
import * as votingAdminController from '../controllers/votingAdmin.controller.js';
import * as resultsController from '../controllers/results.controller.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

router.get('/', electionController.listElections);
router.post('/', electionController.create);
router.get('/:id', electionController.get);
router.patch('/:id', electionController.update);
router.delete('/:id', electionController.remove);
router.post('/:id/publish', electionController.transition('publish'));
router.post('/:id/unpublish', electionController.transition('unpublish'));
router.post('/:id/open-now', electionController.transition('open-now'));
router.post('/:id/close', electionController.transition('close'));
router.get('/:id/voting-stats', votingAdminController.stats);
router.get('/:id/blockchain', votingAdminController.blockchain);
router.post('/:id/tally', votingAdminController.tally);
router.get('/:id/tally', votingAdminController.getTally);
router.get('/:id/results/status', resultsController.status);
router.post('/:id/results/publish', resultsController.publish);

export default router;
