import { describe, it, expect, vi, beforeEach } from "vitest";
import { resetMockRedis, getMockRedis } from "./__mocks__/redis";

// Mock the redis module to use our in-memory store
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
import { createJob, cancelJob, isJobCancelled, setJobResult, getJob } from "./job-queue";
import type { ScanResult } from "./types";

describe("job-queue", () => {
  beforeEach(() => {
    resetMockRedis();
  });

  describe("createJob", () => {
    it("grava ownerId quando fornecido", async () => {
      const jobId = await createJob("example.com", "domain", "session-123");
      const job = await getJob(jobId);
      expect(job).not.toBeNull();
      expect(job!.ownerId).toBe("session-123");
    });

    it("grava ownerId undefined quando não fornecido", async () => {
      const jobId = await createJob("example.com", "domain");
      const job = await getJob(jobId);
      expect(job).not.toBeNull();
      expect(job!.ownerId).toBeUndefined();
    });
  });

  describe("cancelJob", () => {
    it("muda status para cancelled", async () => {
      const jobId = await createJob("example.com", "domain", "session-1");
      await cancelJob(jobId);
      const job = await getJob(jobId);
      expect(job!.status).toBe("cancelled");
    });
  });

  describe("isJobCancelled", () => {
    it("retorna true para job cancelado", async () => {
      const jobId = await createJob("example.com", "domain", "session-1");
      await cancelJob(jobId);
      const cancelled = await isJobCancelled(jobId);
      expect(cancelled).toBe(true);
    });

    it("retorna false para job não cancelado", async () => {
      const jobId = await createJob("example.com", "domain", "session-1");
      const cancelled = await isJobCancelled(jobId);
      expect(cancelled).toBe(false);
    });

    it("retorna false para job inexistente", async () => {
      const cancelled = await isJobCancelled("nonexistent");
      expect(cancelled).toBe(false);
    });
  });

  describe("setJobResult", () => {
    it("marca job como done com resultado", async () => {
      const jobId = await createJob("example.com", "domain", "session-1");
      const result: ScanResult = {
        domain: "example.com",
        targetType: "domain",
        scannedAt: new Date().toISOString(),
        modules: { dns: null, whois: null, ssl: null, http: null, ports: null, subdomains: null },
        errors: {},
      };
      await setJobResult(jobId, result);
      const job = await getJob(jobId);
      expect(job!.status).toBe("done");
      expect(job!.result).toEqual(result);
    });
  });
});