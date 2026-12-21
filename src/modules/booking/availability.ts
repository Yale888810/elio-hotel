import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { BRANCH_ID, type StayRequest } from "@/modules/catalog/settings";
import { quotedRate, rateFor } from "@/modules/pricing/pricing";
import { BOOKING_HORIZON, DAY, localParts, stayWindow, timeSlots } from "./time";
import type { Prisma } from "@/generated/prisma/client";

export async function staySettings(client: Prisma.TransactionClient, request: StayRequest) {
  const config = await client.stayPackage.findUnique({
    where: { branchId_code: { branchId: BRANCH_ID, code: request.package } },
    include: { branch: true },
  });
  if (!config) throw new Problem("INVALID_INPUT", 422);
  return config;
}

function liveOccupancy(now: Date): Prisma.OccupancyWhereInput {
  return { active: true, OR: [{ kind: { not: "HOLD" } }, { booking: { holdExpiresAt: { gt: now } } }] };
}

type Window = ReturnType<typeof stayWindow>;
type Block = { startAt: Date; blockedTo: Date };

export function overlaps(window: Window, block: Block) {
  return block.startAt < window.blockedTo && block.blockedTo > window.startAt;
}

function nextOpening(request: StayRequest, config: Awaited<ReturnType<typeof staySettings>>, window: Window, blocks: Block[], now: Date) {
  const buffer = config.branch.cleaningBufferMinutes;
  const slots = timeSlots(config);
  const dateStart = new Date(request.date + "T00:00:00+07:00");
  for (let day = 0; day <= 3; day += 1) {
    const { date } = localParts(new Date(dateStart.valueOf() + day * DAY));
    for (const time of slots) {
      if (day === 0 && time <= request.time) continue;
      if (new Date(date + "T" + time + ":00+07:00").valueOf() > now.valueOf() + BOOKING_HORIZON) return null;
      const candidate = stayWindow({ ...request, date, time }, config, buffer, now);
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
  const window = stayWindow(request, config, config.branch.cleaningBufferMinutes, now);
  const rooms = await client.room.findMany({
    where: { branchId: BRANCH_ID, enabled: true },
    orderBy: { code: "asc" },
    include: {
      roomType: { include: { rates: { where: { package: request.package } } } },
      occupancies: {
        where: { ...liveOccupancy(now), startAt: { lt: new Date(window.blockedTo.valueOf() + 4 * DAY) }, blockedTo: { gt: window.startAt } },
        select: { startAt: true, blockedTo: true },
      },
    },
  });
  return {
    serverNow: now.toISOString(),
    startAt: window.startAt.toISOString(),
    endAt: window.endAt.toISOString(),
    rooms: rooms.map(({ id, slug, code, roomType, occupancies }) => {
      const amount = rateFor(roomType.rates, request.package, request.date)?.amount ?? null;
      const isOpen = !occupancies.some((block) => overlaps(window, block));
      return {
        id, slug, code, name: roomType.name, type: roomType.slug, amount,
        available: amount !== null && isOpen,
        nextOpening: isOpen || amount === null ? null : nextOpening(request, config, window, occupancies, now),
      };
    }),
  };
}

export async function getQuote(client: Prisma.TransactionClient, roomId: string, request: StayRequest, now: Date) {
  const config = await staySettings(client, request);
  const window = stayWindow(request, config, config.branch.cleaningBufferMinutes, now);
  const room = await client.room.findFirst({
    where: { id: roomId, branchId: BRANCH_ID, enabled: true },
    include: { roomType: { include: { rates: { where: { package: request.package } } } } },
  });
  if (!room) throw new Problem("NOT_FOUND", 404);
  const occupied = await client.occupancy.findFirst({
    where: { ...liveOccupancy(now), roomId, startAt: { lt: window.blockedTo }, blockedTo: { gt: window.startAt } },
    select: { id: true },
  });
  if (occupied) throw new Problem("ROOM_UNAVAILABLE", 409);
  const rate = quotedRate(room.roomType.rates, request.package, request.date);
  return {
    roomId, roomName: room.roomType.name, roomCode: room.code, package: request.package,
    ...window, amount: rate.amount, currency: "VND" as const,
  };
}
