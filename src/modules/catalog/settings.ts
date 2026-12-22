export const BRANCH_ID = "can-tho";
export const HOTEL_ZONE = "Asia/Ho_Chi_Minh";
export const PACKAGES = ["SHORT", "FULL", "AFTERNOON", "EVENING", "OVERNIGHT"] as const;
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
