export const BRANCH_ID = "can-tho";
export const HOTEL_ZONE = "Asia/Ho_Chi_Minh";
export const PACKAGES = ["SHORT", "FULL"] as const;
export type StayCode = (typeof PACKAGES)[number];

export type StayRequest = { date: string; time: string; package: StayCode };
export type StayConfig = {
  code: StayCode;
  durationMinutes: number;
  stepMinutes: number;
  firstStartMinute: number;
  lastStartMinute: number;
};
