import { NextResponse, type NextRequest } from "next/server";

// Cookie-presence check only; pages and API routes always validate via getCurrentUser().
const MEMBER_SESSION_COOKIE_NAME = "clufit_member_session";

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (pathname === "/home" || pathname.startsWith("/home/")) {
    const memberCookie = request.cookies.get(MEMBER_SESSION_COOKIE_NAME)?.value;
    if (!memberCookie) {
      const signInUrl = new URL("/auth", request.url);
      signInUrl.hash = "sign-in";
      return NextResponse.redirect(signInUrl);
    }
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/home", "/home/:path*"],
};
