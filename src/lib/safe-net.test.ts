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
    session: 604800,
  },
}));

import dns from "dns/promises";
import { isBlockedIp, resolvePublicHost, assertSafeUrl } from "./safe-net";

describe("safe-net — SSRF guard", () => {
  beforeEach(() => {
    resetMockRedis();
    vi.restoreAllMocks();
  });

  describe("isBlockedIp", () => {
    const blocked = [
      // IPv4 loopback / private / reserved
      "127.0.0.1",
      "10.0.0.1",
      "169.254.169.254",
      "100.64.0.1",
      "192.0.2.1",
      // IPv6 loopback / unique-local / documentation
      "::1",
      "fc00::1",
      "2001:db8::1",
      // IPv4-mapped IPv6
      "::ffff:127.0.0.1",
    ];

    const allowed = ["8.8.8.8"];

    for (const ip of blocked) {
      it(`bloqueia ${ip}`, () => {
        expect(isBlockedIp(ip)).toBe(true);
      });
    }

    for (const ip of allowed) {
      it(`permite ${ip}`, () => {
        expect(isBlockedIp(ip)).toBe(false);
      });
    }
  });

  describe("resolvePublicHost", () => {
    it("resolve domínio para IPs públicos", async () => {
      vi.spyOn(dns, "resolve4").mockResolvedValue(["8.8.8.8"]);
      vi.spyOn(dns, "resolve6").mockResolvedValue([]);

      const result = await resolvePublicHost("example.com");
      expect(result.host).toBe("example.com");
      expect(result.ips).toContain("8.8.8.8");
    });

    it("rejeita domínio que resolve para IP privado", async () => {
      vi.spyOn(dns, "resolve4").mockResolvedValue(["10.0.0.1"]);
      vi.spyOn(dns, "resolve6").mockResolvedValue([]);

      await expect(resolvePublicHost("evil.local")).rejects.toThrow(
        "Blocked private address"
      );
    });

    it("rejeita IP privado diretamente", async () => {
      await expect(resolvePublicHost("192.168.1.1")).rejects.toThrow(
        "Blocked address"
      );
    });

    it("lança erro quando DNS falha", async () => {
      vi.spyOn(dns, "resolve4").mockResolvedValue([]);
      vi.spyOn(dns, "resolve6").mockResolvedValue([]);

      await expect(resolvePublicHost("nonexistent.invalid.xyz")).rejects.toThrow(
        "DNS resolution failed"
      );
    });
  });

  describe("assertSafeUrl", () => {
    it("retorna URL e IPs resolvidos para domínio público", async () => {
      vi.spyOn(dns, "resolve4").mockResolvedValue(["93.184.216.34"]);
      vi.spyOn(dns, "resolve6").mockResolvedValue([]);

      const result = await assertSafeUrl("https://example.com/path?q=1");
      expect(result.url.hostname).toBe("example.com");
      expect(result.ips).toEqual(["93.184.216.34"]);
    });

    it("rejeita protocolo não-http(s)", async () => {
      await expect(assertSafeUrl("file:///etc/passwd")).rejects.toThrow(
        "Blocked protocol"
      );
      await expect(assertSafeUrl("ftp://example.com")).rejects.toThrow(
        "Blocked protocol"
      );
    });

    it("rejeita URL inválida", async () => {
      await expect(assertSafeUrl("not a url")).rejects.toThrow("Invalid URL");
    });

    it("rejeita IP literal privado", async () => {
      await expect(assertSafeUrl("http://169.254.169.254/latest/meta-data")).rejects.toThrow(
        "Blocked address"
      );
    });

    it("rejeita hostname que resolve para IP privado (DNS rebinding)", async () => {
      // Simula domínio que resolve para IP interno — o guard deve bloquear
      // antes de qualquer conexão.
      vi.spyOn(dns, "resolve4").mockResolvedValue(["10.0.0.5"]);
      vi.spyOn(dns, "resolve6").mockResolvedValue([]);

      await expect(assertSafeUrl("https://rebind.evil.com/")).rejects.toThrow(
        "Blocked private address"
      );
    });

    it("rejeita quando qualquer IP resolvido é privado (mixed A records)", async () => {
      // Um domínio com A record público e outro privado deve ser bloqueado
      // inteiro — não basta um IP ser público.
      vi.spyOn(dns, "resolve4").mockResolvedValue(["8.8.8.8", "127.0.0.1"]);
      vi.spyOn(dns, "resolve6").mockResolvedValue([]);

      await expect(assertSafeUrl("https://mixed.evil.com/")).rejects.toThrow(
        "Blocked private address"
      );
    });
  });
});
