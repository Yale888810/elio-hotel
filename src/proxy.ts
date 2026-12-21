import { NextResponse, type NextRequest } from "next/server";

export function proxy(request: NextRequest) {
  const headers = new Headers(request.headers);
  const path = request.nextUrl.pathname;
  headers.set("x-elio-locale", path === "/en" || path.startsWith("/en/") ? "en" : "vi");
  return NextResponse.next({ request: { headers } });
}

export const config = { matcher: ["/((?!api|_next|images|favicon.ico).*)"] };
