import { queueAccessMail } from "@/modules/mail/jobs";
import type { Prisma } from "@/generated/prisma/client";

export function audit(tx: Prisma.TransactionClient, action: string, entityId: string, actorId?: string, detail?: Prisma.InputJsonValue) {
  return tx.auditEvent.create({ data: { action, entityId, actorId, detail } });
}

export async function queueAccess(tx: Prisma.TransactionClient, bookingId: string, version: number) {
  const key = "access:" + bookingId + ":" + version;
  await queueAccessMail(tx, bookingId);
  return tx.outboxJob.upsert({ where: { key }, update: {}, create: { key, bookingId, kind: "ACCESS" } });
}
