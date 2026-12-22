import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { publicUrl } from "@/lib/env";
import { privateHeaders } from "@/lib/security";
import { completeGoogle, flowCookie, flowOptions, readGoogleFlow } from "@/modules/customer/google";
import { signInCustomer } from "@/modules/customer/session";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const flow = readGoogleFlow((await cookies()).get(flowCookie)?.value, params.get("state"));
  const locale = flow?.locale ?? "vi";
  let destination = "/" + locale + "/account?login=failed";
  const code = params.get("code");
  if (flow && code && code.length <= 2048 && !params.has("error")) {
    try {
      await signInCustomer(await completeGoogle(code, flow));
      destination = "/" + locale + (flow.bookingId ? "/checkout?id=" + flow.bookingId : "/account");
    } catch {
      // Keep provider responses and temporary authorization values out of logs.
    }
  }
  const result = NextResponse.redirect(new URL(destination, publicUrl()), {
    headers: { ...privateHeaders, "Referrer-Policy": "no-referrer" },
  });
  result.cookies.set(flowCookie, "", flowOptions(0));
  return result;
}
