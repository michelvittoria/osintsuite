import { getRedis } from "@/lib/redis";
import type { BreachResult } from "@/lib/types";

const HIBP_API = "https://haveibeenpwned.com/api/v3/breachedaccount";
const HIBP_KEY = process.env.HIBP_API_KEY ?? "";

export async function scanBreachCheck(email: string): Promise<BreachResult> {
  const redis = getRedis();
  const cacheKey = `email:breach:${email}`;
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const result: BreachResult = {
    email,
    breached: false,
    breaches: [],
    totalBreaches: 0,
    checked: false,
  };

  if (!HIBP_KEY) {
    // No API key — mark as unchecked, not breached
    await redis.setex(cacheKey, 86400, JSON.stringify(result));
    return result;
  }

  try {
    const res = await fetch(`${HIBP_API}/${encodeURIComponent(email)}?includeUnverified=true`, {
      headers: {
        "hibp-api-key": HIBP_KEY,
        "Accept": "application/json",
      },
      signal: AbortSignal.timeout(15000),
    });

    if (res.ok) {
      const breaches: any[] = await res.json();
      const formatted = breaches.map((b: any) => ({
        name: b.Name,
        count: b.BreachCount ?? 0,
        description: b.Description,
      }));
      result.breached = true;
      result.breaches = formatted;
      result.totalBreaches = formatted.reduce((sum, b) => sum + b.count, 0);
      result.checked = true;
    } else if (res.status === 404) {
      // Not found in breaches
      result.checked = true;
    } else {
      // API error (rate limit, etc.) — leave unchecked rather than throw
      result.checked = false;
    }
  } catch {
    result.checked = false;
  }

  await redis.setex(cacheKey, 86400, JSON.stringify(result));
  return result;
}
