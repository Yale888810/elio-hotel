-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateEnum
CREATE TYPE "PackageCode" AS ENUM ('SHORT', 'FULL');

-- CreateEnum
CREATE TYPE "RateKind" AS ENUM ('BASE', 'WEEKEND', 'DATE');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('HELD', 'PAID', 'EXPIRED');

-- CreateEnum
CREATE TYPE "OccupancyKind" AS ENUM ('HOLD', 'BOOKING', 'MAINTENANCE');

-- CreateEnum
CREATE TYPE "StaffRole" AS ENUM ('OWNER', 'MANAGER', 'HOUSEKEEPING');

-- CreateTable
CREATE TABLE "branches" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
    "cleaningBufferMinutes" INTEGER NOT NULL,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stay_packages" (
    "branch_id" TEXT NOT NULL,
    "code" "PackageCode" NOT NULL,
    "durationMinutes" INTEGER NOT NULL,
    "stepMinutes" INTEGER NOT NULL,
    "firstStartMinute" INTEGER NOT NULL,
    "lastStartMinute" INTEGER NOT NULL,

    CONSTRAINT "stay_packages_pkey" PRIMARY KEY ("branch_id","code")
);

-- CreateTable
CREATE TABLE "room_types" (
    "id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,

    CONSTRAINT "room_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" TEXT NOT NULL,
    "branch_id" TEXT NOT NULL,
    "room_type_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "room_images" (
    "id" UUID NOT NULL,
    "room_id" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "cover" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "room_images_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rate_rules" (
    "id" TEXT NOT NULL,
    "room_type_id" TEXT NOT NULL,
    "package" "PackageCode" NOT NULL,
    "kind" "RateKind" NOT NULL,
    "date" DATE,
    "amount" INTEGER NOT NULL,

    CONSTRAINT "rate_rules_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bookings" (
    "id" UUID NOT NULL,
    "branch_id" TEXT NOT NULL,
    "room_id" TEXT NOT NULL,
    "package" "PackageCode" NOT NULL,
    "startAt" TIMESTAMPTZ(3) NOT NULL,
    "endAt" TIMESTAMPTZ(3) NOT NULL,
    "amount" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'VND',
    "status" "BookingStatus" NOT NULL DEFAULT 'HELD',
    "holdExpiresAt" TIMESTAMPTZ(3) NOT NULL,
    "guestName" TEXT NOT NULL,
    "guestPhone" TEXT NOT NULL,
    "policyVersion" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'WEB',
    "idempotencyKey" UUID NOT NULL,
    "requestHash" TEXT NOT NULL,
    "guestTokenHash" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bookings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "occupancies" (
    "id" UUID NOT NULL,
    "room_id" TEXT NOT NULL,
    "booking_id" UUID,
    "kind" "OccupancyKind" NOT NULL,
    "start_at" TIMESTAMPTZ(3) NOT NULL,
    "end_at" TIMESTAMPTZ(3) NOT NULL,
    "blocked_to" TIMESTAMPTZ(3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "occupancies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_attempts" (
    "id" UUID NOT NULL,
    "booking_id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_attempts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff" (
    "id" UUID NOT NULL,
    "username" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "StaffRole" NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "staff_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "staff_sessions" (
    "tokenHash" TEXT NOT NULL,
    "staff_id" UUID NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "staff_sessions_pkey" PRIMARY KEY ("tokenHash")
);

-- CreateTable
CREATE TABLE "login_throttles" (
    "key" TEXT NOT NULL,
    "attempts" INTEGER NOT NULL,
    "resetAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "login_throttles_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "room_types_branch_id_slug_key" ON "room_types"("branch_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_branch_id_code_key" ON "rooms"("branch_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_branch_id_slug_key" ON "rooms"("branch_id", "slug");

-- CreateIndex
CREATE UNIQUE INDEX "room_images_room_id_position_key" ON "room_images"("room_id", "position");

-- CreateIndex
CREATE INDEX "rate_rules_room_type_id_package_idx" ON "rate_rules"("room_type_id", "package");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_idempotencyKey_key" ON "bookings"("idempotencyKey");

-- CreateIndex
CREATE INDEX "bookings_status_holdExpiresAt_idx" ON "bookings"("status", "holdExpiresAt");

-- CreateIndex
CREATE INDEX "bookings_guestPhone_createdAt_idx" ON "bookings"("guestPhone", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "occupancies_booking_id_key" ON "occupancies"("booking_id");

-- CreateIndex
CREATE INDEX "occupancies_room_id_active_start_at_idx" ON "occupancies"("room_id", "active", "start_at");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_reference_key" ON "payment_attempts"("reference");

-- CreateIndex
CREATE UNIQUE INDEX "payment_attempts_booking_id_provider_key" ON "payment_attempts"("booking_id", "provider");

-- CreateIndex
CREATE UNIQUE INDEX "staff_username_key" ON "staff"("username");

-- CreateIndex
CREATE INDEX "staff_sessions_expiresAt_idx" ON "staff_sessions"("expiresAt");

-- AddForeignKey
ALTER TABLE "stay_packages" ADD CONSTRAINT "stay_packages_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_types" ADD CONSTRAINT "room_types_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_room_type_id_fkey" FOREIGN KEY ("room_type_id") REFERENCES "room_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "room_images" ADD CONSTRAINT "room_images_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rate_rules" ADD CONSTRAINT "rate_rules_room_type_id_fkey" FOREIGN KEY ("room_type_id") REFERENCES "room_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bookings" ADD CONSTRAINT "bookings_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occupancies" ADD CONSTRAINT "occupancies_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "occupancies" ADD CONSTRAINT "occupancies_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_attempts" ADD CONSTRAINT "payment_attempts_booking_id_fkey" FOREIGN KEY ("booking_id") REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "staff_sessions" ADD CONSTRAINT "staff_sessions_staff_id_fkey" FOREIGN KEY ("staff_id") REFERENCES "staff"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE EXTENSION IF NOT EXISTS btree_gist;

ALTER TABLE occupancies
  ADD CONSTRAINT occupancies_valid_window CHECK (start_at < end_at AND end_at <= blocked_to),
  ADD CONSTRAINT occupancies_requires_booking CHECK (
    (kind = 'MAINTENANCE' AND booking_id IS NULL) OR
    (kind IN ('HOLD', 'BOOKING') AND booking_id IS NOT NULL)
  ),
  ADD CONSTRAINT occupancies_no_overlap EXCLUDE USING gist (
    room_id WITH =,
    tstzrange(start_at, blocked_to, '[)') WITH &&
  ) WHERE (active);

ALTER TABLE branches ADD CONSTRAINT branches_valid_buffer
  CHECK ("cleaningBufferMinutes" BETWEEN 0 AND 1440);

ALTER TABLE stay_packages ADD CONSTRAINT packages_valid_schedule
  CHECK ("durationMinutes" BETWEEN 1 AND 1440
    AND "stepMinutes" BETWEEN 1 AND 1440
    AND "firstStartMinute" BETWEEN 0 AND 1439
    AND "lastStartMinute" BETWEEN "firstStartMinute" AND 1439);

ALTER TABLE rate_rules ADD CONSTRAINT rate_rules_valid_date_and_amount
  CHECK (amount > 0 AND ((kind = 'DATE' AND date IS NOT NULL) OR (kind <> 'DATE' AND date IS NULL)));
CREATE UNIQUE INDEX rate_rules_unique_type ON rate_rules (room_type_id, package, kind) WHERE date IS NULL;
CREATE UNIQUE INDEX rate_rules_unique_calendar_date ON rate_rules (room_type_id, package, date) WHERE date IS NOT NULL;

ALTER TABLE bookings ADD CONSTRAINT bookings_valid_window_and_amount
  CHECK ("startAt" < "endAt" AND "holdExpiresAt" <= "startAt" AND amount > 0 AND currency = 'VND');
