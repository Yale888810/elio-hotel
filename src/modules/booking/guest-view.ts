import { db } from "@/lib/db";
import { localMockEnabled } from "@/lib/env";
import { guestAccess } from "@/modules/operations/access";
import { paymentInstructions, sePayConfig } from "@/modules/payments/sepay";
import { bookingSummary, guestBooking } from "./holds";

export async function guestView(booking: Awaited<ReturnType<typeof guestBooking>>) {
  const now = new Date();
  const summary = bookingSummary(booking, now);
  const [access, cancellation, extension, image, receipt] = await Promise.all([
    guestAccess(booking.id, now),
    db().cancellation.findUnique({ where: { bookingId: booking.id }, select: { approved: true, refundAmount: true, refundedAt: true } }),
    db().stayExtension.findFirst({ where: { bookingId: booking.id, status: "HELD", expiresAt: { gt: now } } }),
    db().roomImage.findFirst({ where: { roomId: booking.roomId }, orderBy: [{ cover: "desc" }, { position: "asc" }], select: { id: true } }),
    db().paymentAttempt.findFirst({ where: { bookingId: booking.id }, orderBy: { createdAt: "asc" }, select: { provider: true } }),
  ]);
  return {
    ...summary, roomName: booking.room.roomType.name, roomCode: booking.room.code, roomType: booking.room.roomType.slug,
    image: image ? "/api/room-images/" + image.id : booking.room.roomType.slug === "serein" ? "/images/serein.webp" : booking.room.roomType.slug === "lumiere" ? "/images/lumiere.webp" : null,
    policyVi: booking.policySnapshotVi, policyEn: booking.policySnapshotEn,
    simulatedPayment: receipt?.provider === "mock",
    simulatedWebhook: sePayConfig()?.mode === "test",
    mock: localMockEnabled(), manual: process.env.PAYMENT_PROVIDER === "manual",
    payment: summary.status === "HELD" ? paymentInstructions(booking.paymentCode, booking.amount) : null,
    cancellation: cancellation ? { ...cancellation, refundedAt: cancellation.refundedAt?.toISOString() ?? null } : null,
    access, extension: extension ? {
      id: extension.id, amount: extension.amount, endAt: extension.newEnd.toISOString(), expiresAt: extension.expiresAt.toISOString(),
      payment: paymentInstructions(extension.paymentCode, extension.amount),
    } : null,
  };
}

export type GuestView = Awaited<ReturnType<typeof guestView>>;
