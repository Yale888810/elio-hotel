import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { Problem } from "./problem";
import { privateHeaders } from "./security";

export function response(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: privateHeaders });
}

export function failure(error: unknown) {
  if (error instanceof Problem) return response({ code: error.code }, error.status);
  if (error instanceof ZodError || error instanceof SyntaxError) return response({ code: "INVALID_INPUT" }, 400);
  console.error("Elio route failed", error instanceof Error ? error.name : typeof error);
  return response({ code: "SERVER_ERROR" }, 500);
}

export async function jsonBody(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new Problem("INVALID_INPUT", 415);
  }
  const reader = request.body?.getReader();
  if (!reader) throw new Problem("INVALID_INPUT", 400);
  const decoder = new TextDecoder();
  let size = 0;
  let text = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 8_192) {
      await reader.cancel();
      throw new Problem("INVALID_INPUT", 413);
    }
    text += decoder.decode(value, { stream: true });
  }
  return JSON.parse(text + decoder.decode()) as unknown;
}
