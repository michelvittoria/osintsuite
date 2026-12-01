import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

export function proxy(req: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const isDev = process.env.NODE_ENV !== "production";

  // Locale detection — cookie > host > default en
  const cookieLocale = req.cookies.get("NEXT_LOCALE")?.value as "en" | "pt" | undefined;
  const host = req.headers.get("host") ?? "";
  let locale: "en" | "pt" = "en";

  if (cookieLocale === "en" || cookieLocale === "pt") {
    locale = cookieLocale;
  } else if (host.includes(".br")) {
    locale = "pt";
  }

  // CSP — nonce-based in production, permissive only during development.
  const cspHeader = `default-src 'self'; script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? " 'unsafe-eval'" : ""}; style-src 'self' 'nonce-${nonce}'${isDev ? " 'unsafe-inline'" : ""}; img-src 'self' data:; font-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self';`;

  // Clone request headers and inject CSP so parseRequestHeaders → getScriptNonceFromHeaders
  // reads the SAME nonce that gets sent in the response header.
  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("Content-Security-Policy", cspHeader);

  const res = NextResponse.next({ request: { headers: requestHeaders } });

  if (locale !== "en") {
    res.cookies.set("NEXT_LOCALE", locale, { path: "/", maxAge: 31536000, sameSite: "lax" });
  }

  // Security headers
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("Referrer-Policy", "no-referrer");
  res.headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  res.headers.set("Cross-Origin-Opener-Policy", "same-origin");
  res.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  res.headers.set("Content-Security-Policy", cspHeader);

  return res;
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|robots.txt).*)",
  ],
};
