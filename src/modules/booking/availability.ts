import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { bookingOption, comboDiscount, BRANCH_ID, BOOKING_SLOTS, type StayRequest } from "@/modules/catalog/settings";
import { surchargeFor, voucherDiscount } from "./prices";
import { quotedRate, rateFor } from "@/modules/pricing/pricing";
import { BOOKING_HORIZON, DAY, localParts, stayWindow, timeSlots } from "./time";
import type { Prisma } from "@/generated/prisma/client";

export async function staySettings(client: Prisma.TransactionClient, request: StayRequest) {
  const option = bookingOption(request.package);
  if (!option) throw new Problem("INVALID_START", 422);
  const config = await client.stayPackage.findUnique({
    where: { branchId_code: { branchId: BRANCH_ID, code: option.slots[0] } },
    include: { branch: true },
  });
  if (!config) throw new Problem("INVALID_INPUT", 422);
  return { ...config, code: option.code, durationMinutes: option.durationMinutes, option };
}

export function liveOccupancy(now: Date): Prisma.OccupancyWhereInput {
  return { active: true, OR: [
    { kind: { in: ["BOOKING", "MAINTENANCE"] } },
    { kind: "HOLD", booking: { holdExpiresAt: { gt: now } } },
    { kind: "EXTENSION", extension: { expiresAt: { gt: now } } },
  ] };
}

type Window = ReturnType<typeof stayWindow>;
type Block = { startAt: Date; blockedTo: Date };

export function overlaps(window: Window, block: Block) {
  return block.startAt < window.blockedTo && block.blockedTo > window.startAt;
}

function nextOpening(request: StayRequest, config: Awaited<ReturnType<typeof staySettings>>, window: Window, blocks: Block[], now: Date) {
  const buffer = config.branch.cleaningBufferMinutes;
  const horizon = Math.min(config.branch.horizonDays * DAY, BOOKING_HORIZON);
  const slots = timeSlots(config);
  const dateStart = new Date(request.date + "T00:00:00+07:00");
  for (let day = 0; day <= 3; day += 1) {
    const { date } = localParts(new Date(dateStart.valueOf() + day * DAY));
    for (const time of slots) {
      if (day === 0 && time <= request.time) continue;
      if (new Date(date + "T" + time + ":00+07:00").valueOf() > now.valueOf() + horizon) return null;
      const candidate = stayWindow({ ...request, date, time }, config, buffer, now, horizon);
      if (candidate.startAt > window.startAt && !blocks.some((block) => overlaps(candidate, block))) {
        return { date, time, startAt: candidate.startAt.toISOString() };
      }
    }
  }
  return null;
}

export async function availability(request: StayRequest, now = new Date()) {
  const client = db();
  const config = await staySettings(client, request);
  const window = stayWindow(request, config, config.branch.cleaningBufferMinutes, now, config.branch.horizonDays * DAY);
  const extra = await surchargeFor(client, request.date);
  const rooms = await client.room.findMany({
    where: { branchId: BRANCH_ID, enabled: true },
    orderBy: { code: "asc" },
    include: {
      roomType: { include: { rates: { where: { package: { in: [...config.option.slots] } } } } },
      bookings: { where: { status: "PAID", stayStatus: "IN_HOUSE", endAt: { lte: now } }, select: { id: true } },
      images: { take: 1, orderBy: [{ cover: "desc" }, { position: "asc" }], select: { id: true } },
      occupancies: {
        where: { ...liveOccupancy(now), startAt: { lt: new Date(window.blockedTo.valueOf() + 4 * DAY) }, blockedTo: { gt: window.startAt } },
        select: { startAt: true, blockedTo: true },
      },
    },
  });
  const overdue = await client.housekeepingTask.findMany({ where: { status: { not: "READY" }, dueAt: { lte: now } }, select: { roomId: true } });
  const unready = new Set(overdue.map((item) => item.roomId));
  return {
    serverNow: now.toISOString(),
    startAt: window.startAt.toISOString(),
    endAt: window.endAt.toISOString(),
    rooms: rooms.map(({ id, slug, code, roomType, occupancies, bookings, images }) => {
      const rates = config.option.slots.map((code) => rateFor(roomType.rates, code, request.date));
      const baseAmount = rates.every(Boolean) ? rates.reduce((sum, rate) => sum + (rate?.amount ?? 0), 0) : null;
      const surcharge = extra * config.option.slots.length;
      const gross = baseAmount === null ? null : baseAmount + surcharge;
      const discount = gross === null ? 0 : comboDiscount(request.package, gross);
      const amount = gross === null ? null : gross - discount;
      const locked = bookings.length > 0 || unready.has(id);
      const isOpen = !occupancies.some((block) => overlaps(window, block));
      return {
        id, slug, code, name: roomType.name, type: roomType.slug, amount,
        baseAmount, surcharge, discount,
        imageId: images[0]?.id ?? null, amenitiesVi: roomType.amenitiesVi, amenitiesEn: roomType.amenitiesEn,
        available: amount !== null && isOpen && !locked,
        nextOpening: locked || isOpen || amount === null ? null : nextOpening(request, config, window, occupancies, now),
      };
    }),
  };
}

export async function getQuote(client: Prisma.TransactionClient, roomId: string, request: StayRequest, now: Date, voucher?: string, lockVoucher = false) {
  const config = await staySettings(client, request);
  const window = stayWindow(request, config, config.branch.cleaningBufferMinutes, now, config.branch.horizonDays * DAY);
  const room = await client.room.findFirst({
    where: { id: roomId, branchId: BRANCH_ID, enabled: true },
    include: { roomType: { include: { rates: { where: { package: { in: [...config.option.slots] } } } } } },
  });
  if (!room) throw new Problem("NOT_FOUND", 404);
  const occupied = await client.occupancy.findFirst({
    where: { ...liveOccupancy(now), roomId, startAt: { lt: window.blockedTo }, blockedTo: { gt: window.startAt } },
    select: { id: true },
  });
  const [overstay, cleaning] = await Promise.all([
    client.booking.findFirst({ where: { roomId, stayStatus: "IN_HOUSE", status: "PAID", endAt: { lte: now } }, select: { id: true } }),
    client.housekeepingTask.findFirst({ where: { roomId, status: { not: "READY" }, dueAt: { lte: now } }, select: { id: true } }),
  ]);
  if (occupied || overstay || cleaning) throw new Problem("ROOM_UNAVAILABLE", 409);
  const baseAmount = config.option.slots.reduce((sum, code) => sum + quotedRate(room.roomType.rates, code, request.date).amount, 0);
  const surcharge = await surchargeFor(client, request.date) * config.option.slots.length;
  const gross = baseAmount + surcharge;
  if (voucher && config.option.slots.length > 1) throw new Problem("VOUCHER_UNAVAILABLE", 409);
  const discount = comboDiscount(request.package, gross) ||
    await voucherDiscount(client, voucher, room.roomTypeId, request, gross, now, lockVoucher);
  return {
    roomId, roomName: room.roomType.name, roomCode: room.code, package: request.package,
    ...window, baseAmount, surcharge, discount, amount: gross - discount,
    policyVersion: "hotel-" + config.branch.policyRevision, policyVi: config.branch.policyVi, policyEn: config.branch.policyEn, currency: "VND" as const,
  };
}

export async function bookingSchedule(date: string, now = new Date()) {
  const slots = await Promise.all(BOOKING_SLOTS.map(async ({ code, time }) => {
    try {
      const schedule = await availability({ date, time, package: code }, now);
      return { code, rooms: schedule.rooms.map(({ id, available, amount }) => ({ id, available, amount })) };
    } catch (error) {
      if (error instanceof Problem && error.code === "INVALID_START") return { code, rooms: null };
      throw error;
    }
  }));
  return { date, slots };
}

export type BookingSchedule = Awaited<ReturnType<typeof bookingSchedule>>;
