import { db } from "@/lib/db";
import { BRANCH_ID } from "./settings";

export function hotelPackages() {
  return db().stayPackage.findMany({ where: { branchId: BRANCH_ID }, orderBy: { code: "asc" } });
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
