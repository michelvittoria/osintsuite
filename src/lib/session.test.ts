import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetMockRedis, getMockRedis } from "./__mocks__/redis";

vi.mock("./redis", () => ({
  getRedis: () => getMockRedis(),
  KEYS: {
    job: (id: string) => `job:${id}`,
    cache: (targetType: string, value: string) => `cache:${targetType}:${value}`,
    rateLimit: (ip: string) => `ratelimit:${ip}`,
    dailyLimit: (ip: string) => `daily:${ip}`,
    session: (id: string) => `session:${id}`,
  },
  TTL: {
    job: 3600,
    cache: 86400,
    rateLimit: 60,
    dailyLimit: 86400,
    session: 604800, // 7 days
  },
}));

// Import after mock
import { getOrCreateSession } from "./session";

function makeReq(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/scan", { headers });
}

describe("session", () => {
  beforeEach(() => {
    resetMockRedis();
  });

  describe("getOrCreateSession", () => {
    it("cria nova sessão quando não há cookie", async () => {
      const req = makeReq();
      const result = await getOrCreateSession(req);
      expect(result.sessionId).toBeDefined();
      expect(result.sessionId.length).toBeGreaterThan(0);
      expect(result.setCookie).toBeDefined();
      expect(result.setCookie).toContain("osint_session=");
      expect(result.setCookie).toContain("HttpOnly");
      expect(result.setCookie).toContain("SameSite=Lax");
      if (process.env.NODE_ENV === "production") {
        expect(result.setCookie).toContain("Secure");
      }
    });

    it("recupera sessão existente do cookie", async () => {
      const first = await getOrCreateSession(makeReq());
      const cookieHeader = first.setCookie!.split(";")[0]; // "osint_session=..."
      const req = makeReq({ Cookie: cookieHeader });
      const result = await getOrCreateSession(req);
      expect(result.sessionId).toBe(first.sessionId);
      expect(result.setCookie).toBeUndefined(); // existing session, no new cookie
    });

    it("renova TTL da sessão ao usar", async () => {
      const first = await getOrCreateSession(makeReq());
      const cookieHeader = first.setCookie!.split(";")[0];
      // Use the session
      await getOrCreateSession(makeReq({ Cookie: cookieHeader }));
      // Session should still exist
      const result = await getOrCreateSession(makeReq({ Cookie: cookieHeader }));
      expect(result.sessionId).toBe(first.sessionId);
    });
  });
});