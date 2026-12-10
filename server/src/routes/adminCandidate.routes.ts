import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { multerErrorHandler, photoUpload } from '../middleware/upload.js';
import * as candidateController from '../controllers/candidate.controller.js';

const router = Router();
router.use(authenticate, requireRole('ADMIN'));

router.get('/:id/candidates', candidateController.list);
router.post('/:id/candidates', candidateController.create);
router.patch('/:id/candidates/:candidateId', candidateController.update);
router.delete('/:id/candidates/:candidateId', candidateController.remove);
router.put('/:id/candidates/order', candidateController.reorder);
router.put('/:id/candidates/:candidateId/photo', photoUpload, multerErrorHandler, candidateController.uploadPhoto);
router.delete('/:id/candidates/:candidateId/photo', candidateController.removePhoto);

export default router;
