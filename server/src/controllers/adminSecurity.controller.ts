import type { Request, Response } from 'express';
import { z } from 'zod';
import type { Prisma, SecurityEventType, SecuritySeverity, RiskLevel } from '@prisma/client';
import { prisma } from '../config/database.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { NotFoundError, ValidationError } from '../utils/errors.js';
import { routeParam } from '../utils/params.js';
import { logAdminAction } from '../services/audit.service.js';
import { recordSecurityEvent, getIpHash } from '../services/security.service.js';
import type { IClock } from '../lib/clock.js';

const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().positive().max(100).default(20),
}).strict();

export const events = asyncHandler(async (req: Request, res: Response) => {
  const pagination = paginationSchema.parse(req.query);
  const type = typeof req.query.type === 'string' ? req.query.type : undefined;
  const severity = typeof req.query.severity === 'string' ? req.query.severity : undefined;
  const voterId = typeof req.query.voterId === 'string' ? req.query.voterId : undefined;
  const ipHash = typeof req.query.ipHash === 'string' ? req.query.ipHash : undefined;
  const from = typeof req.query.from === 'string' ? new Date(req.query.from) : undefined;
  const to = typeof req.query.to === 'string' ? new Date(req.query.to) : undefined;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) throw new ValidationError('Invalid date range');

  const where: Prisma.SecurityEventWhereInput = {
    ...(type ? { type: type as SecurityEventType } : {}),
    ...(severity ? { severity: severity as SecuritySeverity } : {}),
    ...(voterId ? { voterId } : {}),
    ...(ipHash ? { ipHash } : {}),
    ...((from || to) ? { createdAt: { ...(from ? { gte: from } : {}), ...(to ? { lte: to } : {}) } } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.securityEvent.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (pagination.page - 1) * pagination.pageSize, take: pagination.pageSize, include: { voter: { select: { id: true, fullName: true, voterId: true } } } }),
    prisma.securityEvent.count({ where }),
  ]);
  sendSuccess(res, { items, pagination: { page: pagination.page, pageSize: pagination.pageSize, total, totalPages: Math.ceil(total / pagination.pageSize) } });
});

export const blocks = asyncHandler(async (req: Request, res: Response) => {
  const pagination = paginationSchema.parse(req.query);
  const now = (req.app.locals.clock as IClock).now();
  const [items, total] = await Promise.all([
    prisma.accountBlock.findMany({
      orderBy: { blockedAt: 'desc' },
      skip: (pagination.page - 1) * pagination.pageSize,
      take: pagination.pageSize,
      include: { voter: { select: { id: true, fullName: true, voterId: true } } },
    }),
    prisma.accountBlock.count(),
  ]);
  sendSuccess(res, { items: items.map((item) => ({ ...item, active: item.liftedAt === null && item.blockedUntil > now })), pagination: { page: pagination.page, pageSize: pagination.pageSize, total, totalPages: Math.ceil(total / pagination.pageSize) } });
});

export const unblock = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) throw new Error('Authentication required');
  const voterId = routeParam(req, 'id');
  const input = z.object({ note: z.string().trim().min(5).max(300) }).strict().parse(req.body);
  const now = (req.app.locals.clock as IClock).now();
  const voter = await prisma.voter.findUnique({ where: { id: voterId } });
  if (!voter) throw new NotFoundError('Voter not found');
  await prisma.$transaction(async (tx) => {
    await tx.accountBlock.updateMany({
      where: { voterId, liftedAt: null, blockedUntil: { gt: now } },
      data: { liftedAt: now, liftedById: req.user!.id, liftNote: input.note },
    });
    await logAdminAction(tx, { adminId: req.user!.id, action: 'voter.unblock', entityType: 'Voter', entityId: voterId, metadata: { note: input.note } });
    await recordSecurityEvent({ voterId, type: 'ACCOUNT_UNBLOCKED', severity: 'INFO', ipHash: getIpHash(req.ip), metadata: { adminId: req.user!.id } }, tx);
  });
  sendSuccess(res, { unblocked: true });
});

export const assessments = asyncHandler(async (req: Request, res: Response) => {
  const pagination = paginationSchema.parse(req.query);
  const level = typeof req.query.level === 'string' ? req.query.level : undefined;
  const voterId = typeof req.query.voterId === 'string' ? req.query.voterId : undefined;
  const where: Prisma.RiskAssessmentWhereInput = {
    ...(level ? { level: level as RiskLevel } : {}),
    ...(voterId ? { voterId } : {}),
  };
  const [items, total] = await Promise.all([
    prisma.riskAssessment.findMany({ where, orderBy: { createdAt: 'desc' }, skip: (pagination.page - 1) * pagination.pageSize, take: pagination.pageSize, include: { voter: { select: { id: true, fullName: true, voterId: true } } } }),
    prisma.riskAssessment.count({ where }),
  ]);
  sendSuccess(res, { items, pagination: { page: pagination.page, pageSize: pagination.pageSize, total, totalPages: Math.ceil(total / pagination.pageSize) } });
});
