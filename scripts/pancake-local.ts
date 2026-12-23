import { spawn, spawnSync } from "node:child_process";
import { localPreview } from "@/lib/env";
import { db } from "@/lib/db";
import { DAY, localParts } from "@/modules/booking/time";
import { testDatabaseUrl } from "../tests/test-database-url";

async function main() {
  if (!localPreview() || !process.env.DATABASE_URL) throw new Error("Local development required");
  const target = new URL(process.env.DATABASE_URL);
  target.pathname = "/elio_pancake_dynamic_test";
  process.env.ELIO_TEST_DATABASE_URL = target.href;
  const testUrl = testDatabaseUrl();
  const environment: NodeJS.ProcessEnv = {
    ...process.env, DATABASE_URL: testUrl, PUBLIC_URL: "http://localhost:3107", ELIO_PANCAKE_DYNAMIC_DIST: "1",
    PAYMENT_PROVIDER: "pancake-test", LOCK_PROVIDER: "disabled", BOOKING_OPEN: "false",
    GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "",
    PANCAKE_WEBHOOK_SECRET: "", IMAGE_VOLUME: ".local/pancake-dynamic-uploads",
  };
  if (!environment.PANCAKE_WAREHOUSE_ID || !environment.PANCAKE_PARTNER_CODE) throw new Error("Configure the POS warehouse and receiver in the local environment");
  const setup = spawnSync(process.execPath, ["--import", "tsx", "scripts/test-database.ts"], { stdio: "inherit" });
  if (setup.status !== 0) throw new Error("Could not prepare the Pancake test database");
  process.env.DATABASE_URL = testUrl;
  const date = localParts(new Date(Date.now() + 2 * DAY)).date;
  const client = db();
  const { roomTypeId } = await client.room.findUniqueOrThrow({ where: { id: "room-101" } });
  const id = "pancake-dynamic-" + date;
  await client.rateRule.upsert({
    where: { id }, update: {}, create: {
      id, roomTypeId, kind: "DATE", date: new Date(date + "T00:00:00Z"), package: "AFTERNOON", amount: 2000,
    },
  });
  await client.$disconnect();
  console.log("Techcombank 2.000đ fixture: " + date + ", room-101, 14:00–17:00.");
  const server = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", "3107",
  ], { env: environment, stdio: "inherit", windowsHide: true });
  const worker = spawn(process.execPath, ["--import", "tsx", "scripts/worker.ts"], {
    env: environment, stdio: "inherit", windowsHide: true,
  });
  let stopping = false;
  function stop(code: number) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    server.kill();
    worker.kill();
  }
  for (const child of [server, worker]) {
    child.once("exit", (code) => stop(code ?? 1));
    child.once("error", () => stop(1));
  }
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop(0));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.name + ": " + error.message.split("\n")[0] : "Pancake local startup failed");
  process.exitCode = 1;
});
