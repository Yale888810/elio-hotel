ALTER TABLE "bookings" ADD COLUMN "environment" TEXT NOT NULL DEFAULT 'TEST';
ALTER TABLE "bookings" ADD CONSTRAINT bookings_valid_environment CHECK ("environment" IN ('TEST','LIVE'));
ALTER TABLE "staff" ADD COLUMN "mfaSecret" TEXT, ADD COLUMN "mfaStep" INTEGER;
ALTER TABLE "bookings" ADD COLUMN "policySnapshotVi" TEXT, ADD COLUMN "policySnapshotEn" TEXT;
