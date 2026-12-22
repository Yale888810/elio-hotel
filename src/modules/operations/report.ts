import type { Actor } from "@/modules/operations/orders";
import { requireRole } from "@/modules/operations/orders";
import { db } from "@/lib/db";
import { BRANCH_ID } from "@/modules/catalog/settings";
import { localParts, localStart, MINUTE } from "@/modules/booking/time";

export async function report(actor: Actor, date: string, period: "day" | "month" | "year") {
  requireRole(actor, ["OWNER"]);
  const startDate = period === "day" ? date : period === "month" ? date.slice(0, 7) + "-01" : date.slice(0, 4) + "-01-01";
  const from = localStart(startDate, "00:00");
  const next = new Date(startDate + "T00:00:00Z");
  if (period === "day") next.setUTCDate(next.getUTCDate() + 1);
  else if (period === "month") next.setUTCMonth(next.getUTCMonth() + 1);
  else next.setUTCFullYear(next.getUTCFullYear() + 1);
  const to = localStart(next.toISOString().slice(0, 10), "00:00");
  const now = new Date();
  const client = db();
  const paid = { some: { provider: { not: "mock" } }, none: { provider: "mock" } };
  const [receipts, refunds, holds, rooms, sold, blocked, testing] = await Promise.all([
    client.paymentAttempt.groupBy({ by: ["provider"], where: { booking: { branchId: BRANCH_ID, environment: "LIVE" }, createdAt: { gte: from, lt: to } }, _sum: { amount: true } }),
    client.cancellation.aggregate({ where: { booking: { branchId: BRANCH_ID, environment: "LIVE", payments: paid }, refundedAt: { gte: from, lt: to } }, _sum: { refundAmount: true } }),
    client.booking.count({ where: { branchId: BRANCH_ID, environment: "LIVE", status: "HELD", createdAt: { gte: from, lt: to }, holdExpiresAt: { gt: now } } }),
    client.room.count({ where: { branchId: BRANCH_ID, enabled: true } }),
    client.occupancy.findMany({
      where: { room: { branchId: BRANCH_ID, enabled: true }, active: true, kind: "BOOKING", startAt: { lt: to }, endAt: { gt: from }, booking: { environment: "LIVE", payments: paid } },
      select: { startAt: true, endAt: true },
    }),
    client.occupancy.findMany({
      where: { room: { branchId: BRANCH_ID, enabled: true }, active: true, kind: "MAINTENANCE", startAt: { lt: to }, endAt: { gt: from } },
      select: { startAt: true, endAt: true },
    }),
    client.paymentAttempt.aggregate({ where: { booking: { branchId: BRANCH_ID, environment: "TEST" }, createdAt: { gte: from, lt: to } }, _sum: { amount: true } }),
  ]);
  const minutes = (items: { startAt: Date; endAt: Date }[]) => items.reduce(
    (sum, item) => sum + (Math.min(+to, +item.endAt) - Math.max(+from, +item.startAt)) / MINUTE, 0,
  );
  const saleable = Math.max(0, rooms * (+to - +from) / MINUTE - minutes(blocked));
  const collected = receipts.filter((item) => item.provider !== "mock").reduce((sum, item) => sum + (item._sum.amount ?? 0), 0);
  const refunded = refunds._sum.refundAmount ?? 0;
  return {
    period, start: startDate, endExclusive: localParts(to).date, collected, refunded, net: collected - refunded, holds,
    mockCollected: testing._sum.amount ?? 0,
    occupancy: saleable ? Math.round(1000 * minutes(sold) / saleable) / 10 : null,
    saleableMinutes: Math.round(saleable),
  };
}
