import { z } from 'zod';
import { PAGINATION } from '../config/constants.js';

const uuidSchema = z.string().uuid();

export const electionCreateSchema = z.object({
  title: z.string().trim().min(3).max(120),
  description: z.string().trim().max(2000).optional(),
  startTime: z.string().datetime({ offset: true }),
  endTime: z.string().datetime({ offset: true }),
}).strict();

export const electionUpdateSchema = electionCreateSchema;

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(PAGINATION.DEFAULT_PAGE),
  pageSize: z.coerce.number().int().min(1).max(PAGINATION.MAX_PAGE_SIZE).default(PAGINATION.DEFAULT_PAGE_SIZE),
}).strict();

export const electionListSchema = paginationSchema.extend({
  status: z.enum(['DRAFT', 'SCHEDULED', 'ACTIVE', 'CLOSED']).optional(),
  search: z.string().trim().max(120).optional(),
  sort: z.enum(['createdAt', 'startTime', 'endTime', 'title']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
}).strict();

export const candidateCreateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  party: z.string().trim().max(120).optional(),
  position: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(2000).optional(),
  displayOrder: z.number().int().min(0).optional(),
}).strict();

export const candidateUpdateSchema = z.object({
  name: z.string().trim().min(2).max(120),
  party: z.string().trim().max(120).optional(),
  position: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(2000).optional(),
}).strict();

export const reorderSchema = z.object({ orderedIds: z.array(uuidSchema).min(1).max(20) }).strict();

export const eligibilityBatchSchema = z.object({
  voterIds: z.array(uuidSchema).min(1).max(PAGINATION.MAX_ELIGIBLE_VOTER_BATCH),
}).strict();

export const eligibleVotersListSchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
}).strict();

export const voterListSchema = paginationSchema.extend({
  search: z.string().trim().max(120).optional(),
  status: z.enum(['ACTIVE', 'SUSPENDED']).optional(),
  sort: z.enum(['createdAt', 'fullName', 'voterId', 'email']).default('createdAt'),
  order: z.enum(['asc', 'desc']).default('desc'),
}).strict();

export const voterStatusSchema = z.object({ status: z.enum(['ACTIVE', 'SUSPENDED']) }).strict();

export const auditListSchema = paginationSchema.extend({
  entityType: z.string().trim().max(100).optional(),
  entityId: z.string().trim().max(100).optional(),
  electionId: uuidSchema.optional(),
}).strict();
