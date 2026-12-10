import { Router } from 'express';
import { authLimiter } from '../middleware/rateLimiter.js';
import { authenticate, requireRole } from '../middleware/auth.js';
import * as authController from '../controllers/auth.controller.js';
import { riskGateMiddleware } from '../middleware/riskGate.js';

const router = Router();

router.post('/voter/register', authLimiter, authController.register);
router.post('/voter/login', authLimiter, authController.voterLogin);
router.post('/admin/login', authLimiter, authController.adminLogin);
router.post('/logout', authenticate, authController.logout);
router.get('/me', authenticate, authController.me);
router.post('/send-otp', authenticate, requireRole('VOTER'), riskGateMiddleware('OTP_SEND'), authController.sendOtp);
router.post('/verify-otp', authenticate, requireRole('VOTER'), riskGateMiddleware('OTP_VERIFY'), authController.verifyOtp);
router.get('/assurance', authenticate, requireRole('VOTER'), authController.assurance);

export default router;
