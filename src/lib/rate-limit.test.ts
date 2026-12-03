import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetMockRedis, getMockRedis } from "./__mocks__/redis";

vi.mock("./redis", () => ({
  getRedis: () => getMockRedis(),
  KEYS: {
    job: (id: string) => `job:${id}`,
    cache: (targetType: string, value: string) => `cache:${targetType}:${value}`,
    rateLimit: (ip: string) => `ratelimit:${ip}`,
    dailyLimit: (ip: string) => `daily:${ip}`,
  },
  TTL: {
    job: 3600,
    cache: 86400,
    rateLimit: 60,
    dailyLimit: 86400,
  },
}));

// Import after mock
import { checkRateLimit, getClientIp } from "./rate-limit";

describe("rate-limit", () => {
  beforeEach(() => {
    resetMockRedis();
  });

  describe("getClientIp", () => {
    it("usa socket.remoteAddress quando não há proxy confiável", () => {
      const req = new Request("http://localhost/api/scan");
      // @ts-expect-error — socket não existe em Request padrão do Node
      req.socket = { remoteAddress: "203.0.113.5" };
      const ip = getClientIp(req);
      expect(ip).toBe("203.0.113.5");
    });

    it("ignora X-Forwarded-For quando não há proxy confiável", () => {
      const req = new Request("http://localhost/api/scan", {
        headers: { "x-forwarded-for": "10.0.0.1, 203.0.113.5" },
      });
      // @ts-expect-error
      req.socket = { remoteAddress: "203.0.113.99" };
      const ip = getClientIp(req);
      // Deve usar o IP real da conexão, não o XFF forjado
      expect(ip).toBe("203.0.113.99");
    });

    it("usa cf-connecting-ip quando proxy confiável está configurado", () => {
      process.env.TRUSTED_PROXY_COUNT = "1";
      try {
        const req = new Request("http://localhost/api/scan", {
          headers: { "cf-connecting-ip": "203.0.113.5" },
        });
        const ip = getClientIp(req);
        expect(ip).toBe("203.0.113.5");
      } finally {
        delete process.env.TRUSTED_PROXY_COUNT;
      }
    });

    it("usa último valor de XFF (proxy adicionou) quando confiável", () => {
      process.env.TRUSTED_PROXY_COUNT = "1";
      try {
        // Cliente → Proxy1 → Proxy2 (este script)
        // XFF: cliente, proxy1
        // O último valor é o que o proxy anterior adicionou
        const req = new Request("http://localhost/api/scan", {
          headers: { "x-forwarded-for": "203.0.113.5, 10.0.0.1" },
        });
        const ip = getClientIp(req);
        // Último valor antes do nosso proxy
        expect(ip).toBe("10.0.0.1");
      } finally {
        delete process.env.TRUSTED_PROXY_COUNT;
      }
    });
  });

  describe("checkRateLimit", () => {
    it("permite até o limite por minuto", async () => {
      const result = await checkRateLimit("1.2.3.4");
      expect(result.allowed).toBe(true);
      expect(result.remainingMinute).toBe(4);
    });

    it("bloqueia após exceder limite por minuto", async () => {
      // Fazer 5 requests (limite)
      for (let i = 0; i < 5; i++) {
        await checkRateLimit("5.6.7.8");
      }
      // 6º deve falhar
      const result = await checkRateLimit("5.6.7.8");
      expect(result.allowed).toBe(false);
    });
  });
});