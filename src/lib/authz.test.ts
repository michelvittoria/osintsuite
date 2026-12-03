import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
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

import { createJob } from "./job-queue";
import { getOrCreateSession } from "./session";

/**
 * Testa a lógica de autorização que será usada nos endpoints.
 * A função `canAccessJob` será extraída para ser testável sem HTTP.
 */
import { canAccessJob, validateOrigin } from "./authz";

function makeReq(headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/scan", { headers });
}

describe("authorization (BOLA/IDOR)", () => {
  beforeEach(() => {
    resetMockRedis();
  });

  it("sessão A cria job; sessão A pode acessar", async () => {
    const sessionA = await getOrCreateSession(makeReq());
    const jobId = await createJob("example.com", "domain", sessionA.sessionId);
    const allowed = await canAccessJob(jobId, sessionA.sessionId);
    expect(allowed).toBe(true);
  });

  it("sessão B não pode acessar job da sessão A", async () => {
    const sessionA = await getOrCreateSession(makeReq());
    const sessionB = await getOrCreateSession(makeReq());
    const jobId = await createJob("example.com", "domain", sessionA.sessionId);
    const allowed = await canAccessJob(jobId, sessionB.sessionId);
    expect(allowed).toBe(false);
  });

  it("sessão sem cookie (nova) não acessa job alheio", async () => {
    const sessionA = await getOrCreateSession(makeReq());
    const jobId = await createJob("example.com", "domain", sessionA.sessionId);
    const sessionNew = await getOrCreateSession(makeReq());
    const allowed = await canAccessJob(jobId, sessionNew.sessionId);
    expect(allowed).toBe(false);
  });

  it("job inexistente retorna false", async () => {
    const allowed = await canAccessJob("nonexistent", "any-session");
    expect(allowed).toBe(false);
  });

  it("job sem ownerId (legado) não é acessível por ninguém", async () => {
    const jobId = await createJob("example.com", "domain"); // sem ownerId
    const allowed = await canAccessJob(jobId, "any-session");
    expect(allowed).toBe(false);
  });

  it("job inexistente, sem sessão e ownerId diferente retornam o mesmo 404 com corpo idêntico", async () => {
    const sessionA = await getOrCreateSession(makeReq());
    const sessionB = await getOrCreateSession(makeReq());
    const jobId = await createJob("example.com", "domain", sessionA.sessionId);

    // Simula a resposta HTTP que o endpoint GET /api/scan/[id] produziria
    // para cada caso de falha de autorização. Todos devem ser indistinguíveis.
    async function simulateGet(jobId: string, sessionId: string) {
      const allowed = await canAccessJob(jobId, sessionId);
      if (!allowed) {
        return { status: 404, body: JSON.stringify({ error: "Job not found" }) };
      }
      return { status: 200, body: "ok" };
    }

    const nonexistent = await simulateGet("does-not-exist", sessionA.sessionId);
    const noSession = await simulateGet(jobId, "");
    const wrongOwner = await simulateGet(jobId, sessionB.sessionId);

    expect(nonexistent.status).toBe(404);
    expect(noSession.status).toBe(404);
    expect(wrongOwner.status).toBe(404);

    // Corpos idênticos: nenhuma pista sobre existência do job
    expect(nonexistent.body).toBe(noSession.body);
    expect(noSession.body).toBe(wrongOwner.body);
  });
});

describe("validateOrigin (CSRF)", () => {
  const ORIGINAL_ENV = { ...process.env } as Record<string, string | undefined>;

  beforeEach(() => {
    Object.assign(process.env, ORIGINAL_ENV);
  });

  afterEach(() => {
    Object.assign(process.env, ORIGINAL_ENV);
  });

  function setEnv(key: string, value: string | undefined) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }

  it("APP_ORIGIN ausente em produção rejeita POST", () => {
    setEnv("NODE_ENV", "production");
    setEnv("APP_ORIGIN", undefined);
    const req = new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(validateOrigin(req)).toBe(false);
  });

  it("APP_ORIGIN ausente em produção rejeita DELETE", () => {
    setEnv("NODE_ENV", "production");
    setEnv("APP_ORIGIN", undefined);
    const req = new Request("http://localhost/api/scan/x", {
      method: "DELETE",
      headers: { origin: "https://osintsuite.com" },
    });
    expect(validateOrigin(req)).toBe(false);
  });

  it("APP_ORIGIN presente e Origin correto aceita", () => {
    setEnv("NODE_ENV", "production");
    setEnv("APP_ORIGIN", "https://osintsuite.com");
    const req = new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { origin: "https://osintsuite.com" },
    });
    expect(validateOrigin(req)).toBe(true);
  });

  it("Origin errado rejeita", () => {
    setEnv("NODE_ENV", "production");
    setEnv("APP_ORIGIN", "https://osintsuite.com");
    const req = new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { origin: "https://evil.example" },
    });
    expect(validateOrigin(req)).toBe(false);
  });

  it("Origin ausente rejeita quando APP_ORIGIN configurado", () => {
    setEnv("NODE_ENV", "production");
    setEnv("APP_ORIGIN", "https://osintsuite.com");
    const req = new Request("http://localhost/api/scan", { method: "POST" });
    expect(validateOrigin(req)).toBe(false);
  });

  it("dev sem APP_ORIGIN permite (fallback)", () => {
    setEnv("NODE_ENV", "development");
    setEnv("APP_ORIGIN", undefined);
    const req = new Request("http://localhost/api/scan", {
      method: "POST",
      headers: { origin: "http://localhost:3000" },
    });
    expect(validateOrigin(req)).toBe(true);
  });
});