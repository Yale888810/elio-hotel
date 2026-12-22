ALTER TABLE "branches"
  ADD COLUMN "contactFacebook" TEXT,
  ADD COLUMN "contactMessenger" TEXT,
  ADD COLUMN "contactZalo" TEXT,
  ADD COLUMN "contactAddress" TEXT,
  ADD COLUMN "contactMaps" TEXT;

CREATE TABLE "customers" (
  "id" UUID NOT NULL,
  "googleSub" TEXT NOT NULL,
  "email" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "phone" TEXT,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "customers_googleSub_key" ON "customers"("googleSub");

CREATE TABLE "customer_sessions" (
  "tokenHash" TEXT NOT NULL,
  "customerId" UUID NOT NULL,
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "customer_sessions_pkey" PRIMARY KEY ("tokenHash"),
  CONSTRAINT "customer_sessions_customerId_fkey" FOREIGN KEY ("customerId")
    REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "customer_sessions_expiresAt_idx" ON "customer_sessions"("expiresAt");

ALTER TABLE "bookings" ADD COLUMN "customerId" UUID;
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_customerId_fkey" FOREIGN KEY ("customerId")
  REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
CREATE INDEX "bookings_customerId_createdAt_idx" ON "bookings"("customerId", "createdAt");

ALTER TYPE "GrantStatus" ADD VALUE 'REVOCATION_PENDING';
ALTER TABLE "access_grants" ADD COLUMN "roomId" TEXT, ADD COLUMN "recordedBy" UUID;
UPDATE "access_grants" AS grant_row SET "roomId" = booking."room_id"
  FROM "bookings" AS booking WHERE grant_row."bookingId" = booking."id";

CREATE TABLE "door_code_uses" (
  "fingerprint" TEXT NOT NULL,
  "bookingId" UUID NOT NULL,
  "roomId" TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "door_code_uses_pkey" PRIMARY KEY ("fingerprint")
);
CREATE INDEX "door_code_uses_bookingId_idx" ON "door_code_uses"("bookingId");
