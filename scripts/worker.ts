import { setTimeout as sleep } from "node:timers/promises";
import { db } from "@/lib/db";
import { expireHolds } from "@/modules/booking/holds";

const stop = new AbortController();
process.once("SIGINT", () => stop.abort());
process.once("SIGTERM", () => stop.abort());

async function run() {
  console.log("Elio hold expiration worker running");
  while (!stop.signal.aborted) {
    try {
      await expireHolds();
    } catch (error) {
      console.error("Hold expiration failed", error instanceof Error ? error.name : typeof error);
    }
    await sleep(15_000, undefined, { signal: stop.signal }).catch(() => undefined);
  }
  await db().$disconnect();
}

void run();
