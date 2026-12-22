-- CreateEnum
CREATE TYPE "StayStatus" AS ENUM ('SCHEDULED', 'IN_HOUSE', 'CHECKED_OUT');

-- CreateEnum
CREATE TYPE "ExtensionStatus" AS ENUM ('HELD', 'APPLIED', 'EXPIRED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "CleaningStatus" AS ENUM ('DIRTY', 'CLEANING', 'READY');

-- CreateEnum
CREATE TYPE "GrantStatus" AS ENUM ('PENDING', 'ACTIVE', 'FAILED', 'REVOKED');

-- CreateEnum
CREATE TYPE "ReviewStatus" AS ENUM ('PENDING', 'RESOLVED', 'APPLIED');

-- AlterEnum
ALTER TYPE "BookingStatus" ADD VALUE 'CANCELLED';

-- AlterEnum
ALTER TYPE "OccupancyKind" ADD VALUE 'EXTENSION';

-- DropIndex
DROP INDEX "payment_attempts_booking_id_provider_key";

-- AlterTable
ALTER TABLE "branches" ADD COLUMN     "contactEmail" TEXT,
ADD COLUMN     "contactPhone" TEXT,
ADD COLUMN     "horizonDays" INTEGER NOT NULL DEFAULT 180,
ADD COLUMN     "policyEn" TEXT,
ADD COLUMN     "policyRevision" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "policyVi" TEXT;

-- AlterTable
ALTER TABLE "room_types" ADD COLUMN     "amenitiesEn" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "amenitiesVi" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "descriptionEn" TEXT,
ADD COLUMN     "descriptionVi" TEXT;

-- AlterTable
ALTER TABLE "room_images" ADD COLUMN     "altEn" TEXT,
ADD COLUMN     "altVi" TEXT;

-- AlterTable
ALTER TABLE "bookings" ADD COLUMN     "baseAmount" INTEGER,
ADD COLUMN     "checkedOutAt" TIMESTAMPTZ(3),
ADD COLUMN     "createdBy" UUID,
ADD COLUMN     "discountAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "guestEmail" TEXT,
ADD COLUMN     "guestSessionEnd" TIMESTAMPTZ(3),
ADD COLUMN     "paymentCode" TEXT,
ADD COLUMN     "stayStatus" "StayStatus" NOT NULL DEFAULT 'SCHEDULED',
ADD COLUMN     "surchargeAmount" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "version" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "occupancies" ADD COLUMN     "extensionId" UUID,
ADD COLUMN     "reason" TEXT;

-- CreateTable
CREATE TABLE "audit_events" (
    "id" UUID NOT NULL,
    "actorId" UUID,
    "entityId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "detail" JSONB,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "housekeeping_tasks" (
    "id" UUID NOT NULL,
    "roomId" TEXT NOT NULL,
    "bookingId" UUID NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL,
    "status" "CleaningStatus" NOT NULL DEFAULT 'DIRTY',
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "housekeeping_tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "cancellations" (
    "bookingId" UUID NOT NULL,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" TIMESTAMPTZ(3),
    "approved" BOOLEAN,
    "refundAmount" INTEGER,
    "refundReference" TEXT,
    "refundedAt" TIMESTAMPTZ(3),
    "reason" TEXT NOT NULL,
    "decisionNote" TEXT,

    CONSTRAINT "cancellations_pkey" PRIMARY KEY ("bookingId")
);

-- CreateTable
CREATE TABLE "guest_verifications" (
    "bookingId" UUID NOT NULL,
    "staffId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guest_verifications_pkey" PRIMARY KEY ("bookingId")
);

-- CreateTable
CREATE TABLE "access_grants" (
    "bookingId" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "status" "GrantStatus" NOT NULL DEFAULT 'PENDING',
    "secret" TEXT,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "access_grants_pkey" PRIMARY KEY ("bookingId")
);

-- CreateTable
CREATE TABLE "recovery_challenges" (
    "bookingId" UUID NOT NULL,
    "digest" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "usedAt" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "recovery_challenges_pkey" PRIMARY KEY ("bookingId")
);

-- CreateTable
CREATE TABLE "local_mail" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "emailHash" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "local_mail_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_events" (
    "id" UUID NOT NULL,
    "provider" TEXT NOT NULL,
    "transaction" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "bookingId" UUID,
    "amount" INTEGER NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" "ReviewStatus" NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "decision" TEXT,

    CONSTRAINT "payment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "outbox_jobs" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "bookingId" UUID NOT NULL,
    "dueAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lease" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "doneAt" TIMESTAMPTZ(3),
    "lastError" TEXT,

    CONSTRAINT "outbox_jobs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "vouchers" (
    "code" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "maxUses" INTEGER NOT NULL,
    "startsAt" TIMESTAMPTZ(3) NOT NULL,
    "endsAt" TIMESTAMPTZ(3) NOT NULL,
    "roomTypeId" TEXT,
    "package" "PackageCode",
    "enabled" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "vouchers_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "voucher_uses" (
    "bookingId" UUID NOT NULL,
    "code" TEXT NOT NULL,

    CONSTRAINT "voucher_uses_pkey" PRIMARY KEY ("bookingId")
);

-- CreateTable
CREATE TABLE "date_surcharges" (
    "branchId" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "amount" INTEGER NOT NULL,

    CONSTRAINT "date_surcharges_pkey" PRIMARY KEY ("branchId","date")
);

-- CreateTable
CREATE TABLE "stay_extensions" (
    "id" UUID NOT NULL,
    "bookingId" UUID NOT NULL,
    "originalEnd" TIMESTAMPTZ(3) NOT NULL,
    "newEnd" TIMESTAMPTZ(3) NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "paymentCode" TEXT NOT NULL,
    "amount" INTEGER NOT NULL,
    "status" "ExtensionStatus" NOT NULL DEFAULT 'HELD',

    CONSTRAINT "stay_extensions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_events_entityId_createdAt_idx" ON "audit_events"("entityId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "housekeeping_tasks_bookingId_key" ON "housekeeping_tasks"("bookingId");

-- CreateIndex
CREATE INDEX "housekeeping_tasks_roomId_status_idx" ON "housekeeping_tasks"("roomId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "cancellations_refundReference_key" ON "cancellations"("refundReference");

-- CreateIndex
CREATE INDEX "local_mail_emailHash_createdAt_idx" ON "local_mail"("emailHash", "createdAt");

-- CreateIndex
CREATE INDEX "payment_events_status_receivedAt_idx" ON "payment_events"("status", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "payment_events_provider_transaction_key" ON "payment_events"("provider", "transaction");

-- CreateIndex
CREATE UNIQUE INDEX "outbox_jobs_key_key" ON "outbox_jobs"("key");

-- CreateIndex
CREATE INDEX "outbox_jobs_doneAt_dueAt_idx" ON "outbox_jobs"("doneAt", "dueAt");

-- CreateIndex
CREATE INDEX "voucher_uses_code_idx" ON "voucher_uses"("code");

-- CreateIndex
CREATE UNIQUE INDEX "stay_extensions_paymentCode_key" ON "stay_extensions"("paymentCode");

-- CreateIndex
CREATE INDEX "stay_extensions_bookingId_status_idx" ON "stay_extensions"("bookingId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "bookings_paymentCode_key" ON "bookings"("paymentCode");

-- CreateIndex
CREATE UNIQUE INDEX "occupancies_extensionId_key" ON "occupancies"("extensionId");

-- CreateIndex
CREATE INDEX "payment_attempts_booking_id_provider_idx" ON "payment_attempts"("booking_id", "provider");

-- AddForeignKey
ALTER TABLE "occupancies" ADD CONSTRAINT "occupancies_extensionId_fkey" FOREIGN KEY ("extensionId") REFERENCES "stay_extensions"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "housekeeping_tasks" ADD CONSTRAINT "housekeeping_tasks_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "cancellations" ADD CONSTRAINT "cancellations_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "guest_verifications" ADD CONSTRAINT "guest_verifications_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access_grants" ADD CONSTRAINT "access_grants_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recovery_challenges" ADD CONSTRAINT "recovery_challenges_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_uses" ADD CONSTRAINT "voucher_uses_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "voucher_uses" ADD CONSTRAINT "voucher_uses_code_fkey" FOREIGN KEY ("code") REFERENCES "vouchers"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stay_extensions" ADD CONSTRAINT "stay_extensions_bookingId_fkey" FOREIGN KEY ("bookingId") REFERENCES "bookings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE occupancies DROP CONSTRAINT occupancies_requires_booking;
ALTER TABLE occupancies ADD CONSTRAINT occupancies_requires_booking CHECK (
  (kind::text = 'MAINTENANCE' AND booking_id IS NULL AND "extensionId" IS NULL) OR
  (kind::text IN ('HOLD','BOOKING') AND booking_id IS NOT NULL AND "extensionId" IS NULL) OR
  (kind::text = 'EXTENSION' AND booking_id IS NULL AND "extensionId" IS NOT NULL)
);
CREATE UNIQUE INDEX stay_extensions_one_hold ON stay_extensions ("bookingId") WHERE status = 'HELD';
ALTER TABLE branches ADD CONSTRAINT branches_valid_horizon CHECK ("horizonDays" BETWEEN 1 AND 180);
ALTER TABLE vouchers ADD CONSTRAINT vouchers_valid_window CHECK (amount > 0 AND "maxUses" > 0 AND "startsAt" < "endsAt");
ALTER TABLE date_surcharges ADD CONSTRAINT surcharge_nonnegative CHECK (amount >= 0);
ALTER TABLE stay_extensions ADD CONSTRAINT stay_extensions_valid_window CHECK (amount > 0 AND "originalEnd" < "newEnd");
