import type { Prisma } from "@/generated/prisma/client";
import { hmac } from "@/lib/security";

export async function reserveDoorCode(tx: Prisma.TransactionClient, bookingId: string, roomId: string, pin: string) {
  const result = await tx.doorCodeUse.createMany({
    data: { fingerprint: hmac("room-door-pin:v1:" + pin), bookingId, roomId }, skipDuplicates: true,
  });
  return result.count === 1;
}
