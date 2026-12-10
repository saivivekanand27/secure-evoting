import type { Request, Response } from 'express';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { voterRegisterSchema, voterLoginSchema, adminLoginSchema } from '../validators/auth.js';
import {
  registerVoter,
  loginVoter,
  loginAdmin,
  setAuthCookie,
  clearAuthCookie,
  getVoterById,
  getAdminById,
} from '../services/auth.service.js';
import { AuthError } from '../utils/errors.js';
import { z } from 'zod';
import type { IClock } from '../lib/clock.js';
import type { IMailer } from '../lib/mailer.js';
import { evaluateRisk, getIpHash } from '../services/security.service.js';
import { sendOtp as sendOtpChallenge, verifyOtp as verifyOtpChallenge, getAssurance } from '../services/otp.service.js';

export const register = asyncHandler(async (req: Request, res: Response) => {
  const data = voterRegisterSchema.parse(req.body);
  const voter = await registerVoter(data);
  sendSuccess(res, voter, 201);
});

export const voterLogin = asyncHandler(async (req: Request, res: Response) => {
  const { identifier, password } = voterLoginSchema.parse(req.body);
  const { voter, token } = await loginVoter(identifier, password, getIpHash(req.ip));
  setAuthCookie(res, token);
  sendSuccess(res, { ...voter, role: 'VOTER' as const });
});

export const adminLogin = asyncHandler(async (req: Request, res: Response) => {
  const { email, password } = adminLoginSchema.parse(req.body);
  const { admin, token } = await loginAdmin(email, password, getIpHash(req.ip));
  setAuthCookie(res, token);
  sendSuccess(res, { ...admin, role: 'ADMIN' as const });
});

export const logout = asyncHandler(async (_req: Request, res: Response) => {
  clearAuthCookie(res);
  sendSuccess(res, { message: 'Logged out successfully' });
});

export const me = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw new AuthError('Authentication required');
  }

  if (req.user.role === 'VOTER') {
    const voter = await getVoterById(req.user.id);
    if (!voter) throw new AuthError('Account no longer exists');
    sendSuccess(res, { ...voter, role: 'VOTER' as const });
  } else {
    const admin = await getAdminById(req.user.id);
    if (!admin) throw new AuthError('Account no longer exists');
    sendSuccess(res, { ...admin, role: 'ADMIN' as const });
  }
});

const otpVerifySchema = z.object({
  challengeId: z.string().uuid(),
  code: z.string().regex(/^\d{6}$/),
}).strict();

export const sendOtp = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new AuthError('Authentication required');
  const ipHash = getIpHash(req.ip);
  const risk = await evaluateRisk(req.user.id, 'OTP_SEND', ipHash, req.app.locals.clock as IClock, true);
  const result = await sendOtpChallenge(req.user.id, risk.level, ipHash, req.app.locals.clock as IClock, req.app.locals.mailer as IMailer);
  sendSuccess(res, result);
});

export const verifyOtp = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new AuthError('Authentication required');
  const input = otpVerifySchema.parse(req.body);
  const result = await verifyOtpChallenge(req.user.id, input.challengeId, input.code, getIpHash(req.ip), req.app.locals.clock as IClock);
  sendSuccess(res, result);
});

export const assurance = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new AuthError('Authentication required');
  sendSuccess(res, await getAssurance(req.user.id, req.app.locals.clock as IClock));
});
