import { describe, it, expect, vi, beforeEach } from "vitest";
import { createHmac } from "crypto";
import { resetMockRedis, getMockRedis } from "../../../../lib/__mocks__/redis";

vi.mock("../../../../lib/redis", () => ({
  getRedis: () => getMockRedis(),
  KEYS: {
    job: (id: string) => `job:${id}`,
    cache: (targetType: string, value: string) => `cache:${targetType}:${value}`,
    rateLimit: (ip: string) => `ratelimit:${ip}`,
    dailyLimit: (ip: string) => `daily:${ip}`,
    session: (id: string) => `session:${id}`,
    sessionRateLimit: (id: string) => `ratelimit:session:${id}`,
    paymentEvent: (id: string) => `payment:event:${id}`,
  },
  TTL: {
    job: 3600,
    cache: 86400,
    rateLimit: 60,
    dailyLimit: 86400,
    session: 604800,
    paymentEvent: 86400,
  },
}));

const setPaymentStatusMock = vi.fn();
vi.mock("../../../../lib/job-queue", () => ({
  getJob: vi.fn(),
  setPaymentStatus: (...args: unknown[]) => setPaymentStatusMock(...args),
}));

import { POST } from "./route";

const SECRET = "test-webhook-secret";

function sign(body: string, secret = SECRET): string {
  return createHmac("sha256", secret).update(body).digest("hex");
}

function makeReq(
  urlId: string,
  body: string,
  headers: Record<string, string> = {}
): Request {
  return new Request(`http://localhost/api/payment/${urlId}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
}

function call(req: Request, id: string) {
  // The route only uses req.text() and req.headers, so a plain Request works.
  return POST(req as never, { params: Promise.resolve({ id }) });
}

describe("payment webhook", () => {
  beforeEach(() => {
    resetMockRedis();
    vi.clearAllMocks();
    delete process.env.PAYMENT_WEBHOOK_SECRET;
  });

  it("fail-closed quando PAYMENT_WEBHOOK_SECRET não está configurado", async () => {
    const body = JSON.stringify({ jobId: "job-1", paymentStatus: "paid" });
    const res = await call(makeReq("job-1", body, { "x-payment-signature": sign(body) }), "job-1");
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "Payment not configured" });
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("assinatura válida marca job como pago", async () => {
    process.env.PAYMENT_WEBHOOK_SECRET = SECRET;
    const body = JSON.stringify({ jobId: "job-1", paymentStatus: "paid" });
    const res = await call(makeReq("job-1", body, { "x-payment-signature": sign(body) }), "job-1");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, jobId: "job-1", paymentStatus: "paid" });
    expect(setPaymentStatusMock).toHaveBeenCalledWith("job-1", "paid");
  });

  it("assinatura inválida retorna 401", async () => {
    process.env.PAYMENT_WEBHOOK_SECRET = SECRET;
    const body = JSON.stringify({ jobId: "job-1", paymentStatus: "paid" });
    const res = await call(
      makeReq("job-1", body, { "x-payment-signature": sign(body, "wrong-secret") }),
      "job-1"
    );
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Invalid signature" });
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("assinatura ausente retorna 401", async () => {
    process.env.PAYMENT_WEBHOOK_SECRET = SECRET;
    const body = JSON.stringify({ jobId: "job-1", paymentStatus: "paid" });
    const res = await call(makeReq("job-1", body), "job-1");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: "Missing signature" });
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("jobId divergente entre URL e corpo retorna 400", async () => {
    process.env.PAYMENT_WEBHOOK_SECRET = SECRET;
    const body = JSON.stringify({ jobId: "job-mismatch", paymentStatus: "paid" });
    const res = await call(makeReq("job-1", body, { "x-payment-signature": sign(body) }), "job-1");
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "jobId mismatch" });
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("evento repetido é ignorado (idempotência)", async () => {
    process.env.PAYMENT_WEBHOOK_SECRET = SECRET;
    const body = JSON.stringify({ jobId: "job-1", paymentStatus: "paid", eventId: "evt-1" });
    const headers = { "x-payment-signature": sign(body) };

    const res1 = await call(makeReq("job-1", body, headers), "job-1");
    expect(res1.status).toBe(200);
    expect((await res1.json()).idempotent).toBeUndefined();

    const res2 = await call(makeReq("job-1", body, headers), "job-1");
    expect(res2.status).toBe(200);
    expect((await res2.json()).idempotent).toBe(true);

    expect(setPaymentStatusMock).toHaveBeenCalledTimes(1);
  });
});
