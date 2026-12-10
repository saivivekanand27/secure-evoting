import { z } from 'zod';

export const faceChallengeSchema = z.object({ purpose: z.enum(['ENROLLMENT', 'VERIFICATION']) }).strict();
export const faceRegisterFieldsSchema = z.object({
  challengeId: z.string().uuid(),
  consent: z.enum(['true', 'false']).or(z.boolean()),
  consentVersion: z.string().min(1),
  password: z.string().min(8).optional(),
}).strict();
export const faceVerifyFieldsSchema = z.object({ challengeId: z.string().uuid() }).strict();
export const faceDeleteSchema = z.object({ password: z.string().min(8) }).strict();
export const faceAttemptListSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  kind: z.enum(['ENROLLMENT', 'VERIFICATION']).optional(),
  // LIVENESS_FAILED is accepted only to filter historical attempts; liveness is deferred.
  outcome: z.enum(['PASSED','NO_FACE','MULTIPLE_FACES','LOW_QUALITY','LIVENESS_FAILED','NOT_MATCHED','DUPLICATE_FACE','SERVICE_ERROR']).optional(),
  voter: z.string().trim().max(120).optional(),
}).strict();
