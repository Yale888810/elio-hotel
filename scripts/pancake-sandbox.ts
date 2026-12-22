import { randomBytes, randomUUID } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { testDatabaseUrl } from "../tests/test-database-url";
import { sandboxCredit, sandboxProvider, sandboxRecipient } from "@/modules/payments/pancake-sandbox";

const directory = join(process.cwd(), ".local");
const tokenPath = join(directory, "pancake-preview-token");
const origin = "http://localhost:3106";

async function preview() {
  const dev = process.env.DATABASE_URL;
  if (!dev) throw new Error("Configure the local PostgreSQL DATABASE_URL first.");
  const target = new URL(dev);
  target.pathname = "/elio_pancake_preview_test";
  process.env.ELIO_TEST_DATABASE_URL = target.href;
  const testUrl = testDatabaseUrl();
  const prepared = spawnSync(process.execPath, [
    "--env-file=.env", "--import", "tsx", "scripts/test-database.ts",
  ], { stdio: "inherit" });
  if (prepared.error || prepared.status !== 0) throw new Error("Could not prepare the Pancake test database.");
  await mkdir(directory, { recursive: true });
  try {
    await writeFile(tokenPath, randomBytes(32).toString("hex"), { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (!(error instanceof Error) || !("code" in error) || error.code !== "EEXIST") throw error;
  }
  const token = await readFile(tokenPath, "utf8");
  if (!/^[a-f0-9]{64}$/i.test(token)) throw new Error("Invalid preview token in .local.");
  const env = { ...process.env, APP_MODE: "local", ELIO_PANCAKE_PREVIEW_DIST: "1", PUBLIC_URL: origin, DATABASE_URL: testUrl,
    PAYMENT_PROVIDER: sandboxProvider, LOCK_PROVIDER: "disabled", BOOKING_OPEN: "false",
    PANCAKE_SANDBOX_SECRET: token, PANCAKE_API_KEY: "", PANCAKE_SHOP_ID: "", PANCAKE_WEBHOOK_SECRET: "",
    GOOGLE_CLIENT_ID: "", GOOGLE_CLIENT_SECRET: "", IMAGE_VOLUME: ".local/pancake-preview-uploads" };
  const child = spawn(process.execPath, [
    "node_modules/next/dist/bin/next", "dev", "--hostname", "127.0.0.1", "--port", "3106",
  ], { stdio: "inherit", windowsHide: true, env });
  const worker = spawn(process.execPath, ["--import", "tsx", "scripts/worker.ts"], { stdio: "inherit", windowsHide: true, env });
  let stopping = false;
  function stop(code: number) {
    if (stopping) return;
    stopping = true;
    process.exitCode = code;
    child.kill();
    worker.kill();
  }
  child.once("error", () => { console.error("Could not start the preview server."); stop(1); });
  worker.once("error", () => { console.error("Could not start the preview worker."); stop(1); });
  child.once("exit", (code) => stop(code ?? 1));
  worker.once("exit", (code) => stop(code ?? 1));
  for (const signal of ["SIGINT", "SIGTERM"] as const) process.once(signal, () => stop(0));
}

async function receive(reference: string, value: string) {
  if (!/^ELIO[A-F0-9]{16}$/.test(reference) || !/^\d+$/.test(value)) {
    throw new Error("Usage: npm.cmd run pancake:receive -- BOOKING_REFERENCE AMOUNT_IN_VND");
  }
  const token = await readFile(tokenPath, "utf8");
  const credit = sandboxCredit.parse({
    transaction: randomUUID(), recipient: sandboxRecipient, direction: "credit",
    reference, amount: Number(value), occurredAt: new Date().toISOString(), currency: "VND",
  });
  const result = await fetch(origin + "/api/payments/pancake/sandbox", {
    method: "POST", headers: { "Content-Type": "application/json", "X-Elio-Sandbox": token },
    body: JSON.stringify(credit), redirect: "error", signal: AbortSignal.timeout(10000),
  });
  if (!result.ok) throw new Error("Local preview rejected the test notice with HTTP " + result.status + ".");
  const { status } = await result.json() as { status: string };
  if (status === "APPLIED") console.log("Test payment received. The open checkout will update automatically.");
  else { console.error("Test notice filed for review. Check the reference, total and hold deadline."); process.exitCode = 1; }
}

void (async () => {
  const [task, reference = "", value = ""] = process.argv.slice(2);
  if (task === "preview") await preview();
  else if (task === "receive") await receive(reference, value);
  else throw new Error("Choose preview or receive.");
})().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Pancake preview failed.");
  process.exitCode = 1;
});
