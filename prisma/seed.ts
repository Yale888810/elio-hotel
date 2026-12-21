import { db } from "@/lib/db";
import { BRANCH_ID } from "@/modules/catalog/settings";

async function seed() {
  if (process.env.APP_MODE !== "local" || process.env.NODE_ENV === "production") throw new Error("Seed is local only");
  const client = db();
  await client.$transaction(async (tx) => {
    await tx.branch.upsert({
      where: { id: BRANCH_ID }, update: {},
      create: { id: BRANCH_ID, name: "Elio Hotel · Cần Thơ", cleaningBufferMinutes: 30 },
    });
    for (const [code, durationMinutes] of [["SHORT", 300], ["FULL", 1440]] as const) {
      await tx.stayPackage.upsert({
        where: { branchId_code: { branchId: BRANCH_ID, code } }, update: {},
        create: { branchId: BRANCH_ID, code, durationMinutes, stepMinutes: 30, firstStartMinute: 0, lastStartMinute: 1410 },
      });
    }
    for (const type of [
      { id: "serein", name: "Elio Serein", rooms: ["101", "102", "103"], short: 275_000, full: 550_000 },
      { id: "lumiere", name: "Elio Lumière", rooms: ["201", "202"], short: 325_000, full: 650_000 },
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
      for (const [packageCode, amount] of [["SHORT", type.short], ["FULL", type.full]] as const) {
        const base = await tx.rateRule.findFirst({ where: { roomTypeId: type.id, package: packageCode, kind: "BASE" } });
        if (!base) {
          await tx.rateRule.create({
            data: { id: type.id + "-" + packageCode, roomTypeId: type.id, package: packageCode, kind: "BASE", amount },
          });
        }
      }
    }
  });
  console.log("Elio Hotel dev catalog ready");
}

seed().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
}).finally(() => db().$disconnect());
