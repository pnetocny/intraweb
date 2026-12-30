import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  BASE_SECURITY_HEADERS,
  HSTS_HEADER,
  buildContentSecurityPolicy,
  isSandboxBinaryPath,
} from "@/lib/security-headers";
import { isHttpsRequest, sessionCookieName } from "@/lib/session-cookie";

function isPublicPath(pathname: string): boolean {
  return (
    pathname === "/prihlaseni" ||
    pathname.startsWith("/api/auth") ||
    pathname === "/api/v1/health" ||
    pathname.startsWith("/_next") ||
    pathname === "/favicon.ico" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/sw.js" ||
    pathname === "/offline" ||
    pathname.startsWith("/icons/")
  );
}

function applySecurityHeaders(response: NextResponse, request: NextRequest): NextResponse {
  for (const header of BASE_SECURITY_HEADERS) {
    response.headers.set(header.key, header.value);
  }
  if (!isSandboxBinaryPath(request.nextUrl.pathname)) {
    response.headers.set("Content-Security-Policy", buildContentSecurityPolicy());
  }
  if (isHttpsRequest(request)) {
    response.headers.set(HSTS_HEADER.key, HSTS_HEADER.value);
  }
  return response;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (isPublicPath(pathname) || pathname.startsWith("/api/")) {
    return applySecurityHeaders(NextResponse.next(), request);
  }

  const session = request.cookies.get(sessionCookieName(request))?.value;
  if (!session) {
    const loginUrl = request.nextUrl.clone();
    loginUrl.pathname = "/prihlaseni";
    loginUrl.search = "";
    return applySecurityHeaders(NextResponse.redirect(loginUrl), request);
  }

  return applySecurityHeaders(NextResponse.next(), request);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icons/).*)"],
};
