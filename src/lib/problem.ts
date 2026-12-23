export type ProblemCode =
  | "INVALID_INPUT" | "INVALID_START" | "NOT_FOUND" | "ROOM_UNAVAILABLE"
  | "QUOTE_CHANGED" | "HOLD_EXPIRED" | "KEY_REUSED" | "TOO_MANY_HOLDS"
  | "VOUCHER_UNAVAILABLE" | "VERSION_CONFLICT" | "ORDER_CLOSED" | "RATE_LIMIT" | "INVALID_STATE" | "PAYMENT_REVIEW" | "PAYMENT_UNAVAILABLE" | "PAYMENT_PENDING" | "FORBIDDEN" | "SIGN_IN_FAILED" | "TOO_MANY_ATTEMPTS" | "PIN_REUSED" | "LOCK_REVOCATION_REQUIRED" | "SERVER_ERROR";

export class Problem extends Error {
  constructor(public readonly code: ProblemCode, public readonly status: number) {
    super(code);
  }
}
