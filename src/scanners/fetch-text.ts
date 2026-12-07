import { assertSafeUrl } from "@/lib/safe-net";

const MAX_REDIRECTS = 5;

export interface FetchTextResult {
  ok: boolean;
  status: number;
  body: string;
  finalUrl: string;
}

/**
 * Fetch a text resource following redirects manually, validating every hop
 * through the SSRF guard (assertSafeUrl). Connects to the resolved IP directly
 * with a Host header to prevent DNS rebinding between check and connect.
 *
 * Returns null on network/timeout errors so callers can treat it as "not found".
 */
export async function fetchTextFollowingRedirects(
  rawUrl: string,
  signal: AbortSignal
): Promise<FetchTextResult | null> {
  let currentUrl = rawUrl;

  for (let i = 0; i < MAX_REDIRECTS; i++) {
    let safeUrl: URL;
    let ips: string[];
    try {
      const safe = await assertSafeUrl(currentUrl);
      safeUrl = safe.url;
      ips = safe.ips;
    } catch {
      return null;
    }

    const ip = ips[0];
    const isIpv6 = ip.includes(":");
    const fetchUrl = `${safeUrl.protocol}//${isIpv6 ? `[${ip}]` : ip}${safeUrl.pathname}${safeUrl.search}`;

    let res: Response;
    try {
      res = await fetch(fetchUrl, {
        signal,
        redirect: "manual",
        headers: {
          "User-Agent": "OSINT-Suite/1.0",
          Host: safeUrl.host,
        },
      });
    } catch {
      return null;
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) {
        return { ok: false, status: res.status, body: "", finalUrl: safeUrl.toString() };
      }
      currentUrl = new URL(location, safeUrl).toString();
      continue;
    }

    const body = res.ok ? await res.text() : "";
    return { ok: res.ok, status: res.status, body, finalUrl: safeUrl.toString() };
  }

  // Too many redirects
  return null;
}
