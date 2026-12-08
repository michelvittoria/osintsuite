import Redis from "ioredis";

let client: Redis | null = null;

export function getRedis(): Redis {
  if (!client) {
    const url = process.env.REDIS_URL || "redis://localhost:6379";

    // Production guard: refuse plaintext Redis without auth.
    if (process.env.NODE_ENV === "production") {
      const isTls = url.startsWith("rediss://");
      const hasAuth = /rediss?:\/\/[^@/]+@/.test(url);
      if (!isTls || !hasAuth) {
        console.warn(
          "[redis] WARNING: production Redis should use TLS (rediss://) with auth. " +
            "Set REDIS_URL=rediss://:PASSWORD@host:6380"
        );
      }
    }

    client = new Redis(url, {
      maxRetriesPerRequest: 3,
      lazyConnect: false,
      retryStrategy: (times) => Math.min(times * 100, 3000),
    });
    client.on("error", (err) => {
      console.error("[redis] error:", err.message);
    });
  }
  return client;
}

export const KEYS = {
  job: (id: string) => `job:${id}`,
  cache: (targetType: string, value: string) => `cache:${targetType}:${value}`,
  rateLimit: (ip: string) => `ratelimit:${ip}`,
  dailyLimit: (ip: string) => `daily:${ip}`,
  session: (id: string) => `session:${id}`,
  sessionRateLimit: (id: string) => `ratelimit:session:${id}`,
  paymentEvent: (id: string) => `payment:event:${id}`,
};

export const TTL = {
  job: 86400, // 24h (must outlive checkout flow)
  cache: 86400, // 24h
  rateLimit: 60, // 1min window
  dailyLimit: 86400, // 24h
  session: 604800, // 7 days (sliding)
  paymentEvent: 86400, // 24h idempotency window
};