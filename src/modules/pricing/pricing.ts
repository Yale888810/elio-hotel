import type { StayCode } from "@/modules/catalog/settings";
import { Problem } from "@/lib/problem";

export type Rate = { package: StayCode; kind: "BASE" | "WEEKEND" | "DATE"; date: Date | null; amount: number };

export function rateFor(rules: Rate[], packageCode: StayCode, localDate: string) {
  const day = new Date(localDate + "T00:00:00Z").getUTCDay();
  const applicable = rules.filter((rule) => rule.package === packageCode);
  const dated = applicable.find((rule) => rule.kind === "DATE" && rule.date?.toISOString().slice(0, 10) === localDate);
  const weekend = day === 0 || day === 6 ? applicable.find((rule) => rule.kind === "WEEKEND") : undefined;
  return dated ?? weekend ?? applicable.find((rule) => rule.kind === "BASE");
}

export function quotedRate(rules: Rate[], packageCode: StayCode, localDate: string) {
  const rate = rateFor(rules, packageCode, localDate);
  if (!rate) throw new Problem("ROOM_UNAVAILABLE", 409);
  return rate;
}

export function money(value: number, locale: string) {
  return new Intl.NumberFormat(locale === "vi" ? "vi-VN" : "en-GB", {
    style: "currency", currency: "VND", maximumFractionDigits: 0,
  }).format(value);
}
