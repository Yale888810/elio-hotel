export function testDatabaseUrl() {
  const dev = process.env.DATABASE_URL;
  if (!dev) throw new Error("Configure DATABASE_URL before running tests");
  const local = new URL(dev);
  const derived = new URL(local);
  derived.pathname = "/elio_test";
  const value = new URL(process.env.ELIO_TEST_DATABASE_URL || derived);
  if (!["127.0.0.1", "localhost", "[::1]"].includes(value.hostname) || !/^\/[a-z][a-z0-9_]*_test$/.test(value.pathname)
    || value.pathname === local.pathname) {
    throw new Error("Tests require a separate local PostgreSQL database with a name ending in _test");
  }
  return value.toString();
}
