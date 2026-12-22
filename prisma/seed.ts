import { db } from "@/lib/db";
import { BOOKING_SLOTS, BRANCH_ID } from "@/modules/catalog/settings";

async function seed() {
  const local = process.env.APP_MODE === "local" && process.env.NODE_ENV !== "production";
  const deployment = process.argv.includes("--bootstrap-deployment") && process.env.NODE_ENV === "production"
    && ["staging", "production"].includes(process.env.APP_MODE ?? "") && process.env.BOOKING_OPEN === "false";
  if (!local && !deployment) throw new Error("Bootstrap requires explicit deployment mode with booking closed");
  const client = db();
  await client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtext('elio-catalog-bootstrap'))`;
    await tx.branch.upsert({
      where: { id: BRANCH_ID }, update: {},
      create: { id: BRANCH_ID, name: "Elio Hotel · Cần Thơ", cleaningBufferMinutes: 30 },
    });
    for (const { code, durationMinutes, time } of BOOKING_SLOTS) {
      const [hour, minute] = time.split(":").map(Number);
      const start = hour * 60 + minute;
      await tx.stayPackage.upsert({
        where: { branchId_code: { branchId: BRANCH_ID, code } }, update: {},
        create: { branchId: BRANCH_ID, code, durationMinutes, stepMinutes: 30, firstStartMinute: start, lastStartMinute: start },
      });
    }
    for (const type of [
      { id: "serein", name: "Elio Serein", rooms: ["101"], short: 199_000, full: 349_000 },
      { id: "lumiere", name: "Elio Lumière", rooms: ["201"], short: 249_000, full: 449_000 },
    ]) {
      await tx.roomType.upsert({
        where: { id: type.id }, update: {},
        create: { id: type.id, branchId: BRANCH_ID, slug: type.id, name: type.name },
      });
      for (const code of type.rooms) {
        await tx.room.upsert({
          where: { id: "room-" + code }, update: {},
          create: { id: "room-" + code, branchId: BRANCH_ID, roomTypeId: type.id, code, slug: "elio-" + type.id + "-" + code },
        });
      }
      for (const [packageCode, amount] of [["AFTERNOON", type.short], ["EVENING", type.short], ["OVERNIGHT", type.full]] as const) {
        const base = await tx.rateRule.findFirst({ where: { roomTypeId: type.id, package: packageCode, kind: "BASE" } });
        if (!base) {
          await tx.rateRule.create({
            data: { id: type.id + "-" + packageCode, roomTypeId: type.id, package: packageCode, kind: "BASE", amount },
          });
        }
      }
    }
  });
  console.log("Elio Hotel catalog ready");
}

seed().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => db().$disconnect());
