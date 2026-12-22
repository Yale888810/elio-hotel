import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { liveOccupancy } from "@/modules/booking/availability";
import { DAY, localParts, localStart } from "@/modules/booking/time";
import { BRANCH_ID } from "@/modules/catalog/settings";
import type { Actor } from "./orders";
import { manualAccessProvider } from "./manual-access";

export function selectedDate(value?: string) {
  if (value) {
    try { localStart(value, "00:00"); return value; }
    catch (error) { if (!(error instanceof Problem)) throw error; }
  }
  return localParts(new Date()).date;
}

export async function calendar(actor: Actor, date: string) {
  const now = new Date();
  const from = localStart(date, "00:00");
  const to = new Date(+from + DAY);
  const client = db();
  const tasks = await client.housekeepingTask.findMany({
    where: { booking: { branchId: BRANCH_ID }, OR: [{ status: { not: "READY" } }, { updatedAt: { gte: from, lt: to } }] },
    orderBy: { dueAt: "asc" }, select: { id: true, roomId: true, dueAt: true, status: true, version: true },
  });
  const roomList = await client.room.findMany({
    where: { branchId: BRANCH_ID, enabled: true }, orderBy: { code: "asc" }, select: { id: true, code: true },
  });
  const common = {
    date, now: now.toISOString(), start: from.toISOString(), role: actor.role, roomList,
    tasks: tasks.map((task) => ({ ...task, dueAt: task.dueAt.toISOString() })),
  };
  if (actor.role === "HOUSEKEEPING") return { ...common, rooms: [], exceptions: [], accessMode: null };
  const [rooms, exceptions] = await Promise.all([
    client.room.findMany({
      where: { branchId: BRANCH_ID, enabled: true }, orderBy: { code: "asc" },
      select: { id: true, code: true, occupancies: {
        where: { ...liveOccupancy(now), startAt: { lt: to }, blockedTo: { gt: from } },
        orderBy: { startAt: "asc" }, select: {
          id: true, kind: true, reason: true, startAt: true, endAt: true, blockedTo: true,
          booking: { select: {
            id: true, guestName: true, guestPhone: true, amount: true, status: true, stayStatus: true, version: true, source: true, package: true,
            verification: { select: { createdAt: true } },
            accessGrant: { select: { provider: true, status: true, startsAt: true, endsAt: true } },
            cancellation: { select: { approved: true, refundAmount: true, refundedAt: true, reason: true } },
          } },
        },
      } },
    }),
    client.booking.findMany({
      where: { branchId: BRANCH_ID, OR: [
        { endAt: { lt: now }, status: "PAID", stayStatus: "IN_HOUSE" },
        { cancellation: { OR: [{ decidedAt: null }, { approved: true, refundAmount: { gt: 0 }, refundedAt: null }] } },
      ] }, take: 50,
      select: { id: true, status: true, version: true, room: { select: { code: true } }, stayStatus: true,
        cancellation: { select: { approved: true, refundAmount: true, refundedAt: true, reason: true } } },
    }),
  ]);
  return {
    ...common,
    accessMode: manualAccessProvider(),
    rooms: rooms.map((room) => ({ ...room, occupancies: room.occupancies.map((item) => ({
      ...item, startAt: item.startAt.toISOString(), endAt: item.endAt.toISOString(), blockedTo: item.blockedTo.toISOString(),
    })) })),
    exceptions,
  };
}

export type Calendar = Awaited<ReturnType<typeof calendar>>;
