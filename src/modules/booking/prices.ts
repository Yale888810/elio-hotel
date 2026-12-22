import type { Prisma } from "@/generated/prisma/client";
import { Problem } from "@/lib/problem";
import { BRANCH_ID, type StayRequest } from "@/modules/catalog/settings";

export function dateKey(date: string) {
  return new Date(date + "T00:00:00.000Z");
}

export async function surchargeFor(tx: Prisma.TransactionClient, date: string) {
  const fee = await tx.dateSurcharge.findUnique({ where: { branchId_date: { branchId: BRANCH_ID, date: dateKey(date) } } });
  return fee?.amount ?? 0;
}

export async function voucherDiscount(
  tx: Prisma.TransactionClient,
  code: string | undefined,
  roomTypeId: string,
  stay: StayRequest,
  amount: number,
  now: Date,
  lock = false,
) {
  if (!code) return 0;
  if (lock) await tx.$queryRaw`SELECT code FROM vouchers WHERE code = ${code} FOR UPDATE`;
  const voucher = await tx.voucher.findUnique({ where: { code } });
  if (!voucher?.enabled || voucher.branchId !== BRANCH_ID || now < voucher.startsAt || now >= voucher.endsAt
    || (voucher.roomTypeId && voucher.roomTypeId !== roomTypeId) || (voucher.package && voucher.package !== stay.package)) {
    throw new Problem("VOUCHER_UNAVAILABLE", 409);
  }
  const used = await tx.voucherUse.count({
    where: {
      code,
      booking: { OR: [
        { status: "HELD", holdExpiresAt: { gt: now } },
        { payments: { some: {} } },
      ] },
    },
  });
  if (used >= voucher.maxUses) throw new Problem("VOUCHER_UNAVAILABLE", 409);
  return Math.min(voucher.amount, amount - 1);
}

export async function claimVoucherSlot(tx: Prisma.TransactionClient, code: string, now: Date) {
  // The quote transaction already holds the voucher row lock. Historical redemptions
  // with a payment keep their slot, including after cancellation or refund.
  await tx.$executeRaw`
    UPDATE voucher_uses AS use SET slot = NULL
    FROM bookings AS booking
    WHERE use."bookingId" = booking.id AND use.code = ${code} AND use.slot IS NOT NULL
      AND (booking.status <> 'HELD' OR booking."holdExpiresAt" <= ${now})
      AND NOT EXISTS (SELECT 1 FROM payment_attempts WHERE booking_id = booking.id)
  `;
  const [candidate] = await tx.$queryRaw<{ slot: number }[]>`
    SELECT candidate.slot FROM vouchers
    CROSS JOIN LATERAL generate_series(1, vouchers."maxUses") AS candidate(slot)
    WHERE vouchers.code = ${code}
      AND NOT EXISTS (SELECT 1 FROM voucher_uses WHERE code = ${code} AND slot = candidate.slot)
    ORDER BY candidate.slot LIMIT 1
  `;
  if (!candidate) throw new Problem("VOUCHER_UNAVAILABLE", 409);
  return candidate.slot;
}
