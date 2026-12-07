import type { RobotsTxtResult } from "@/lib/types";
import { fetchTextFollowingRedirects } from "./fetch-text";

const TIMEOUT = 8000;

export async function scanRobotsTxt(domain: string): Promise<RobotsTxtResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT);

  try {
    // Strategy 1: https://domain/robots.txt
    let result = await attemptFetch(`https://${domain}/robots.txt`, controller.signal);
    if (result && result.ok) {
      return parseRobotsTxt(result.body);
    }

    // Strategy 2: http://domain/robots.txt (fallback)
    result = await attemptFetch(`http://${domain}/robots.txt`, controller.signal);
    if (result && result.ok) {
      return parseRobotsTxt(result.body);
    }

    // Strategy 3: https://www.domain/robots.txt (www prefix)
    result = await attemptFetch(`https://www.${domain}/robots.txt`, controller.signal);
    if (result && result.ok) {
      return parseRobotsTxt(result.body);
    }

    // Strategy 4: http://www.domain/robots.txt
    result = await attemptFetch(`http://www.${domain}/robots.txt`, controller.signal);
    if (result && result.ok) {
      return parseRobotsTxt(result.body);
    }

    return { exists: false, disallow: [], allow: [], sitemaps: [], raw: "" };
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error("robots.txt lookup timeout");
    }
    return { exists: false, disallow: [], allow: [], sitemaps: [], raw: "" };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function attemptFetch(url: string, signal: AbortSignal): Promise<{ ok: boolean; body: string } | null> {
  try {
    const res = await fetchTextFollowingRedirects(url, signal);
    return res ? { ok: res.ok, body: res.body } : null;
  } catch {
    return null;
  }
}

interface ParsedRobots {
  exists: boolean;
  disallow: string[];
  allow: string[];
  sitemaps: string[];
  crawlDelay?: number;
}

/** Minimal robots.txt parser. */
function parseRobotsTxt(raw: string): RobotsTxtResult {
  const parsed = parseRobots(raw);
  return { ...parsed, raw };
}

function parseRobots(raw: string): ParsedRobots {
  const disallow: string[] = [];
  const allow: string[] = [];
  const sitemaps: string[] = [];
  let crawlDelay: number | undefined;

  for (const line of raw.split("\n")) {
    const trimmed = line.trim().toLowerCase();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const idx = trimmed.indexOf(":");
    if (idx === -1) continue;

    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();

    switch (key) {
      case "disallow":
        if (value) disallow.push(value);
        break;
      case "allow":
        if (value) allow.push(value);
        break;
      case "sitemap":
        sitemaps.push(value);
        break;
      case "crawl-delay": {
        const n = Number(value);
        if (!isNaN(n)) crawlDelay = n;
        break;
      }
    }
  }

  return { exists: true, disallow, allow, sitemaps, crawlDelay };
}
