import type { Prisma } from "@/generated/prisma/client";

export const bookingMailKinds = ["MAIL_HELD", "MAIL_PAID", "MAIL_ACCESS"] as const;

export async function queueBookingMail(tx: Prisma.TransactionClient, booking: { id: string; guestEmail: string | null }, kind: "MAIL_HELD" | "MAIL_PAID") {
  if (!booking.guestEmail) return;
  const key = kind + ":" + booking.id;
  await tx.outboxJob.upsert({ where: { key }, update: {}, create: { key, kind, bookingId: booking.id } });
}

export async function queueAccessMail(tx: Prisma.TransactionClient, bookingId: string) {
  const booking = await tx.booking.findUnique({ where: { id: bookingId }, select: {
    guestEmail: true, status: true, verification: true, accessGrant: true,
  } });
  const grant = booking?.accessGrant;
  if (!booking?.guestEmail || booking.status !== "PAID" || !booking.verification || grant?.status !== "ACTIVE") return;
  const kind = "MAIL_ACCESS";
  const key = kind + ":" + bookingId + ":" + grant.updatedAt.toISOString();
  await tx.outboxJob.upsert({ where: { key }, update: {}, create: { key, kind, bookingId, dueAt: grant.startsAt } });
}
