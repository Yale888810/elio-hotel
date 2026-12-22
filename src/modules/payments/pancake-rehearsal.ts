import { z } from "zod";

export const pancakeBookingCode = /^ELIO[A-F0-9]{16}$/;

const observedTechcombankCredit = z.object({
  type: z.literal("techcombank"),
  result_code: z.literal("0"),
  order: z.null(),
  partner_code: z.string().regex(/^\d{5,32}$/),
  amount: z.int().positive(),
  trans_id: z.string().trim().min(1).max(128),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?$/),
  payment_content: z.string().max(512),
});

// Scope the observed POS format to one real-money rehearsal on a test booking.
export function findRehearsalCredit(rows: unknown[], code: string, amount: number, partner: string) {
  if (!pancakeBookingCode.test(code)) return null;
  const matches = rows.flatMap((row) => {
    const parsed = observedTechcombankCredit.safeParse(row);
    if (!parsed.success) return [];
    const entry = parsed.data;
    const references = entry.payment_content.toUpperCase().match(/(?<![A-Z0-9])ELIO[A-F0-9]{16}(?![A-Z0-9])/g);
    if (!references?.length || references.some((reference) => reference !== code)) return [];
    const utc = entry.date + "Z";
    if (!z.iso.datetime().safeParse(utc).success) throw new Error("PANCAKE_DATE_UNVERIFIED");
    if (entry.partner_code !== partner) throw new Error("PANCAKE_RECIPIENT_MISMATCH");
    if (entry.amount !== amount) throw new Error("PANCAKE_AMOUNT_MISMATCH");
    return [{ reference: entry.trans_id, amount: entry.amount, at: new Date(utc) }];
  });
  const [first] = matches;
  if (first && matches.some((entry) => entry.reference !== first.reference || +entry.at !== +first.at)) {
    throw new Error("PANCAKE_MULTIPLE_MATCHES");
  }
  return first ?? null;
}
