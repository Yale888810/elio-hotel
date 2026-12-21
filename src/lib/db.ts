import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { databaseUrl } from "./env";

const globalDb = globalThis as typeof globalThis & { elioDb?: PrismaClient };

export function db() {
  globalDb.elioDb ??= new PrismaClient({
    adapter: new PrismaPg({ connectionString: databaseUrl(), max: 10, connectionTimeoutMillis: 5000 }),
  });
  return globalDb.elioDb;
}
