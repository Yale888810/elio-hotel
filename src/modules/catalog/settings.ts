export const BRANCH_ID = "can-tho";
export const HOTEL_ZONE = "Asia/Ho_Chi_Minh";
export const PACKAGES = ["SHORT", "FULL", "AFTERNOON", "EVENING", "OVERNIGHT", "AFTERNOON_EVENING", "EVENING_OVERNIGHT", "FULL_DAY"] as const;
export type StayCode = (typeof PACKAGES)[number];

export type StayRequest = { date: string; time: string; package: StayCode };
export type StayConfig = {
  code: StayCode;
  durationMinutes: number;
  stepMinutes: number;
  firstStartMinute: number;
  lastStartMinute: number;
};

export const BOOKING_SLOTS = [
  { code: "AFTERNOON", time: "14:00", end: "17:00", durationMinutes: 180, vi: "Ca chiều", en: "Afternoon" },
  { code: "EVENING", time: "18:00", end: "21:00", durationMinutes: 180, vi: "Ca tối", en: "Evening" },
  { code: "OVERNIGHT", time: "22:00", end: "12:00", durationMinutes: 840, vi: "Qua đêm", en: "Overnight" },
] as const;

export function bookingSlot(code: string) {
  return BOOKING_SLOTS.find((slot) => slot.code === code);
}

export type SlotCode = (typeof BOOKING_SLOTS)[number]["code"];
export const THREE_SLOT_DISCOUNT_PERCENT = 10;

const [afternoon, evening, overnight] = BOOKING_SLOTS;
const combos = [
  { code: "AFTERNOON_EVENING", time: afternoon.time, end: evening.end, durationMinutes: 420,
    slots: [afternoon.code, evening.code] },
  { code: "EVENING_OVERNIGHT", time: evening.time, end: overnight.end, durationMinutes: 1080,
    slots: [evening.code, overnight.code] },
  { code: "FULL_DAY", time: afternoon.time, end: overnight.end, durationMinutes: 1320,
    slots: [afternoon.code, evening.code, overnight.code] },
] as const;

export function bookingOption(code: string) {
  const slot = bookingSlot(code);
  return slot ? { ...slot, slots: [slot.code] as readonly SlotCode[] } : combos.find((entry) => entry.code === code);
}

export function optionForSlots(codes: readonly SlotCode[]) {
  if (codes.length === 1) return bookingOption(codes[0]);
  return combos.find((option) => option.slots.length === codes.length && option.slots.every((code) => codes.includes(code)));
}

export function comboDiscount(code: StayCode, gross: number) {
  return code === "FULL_DAY" ? Math.floor(gross * THREE_SLOT_DISCOUNT_PERCENT / 100) : 0;
}
