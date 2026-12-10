import { env } from './env.js';

export type RiskPolicy = {
  otpValidityMinutes: number;
  otpAttempts: number;
  resendCount: number;
  grantValidityMinutes: number;
  mediumRequiresRecentFaceMinutes: number;
};

export const OTP_POLICY = {
  LOW: { otpValidityMinutes: 5, otpAttempts: 5, resendCount: 3, grantValidityMinutes: env.LOW_RISK_GRANT_TTL_MINUTES, mediumRequiresRecentFaceMinutes: 0 },
  MEDIUM: { otpValidityMinutes: 3, otpAttempts: 3, resendCount: 1, grantValidityMinutes: 5, mediumRequiresRecentFaceMinutes: 2 },
} satisfies Record<'LOW' | 'MEDIUM', RiskPolicy>;

export const RISK_CONFIG = {
  classifications: { lowMax: 29, mediumMax: 59 },
  windowsMinutes: { faceFailures: 15, otpFailures: 15, authBurst: 5, recentLoginNetworks: 60, spraying: 15, duplicateFace: 1440, priorBlocks: 1440 },
  authBurstThreshold: 8,
  priorBlockBaseMinutes: 15,
  priorBlockDoubleMaximumHours: 24,
  resendCooldownSeconds: 60,
  onDemandDeduplicationSeconds: 5,
  duplicateVoteAttemptsWeight: 50,
} as const;
