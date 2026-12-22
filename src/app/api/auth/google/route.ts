import { NextResponse } from "next/server";
import { publicUrl } from "@/lib/env";
import { privateHeaders } from "@/lib/security";
import { enforceLimit, sourceKey } from "@/lib/traffic";
import { bookingIdInput } from "@/modules/booking/input";
import { beginGoogle, flowCookie, flowOptions, googleEnabled } from "@/modules/customer/google";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const locale = params.get("lang") === "en" ? "en" : "vi";
  const fallback = new URL("/" + locale + "/account?login=unavailable", publicUrl());
  if (!googleEnabled()) return NextResponse.redirect(fallback, { headers: privateHeaders });
  try {
    await enforceLimit("google-start:" + sourceKey(request), 60, 60_000);
    const booking = bookingIdInput.safeParse(params.get("booking"));
    const flow = await beginGoogle(locale, booking.success ? booking.data : undefined);
    const result = NextResponse.redirect(flow.authorization, { headers: { ...privateHeaders, "Referrer-Policy": "no-referrer" } });
    result.cookies.set(flowCookie, flow.cookie, flowOptions());
    return result;
  } catch {
    return NextResponse.redirect(fallback, { headers: privateHeaders });
  }
}
