import type { Prisma, PrismaClient } from '@prisma/client';

export type AuditTx = Omit<PrismaClient, '$connect' | '$disconnect' | '$on' | '$transaction' | '$extends'> | Prisma.TransactionClient;

export async function logAdminAction(
  tx: Prisma.TransactionClient,
  input: {
    adminId: string;
    action: string;
    entityType: string;
    entityId?: string;
    electionId?: string;
    metadata?: Prisma.JsonObject;
  },
): Promise<void> {
  await tx.adminAuditLog.create({
    data: {
      adminId: input.adminId,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      electionId: input.electionId,
      metadata: input.metadata,
    },
  });
}
