import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { db } from "@/lib/db";
import { processAccessJob } from "@/modules/operations/access";
import { processBookingMail } from "@/modules/mail/booking-mail";
import { expireHolds } from "@/modules/booking/holds";

const stop = new AbortController();
process.once("SIGINT", () => stop.abort());
process.once("SIGTERM", () => stop.abort());

async function run() {
  console.log("Elio hold expiration worker running");
  while (!stop.signal.aborted) {
    try {
      await expireHolds();
      for (let index = 0; index < 20 && await processAccessJob(); index++) { /* bounded work per tick */ }
      for (let index = 0; index < 20 && await processBookingMail(); index++) { /* bounded emails per tick */ }
      if (process.env.WORKER_HEARTBEAT) await writeFile(process.env.WORKER_HEARTBEAT, new Date().toISOString());
      await db().localMail.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await db().customerSession.deleteMany({ where: { expiresAt: { lte: new Date() } } });
    } catch (error) {
      console.error("Hold expiration failed", error instanceof Error ? error.name : typeof error);
    }
    await sleep(15_000, undefined, { signal: stop.signal }).catch(() => undefined);
  }
  await db().$disconnect();
}

void run();
