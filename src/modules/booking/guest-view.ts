import { db } from "@/lib/db";
import { localMockEnabled } from "@/lib/env";
import { guestAccess } from "@/modules/operations/access";
import { paymentInstructions, sePayConfig } from "@/modules/payments/sepay";
import { pancakeSandbox, sandboxInstructions, sandboxProvider } from "@/modules/payments/pancake-sandbox";
import { pancakeCheckoutAvailable } from "@/modules/payments/pancake-checkout";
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
  const sandbox = Boolean(pancakeSandbox() && booking.environment === "TEST");
  const pancake = summary.status === "HELD" && pancakeCheckoutAvailable(booking);
  const pos = pancake ? await db().pancakeOrder.findUnique({
    where: { bookingId: booking.id }, select: { paymentLink: true },
  }) : null;
  const payment = summary.status !== "HELD" ? null : sandbox ? await sandboxInstructions(booking)
    : paymentInstructions(booking.paymentCode, booking.amount);
  return {
    ...summary, roomName: booking.room.roomType.name, roomCode: booking.room.code, roomType: booking.room.roomType.slug,
    image: image ? "/api/room-images/" + image.id : booking.room.roomType.slug === "serein" ? "/images/serein.webp" : booking.room.roomType.slug === "lumiere" ? "/images/lumiere.webp" : null,
    policyVi: booking.policySnapshotVi, policyEn: booking.policySnapshotEn,
    simulatedPayment: receipt?.provider === "mock" || receipt?.provider === sandboxProvider,
    pancakeSandbox: sandbox,
    pancake: pancake ? { link: pos?.paymentLink ?? null, rehearsal: booking.environment === "TEST" } : null,
    simulatedWebhook: sePayConfig()?.mode === "test",
    mock: localMockEnabled(), manual: process.env.PAYMENT_PROVIDER === "manual",
    payment,
    cancellation: cancellation ? { ...cancellation, refundedAt: cancellation.refundedAt?.toISOString() ?? null } : null,
    access, extension: extension ? {
      id: extension.id, amount: extension.amount, endAt: extension.newEnd.toISOString(), expiresAt: extension.expiresAt.toISOString(),
      payment: paymentInstructions(extension.paymentCode, extension.amount),
    } : null,
  };
}

export type GuestView = Awaited<ReturnType<typeof guestView>>;
