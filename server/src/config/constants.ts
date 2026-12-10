export const ELECTION = {
  MIN_DURATION_MS: 10 * 60 * 1000,            // 10 minutes
  MAX_DURATION_MS: 30 * 24 * 60 * 60 * 1000,  // 30 days
  MIN_CANDIDATES: 2,
  MAX_CANDIDATES: 20,
} as const;

export const UPLOAD = {
  MAX_FILE_SIZE: 2 * 1024 * 1024,  // 2 MB
  ALLOWED_MIMES: ['image/jpeg', 'image/png', 'image/webp'] as const,
  FIELD_NAME: 'photo',
} as const;

export const PAGINATION = {
  DEFAULT_PAGE: 1,
  DEFAULT_PAGE_SIZE: 20,
  MAX_PAGE_SIZE: 100,
  MAX_ELIGIBLE_VOTER_BATCH: 500,
} as const;

export const API_SORT_FIELDS = {
  elections: ['createdAt', 'startTime', 'endTime', 'title'] as const,
  voters: ['createdAt', 'fullName', 'voterId', 'email'] as const,
  candidates: ['displayOrder', 'name', 'createdAt'] as const,
  auditLogs: ['createdAt'] as const,
} as const;

export const RATE_LIMIT = {
  WINDOW_MS: 15 * 60 * 1000,
  GLOBAL_MAX: 1000,
  AUTH_MAX: 20,
} as const;
