import { z } from "zod";
import { PACKAGES } from "@/modules/catalog/settings";

export const stayInput = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^\d{2}:\d{2}$/),
  package: z.enum(PACKAGES),
});

export const roomInput = stayInput.extend({ roomId: z.string().min(1).max(64) });
export const guestPhone = z.string().trim().max(32)
  .transform((value) => value.replace(/[\s().-]/g, ""))
  .transform((value) => /^0\d{9}$/.test(value) ? "+84" + value.slice(1) : value)
  .pipe(z.string().regex(/^\+[1-9]\d{7,14}$/));

export const voucherInput = z.string().trim().toUpperCase().regex(/^[A-Z0-9-]{3,24}$/).optional();

export const holdInput = roomInput.extend({
  name: z.string().trim().min(2).max(100),
  phone: guestPhone,
  recoveryEmail: z.email().max(254).transform((e) => e.toLowerCase()).optional(),
  voucher: voucherInput,
  expectedAmount: z.number().int().positive(),
  acceptedPolicy: z.literal(true),
});

export const keyInput = z.uuidv4();
export const bookingIdInput = z.uuid();
