import { NextResponse, type NextRequest } from "next/server";

const CSRF_COOKIE = "meridian_csrf";
const SESSION_COOKIE = "meridian_session";
const PUBLIC_PAGES = new Set(["/signin"]);
const PUBLIC_API = ["/api/health", "/api/auth/login", "/api/auth/session", "/api/internal/tick"];

function token() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

/**
 * Edge gate. It only checks that a session cookie is present: the real session check runs on the server for every
 * API call and page. When AUTH_REQUIRED is on (hosted), unauthenticated page loads go to /signin.
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const authRequired = process.env.AUTH_REQUIRED === "true" || process.env.AUTH_REQUIRED === "1";
  const hasSession = !!req.cookies.get(SESSION_COOKIE)?.value;
  const isApi = pathname.startsWith("/api/");
  if (authRequired && !hasSession) {
    if (isApi && !PUBLIC_API.some((p) => pathname === p || pathname.startsWith(p + "/"))) {
      return NextResponse.json({ error: { code: "unauthorized", message: "Sign in required.", retryable: false, requestId: "edge" } }, { status: 401 });
    }
    if (!isApi && !PUBLIC_PAGES.has(pathname)) {
      const url = req.nextUrl.clone();
      url.pathname = "/signin";
      url.search = pathname === "/" ? "" : `?next=${encodeURIComponent(pathname)}`;
      return NextResponse.redirect(url);
    }
  }
  const res = NextResponse.next();
  if (!req.cookies.get(CSRF_COOKIE)?.value) {
    res.cookies.set(CSRF_COOKIE, token(), { httpOnly: false, sameSite: "strict", secure: req.nextUrl.protocol === "https:", path: "/" });
  }
  return res;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|geo/|glyphs/|robots.txt).*)"],
};
