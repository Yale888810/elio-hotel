CREATE TABLE "pancake_orders" (
  "bookingId" UUID PRIMARY KEY REFERENCES "bookings"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  "shopId" TEXT NOT NULL,
  "orderId" TEXT,
  "paymentLink" TEXT,
  "partnerCode" TEXT NOT NULL,
  "amount" INTEGER NOT NULL CHECK ("amount" > 0),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "pancake_orders_shopId_orderId_key" ON "pancake_orders"("shopId", "orderId");
CREATE INDEX "pancake_orders_shopId_createdAt_idx" ON "pancake_orders"("shopId", "createdAt");
