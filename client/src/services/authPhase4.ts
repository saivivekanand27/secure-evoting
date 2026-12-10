import api, { type ApiSuccessResponse } from './api';

export interface Assurance {
  passwordVerified: boolean;
  faceStatus: 'VERIFIED' | 'NOT_VERIFIED';
  otpStatus: 'PENDING' | 'VERIFIED' | 'LOCKED' | 'NOT_STARTED';
  grantValid: boolean;
  grantExpiresAt: string | null;
  activeBlock: { blockedUntil: string } | null;
  requiredAction: 'NONE' | 'FACE_VERIFY' | 'OTP_VERIFY' | 'PASSWORD_LOGIN' | 'ACCOUNT_BLOCKED';
}

export interface OtpChallengeInfo {
  challengeId: string;
  maskedEmail: string;
  expiresAt: string;
  resendAvailableAt: string;
  attemptsRemaining: number;
}

async function get<T>(url: string) {
  const response = await api.get<ApiSuccessResponse<T>>(url);
  return response.data.data;
}

export const authPhase4Api = {
  assurance: () => get<Assurance>('/api/auth/assurance'),
  sendOtp: () => api.post<ApiSuccessResponse<OtpChallengeInfo>>('/api/auth/send-otp', {}).then((response) => response.data.data),
  verifyOtp: (challengeId: string, code: string) => api.post<ApiSuccessResponse<{ verified: boolean; grantExpiresAt: string }>>('/api/auth/verify-otp', { challengeId, code }).then((response) => response.data.data),
};
