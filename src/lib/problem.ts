export type ProblemCode =
  | "INVALID_INPUT" | "INVALID_START" | "NOT_FOUND" | "ROOM_UNAVAILABLE"
  | "QUOTE_CHANGED" | "HOLD_EXPIRED" | "KEY_REUSED" | "TOO_MANY_HOLDS"
  | "FORBIDDEN" | "SIGN_IN_FAILED" | "TOO_MANY_ATTEMPTS" | "SERVER_ERROR";

export class Problem extends Error {
  constructor(public readonly code: ProblemCode, public readonly status: number) {
    super(code);
  }
}
