import type { Request, Response } from 'express';
import { prisma } from '../config/database.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { sendSuccess } from '../utils/response.js';
import { faceAttemptListSchema } from '../validators/face.js';

export const attempts = asyncHandler(async (req: Request, res: Response) => {
  const input = faceAttemptListSchema.parse(req.query);
  const voterWhere = input.voter
    ? { voter: { OR: [{ fullName: { contains: input.voter, mode: 'insensitive' as const } }, { voterId: { contains: input.voter, mode: 'insensitive' as const } }, { email: { contains: input.voter, mode: 'insensitive' as const } }] } }
    : {};
  const where = {
    ...(input.kind ? { kind: input.kind } : {}),
    ...(input.outcome ? { outcome: input.outcome } : {}),
    ...voterWhere,
  };
  const [items, total] = await Promise.all([
    prisma.faceAttempt.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (input.page - 1) * input.pageSize,
      take: input.pageSize,
      include: {
        voter: { select: { id: true, fullName: true, voterId: true } },
        matchedVoter: { select: { id: true, voterId: true } },
      },
    }),
    prisma.faceAttempt.count({ where }),
  ]);
  sendSuccess(res, {
    items,
    pagination: { page: input.page, pageSize: input.pageSize, total, totalPages: Math.ceil(total / input.pageSize) },
  });
});
