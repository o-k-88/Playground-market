import { NextResponse, type NextRequest } from "next/server";

/**
 * Fast, optimistic redirects based only on cookie presence. The real
 * session check (DB lookup) happens in the protected layout and in every
 * API route, so a forged cookie gets nothing beyond this redirect.
 */
const SESSION_COOKIE = "psm_session";
const PROTECTED = ["/dashboard", "/markets", "/stocks", "/wallet", "/transactions"];

export function proxy(req: NextRequest) {
  // Note: we deliberately don't bounce cookie-holders away from /login; a
  // stale cookie would otherwise cause a redirect loop with the page guard.
  const { pathname, search } = req.nextUrl;
  const hasSession = req.cookies.has(SESSION_COOKIE);

  if (!hasSession && PROTECTED.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
    const url = new URL("/login", req.url);
    url.searchParams.set("next", pathname + search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/markets/:path*", "/stocks/:path*", "/wallet/:path*", "/transactions/:path*"],
};
