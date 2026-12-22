ALTER TABLE "voucher_uses" ADD COLUMN "slot" INTEGER;
ALTER TABLE "voucher_uses" ADD CONSTRAINT "voucher_uses_valid_slot" CHECK ("slot" IS NULL OR "slot" > 0);
CREATE UNIQUE INDEX "voucher_uses_code_slot_key" ON "voucher_uses" ("code", "slot");
