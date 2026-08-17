import { prisma } from "@/lib/prisma";

/**
 * Records every sensitive admin action. This is what makes it impossible for
 * an admin to silently mark a payment as successful, suspend a user, etc.
 * without a permanent, attributable record.
 */
export async function recordAuditLog(params: {
  adminId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}) {
  return prisma.auditLog.create({
    data: {
      adminId: params.adminId,
      action: params.action,
      targetType: params.targetType,
      targetId: params.targetId,
      metadata: params.metadata as any,
    },
  });
}
