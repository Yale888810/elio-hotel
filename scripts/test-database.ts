import { spawnSync } from "node:child_process";
import pg from "pg";
import { testDatabaseUrl } from "../tests/test-database-url";

async function prepare() {
  const url = new URL(testDatabaseUrl());
  const name = url.pathname.slice(1);
  const adminUrl = new URL(url);
  adminUrl.pathname = "/postgres";
  const client = new pg.Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const result = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (!result.rowCount) await client.query('CREATE DATABASE "' + name + '"');
  } finally {
    await client.end();
  }
  const env = { ...process.env, DATABASE_URL: url.toString(), APP_MODE: "local" };
  for (const args of [["migrate", "deploy"], ["db", "seed"]]) {
    const result = spawnSync(process.execPath, ["node_modules/prisma/build/index.js", ...args], { env, stdio: "inherit" });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error("Test database preparation failed");
  }
}

prepare().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Test database setup failed");
  process.exitCode = 1;
});
