export function databaseUrl() {
  const value = process.env.DATABASE_URL;
  if (!value) throw new Error("DATABASE_URL is required");
  return value;
}

export function appSecret() {
  const secret = process.env.APP_SECRET;
  if (!secret || !/^[a-f0-9]{64}$/i.test(secret)) {
    throw new Error("APP_SECRET must contain 64 hex characters");
  }
  return Buffer.from(secret, "hex");
}

export function publicUrl() {
  return new URL(process.env.PUBLIC_URL ?? "http://localhost:3000");
}

export function localMockEnabled() {
  const mock = process.env.PAYMENT_PROVIDER === "mock" || process.env.LOCK_PROVIDER === "mock";
  const url = publicUrl();
  const loopback = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (mock && (process.env.NODE_ENV === "production" || process.env.APP_MODE !== "local" || !loopback)) {
    throw new Error("Mock providers are restricted to local development");
  }
  return process.env.PAYMENT_PROVIDER === "mock";
}

export function localPreview() {
  return process.env.NODE_ENV !== "production" && process.env.APP_MODE === "local"
    && ["localhost", "127.0.0.1", "[::1]"].includes(publicUrl().hostname);
}

export function intakeEnabled() {
  if (localPreview()) return true;
  return process.env.BOOKING_OPEN === "true" && publicUrl().protocol === "https:";
}
