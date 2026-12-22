import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import { databaseUrl } from "@/lib/env";

const source = new URL(databaseUrl());
if (!["127.0.0.1", "localhost", "[::1]"].includes(source.hostname)) throw new Error("Use this script with the local PostgreSQL cluster.");
const database = decodeURIComponent(source.pathname.slice(1));
if (!/^[a-z][a-z0-9_]*$/.test(database) || database.endsWith("_test")) throw new Error("Expected a local application database.");
const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14);
const directory = join(process.cwd(), ".local", "backups");
const backup = join(directory, "elio-" + stamp + ".dump");
const restore = "elio_restore_" + stamp + "_test";
const bin = process.env.PG_BIN ?? (process.platform === "win32" ? "D:/TOYS/POSTGRES/bin" : "");
const env = {
  ...process.env, PGHOST: source.hostname.replace(/[[\]]/g, ""), PGPORT: source.port || "5432",
  PGUSER: decodeURIComponent(source.username), PGPASSWORD: decodeURIComponent(source.password),
};
function run(name: string, args: string[]) {
  const binary = bin ? join(bin, name + (process.platform === "win32" ? ".exe" : "")) : name;
  const result = spawnSync(binary, args, { env, encoding: "utf8" });
  if (result.error || result.status !== 0) throw new Error(name + " did not complete. Inspect the local PostgreSQL service and privileges.");
  return result.stdout.trim();
}
mkdirSync(directory, { recursive: true });
run("pg_dump", ["--format=custom", "--file=" + backup, "--dbname=" + database]);
run("createdb", [restore]);
run("pg_restore", ["--exit-on-error", "--no-owner", "--no-privileges", "--dbname=" + restore, backup]);
const check = run("psql", ["--no-psqlrc", "--tuples-only", "--no-align", "--dbname=" + restore,
  "--command=SELECT count(*) FROM rooms"]);
if (!/^\d+$/.test(check)) throw new Error("Could not verify the restored catalog.");
console.log("Backup verified: " + backup + " | restored " + check + " rooms into " + restore);
