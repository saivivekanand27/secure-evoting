import { Router } from 'express';
import { authenticate, requireRole } from '../middleware/auth.js';
import { faceFrameUpload, faceMulterErrorHandler } from '../middleware/faceUpload.js';
import * as controller from '../controllers/face.controller.js';
import { riskGateMiddleware } from '../middleware/riskGate.js';

const router = Router();
router.use(authenticate, requireRole('VOTER'));

router.get('/status', controller.status);
router.post('/challenge', riskGateMiddleware('FACE_CHALLENGE'), controller.challenge);
router.post('/register', riskGateMiddleware('FACE_VERIFY'), faceFrameUpload, faceMulterErrorHandler, controller.register);
router.post('/verify', riskGateMiddleware('FACE_VERIFY'), faceFrameUpload, faceMulterErrorHandler, controller.verify);
router.delete('/profile', riskGateMiddleware('FACE_VERIFY'), controller.remove);

export default router;
