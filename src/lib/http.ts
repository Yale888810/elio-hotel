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

export async function rawBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new Problem("INVALID_INPUT", 400);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > limit) {
      await reader.cancel();
      throw new Problem("INVALID_INPUT", 413);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks, size);
}

export async function jsonBody(request: Request) {
  if (!request.headers.get("content-type")?.startsWith("application/json")) {
    throw new Problem("INVALID_INPUT", 415);
  }
  return JSON.parse((await rawBody(request, 8192)).toString("utf8")) as unknown;
}
