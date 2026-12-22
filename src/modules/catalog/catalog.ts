import { db } from "@/lib/db";
import { BOOKING_SLOTS, BRANCH_ID } from "./settings";

export async function hotelPackages() {
  const rows = await db().stayPackage.findMany({ where: { branchId: BRANCH_ID, code: { in: BOOKING_SLOTS.map((slot) => slot.code) } } });
  return BOOKING_SLOTS.flatMap((slot) => rows.filter((row) => row.code === slot.code));
}

export function roomTypes() {
  return db().roomType.findMany({
    where: { branchId: BRANCH_ID, rooms: { some: { enabled: true } } },
    include: { rates: { where: { kind: "BASE" } } },
    orderBy: { slug: "desc" },
  });
}

export function roomBySlug(slug: string) {
  return db().room.findFirst({
    where: { branchId: BRANCH_ID, enabled: true, slug },
    include: { images: { orderBy: [{ cover: "desc" }, { position: "asc" }] }, roomType: { include: { rates: { where: { kind: "BASE" } } } } },
  });
}

export async function homeRooms() {
  const rooms = await db().room.findMany({
    where: { branchId: BRANCH_ID, enabled: true },
    orderBy: [{ roomTypeId: "asc" }, { code: "asc" }],
    select: {
      id: true, slug: true,
      roomType: { select: { name: true, slug: true, amenitiesVi: true, amenitiesEn: true } },
      images: { take: 1, orderBy: [{ cover: "desc" }, { position: "asc" }], select: { id: true } },
    },
  });
  return rooms.map(({ id, slug, roomType, images }) => ({
    id, slug, name: roomType.name, type: roomType.slug, imageId: images[0]?.id ?? null,
    amenitiesVi: roomType.amenitiesVi, amenitiesEn: roomType.amenitiesEn,
  }));
}

export type HomeRoom = Awaited<ReturnType<typeof homeRooms>>[number];
