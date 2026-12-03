import { getRedis, KEYS, TTL } from "./redis";

const PER_MINUTE = 5;
const PER_DAY = 50;

export interface RateLimitResult {
  allowed: boolean;
  reason?: string;
  remainingMinute: number;
  remainingDay: number;
}

export async function checkRateLimit(ip: string): Promise<RateLimitResult> {
  const redis = getRedis();
  const minuteKey = KEYS.rateLimit(ip);
  const dayKey = KEYS.dailyLimit(ip);

  const [minuteCount, dayCount] = await Promise.all([
    redis.incr(minuteKey),
    redis.incr(dayKey),
  ]);

  if (minuteCount === 1) await redis.expire(minuteKey, TTL.rateLimit);
  if (dayCount === 1) await redis.expire(dayKey, TTL.dailyLimit);

  if (minuteCount > PER_MINUTE) {
    return {
      allowed: false,
      reason: `Rate limit: max ${PER_MINUTE} scans per minute`,
      remainingMinute: 0,
      remainingDay: Math.max(0, PER_DAY - dayCount),
    };
  }

  if (dayCount > PER_DAY) {
    return {
      allowed: false,
      reason: `Daily limit: max ${PER_DAY} scans per day`,
      remainingMinute: Math.max(0, PER_MINUTE - minuteCount),
      remainingDay: 0,
    };
  }

  return {
    allowed: true,
    remainingMinute: PER_MINUTE - minuteCount,
    remainingDay: PER_DAY - dayCount,
  };
}

/**
 * Extract the client IP.
 *
 * Only trust proxy headers when TRUSTED_PROXY_COUNT > 0 (e.g. 1 behind
 * Dokploy/Traefik). For X-Forwarded-For, take the IP at the position counted
 * from the right — the one the trusted proxy appended — never the first value
 * (which the client can forge).
 */
export function getClientIp(req: Request): string {
  const trustedCount = parseInt(process.env.TRUSTED_PROXY_COUNT || "0", 10);

  if (trustedCount > 0) {
    // Cloudflare sets this; trust only when behind a trusted proxy.
    const cf = req.headers.get("cf-connecting-ip");
    if (cf) return cf.trim();

    const xff = req.headers.get("x-forwarded-for");
    if (xff) {
      const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
      // The rightmost entry is the one added by the closest trusted proxy.
      // With N trusted proxies, the client IP is at index length - N.
      const idx = parts.length - trustedCount;
      if (idx >= 0 && parts[idx]) return parts[idx];
      // Fallback: rightmost value.
      if (parts.length > 0) return parts[parts.length - 1];
    }
  }

  // No trusted proxy: use the connection address.
  const socket = (req as any).socket;
  if (socket?.remoteAddress) return socket.remoteAddress;

  // Next.js/Turbopack may expose the connection IP via these headers.
  const xr = req.headers.get("x-real-ip");
  if (xr) return xr.trim();

  // Last resort for local dev (no proxy): take the leftmost XFF value,
  // which is the original client when connecting directly.
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map((p) => p.trim()).filter(Boolean);
    if (parts.length > 0) return parts[0];
  }

  throw new Error("Unable to determine client IP");
}
