import { writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { db } from "@/lib/db";
import { processAccessJob } from "@/modules/operations/access";
import { processBookingMail } from "@/modules/mail/booking-mail";
import { expireHolds } from "@/modules/booking/holds";
import { pancakeMode, syncPancakePayments } from "@/modules/payments/pancake-checkout";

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
}

async function payments() {
  if (!pancakeMode()) return;
  while (!stop.signal.aborted) {
    try {
      await syncPancakePayments();
    } catch (error) {
      const code = error instanceof Error && /^POS_[A-Z\d_]+$/.test(error.message) ? error.message : "PANCAKE_SYNC_FAILED";
      console.error(code);
    }
    await sleep(5000, undefined, { signal: stop.signal }).catch(() => undefined);
  }
}

void Promise.all([run(), payments()]).finally(() => db().$disconnect());
