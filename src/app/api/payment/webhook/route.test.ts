import { describe, it, expect, vi, beforeEach } from "vitest";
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
const getJobMock = vi.fn();
vi.mock("../../../../lib/job-queue", () => ({
  getJob: (...args: unknown[]) => getJobMock(...args),
  setPaymentStatus: (...args: unknown[]) => setPaymentStatusMock(...args),
}));

const constructEventMock = vi.fn();
vi.mock("../../../../lib/stripe", () => ({
  getStripe: () => ({ webhooks: { constructEvent: constructEventMock } }),
  isStripeConfigured: () => Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_PRICE_ID),
}));

import { POST } from "./route";

function makeReq(body: string, headers: Record<string, string> = {}): Request {
  return new Request("http://localhost/api/payment/webhook", {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body,
  });
}

function call(req: Request) {
  return POST(req as never);
}

function completedEvent(jobId: string, eventId = "evt_1") {
  return {
    id: eventId,
    type: "checkout.session.completed",
    data: { object: { metadata: { jobId } } },
  };
}

function setStripeEnv() {
  process.env.STRIPE_SECRET_KEY = "sk_test";
  process.env.STRIPE_PRICE_ID = "price_1";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";
}

describe("payment webhook (Stripe)", () => {
  beforeEach(() => {
    resetMockRedis();
    vi.clearAllMocks();
    delete process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_PRICE_ID;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    getJobMock.mockResolvedValue({ jobId: "job-1", paymentStatus: "pending" });
  });

  it("fail-closed quando Stripe não está configurado", async () => {
    const res = await call(makeReq("{}", { "stripe-signature": "sig" }));
    expect(res.status).toBe(503);
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("fail-closed quando STRIPE_WEBHOOK_SECRET ausente", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test";
    process.env.STRIPE_PRICE_ID = "price_1";
    const res = await call(makeReq("{}", { "stripe-signature": "sig" }));
    expect(res.status).toBe(503);
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("assinatura ausente retorna 400", async () => {
    setStripeEnv();
    const res = await call(makeReq("{}"));
    expect(res.status).toBe(400);
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("assinatura inválida retorna 400", async () => {
    setStripeEnv();
    constructEventMock.mockImplementation(() => {
      throw new Error("bad signature");
    });
    const res = await call(makeReq("{}", { "stripe-signature": "sig" }));
    expect(res.status).toBe(400);
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("checkout.session.completed marca job como pago", async () => {
    setStripeEnv();
    constructEventMock.mockReturnValue(completedEvent("job-1"));

    const res = await call(makeReq("{}", { "stripe-signature": "sig" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, jobId: "job-1", paymentStatus: "paid" });
    expect(setPaymentStatusMock).toHaveBeenCalledWith("job-1", "paid");
  });

  it("metadata sem jobId é ignorado", async () => {
    setStripeEnv();
    constructEventMock.mockReturnValue({
      id: "evt_x",
      type: "checkout.session.completed",
      data: { object: { metadata: {} } },
    });

    const res = await call(makeReq("{}", { "stripe-signature": "sig" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("job inexistente retorna 404", async () => {
    setStripeEnv();
    getJobMock.mockResolvedValue(null);
    constructEventMock.mockReturnValue(completedEvent("job-missing"));

    const res = await call(makeReq("{}", { "stripe-signature": "sig" }));
    expect(res.status).toBe(404);
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });

  it("evento repetido é ignorado (idempotência)", async () => {
    setStripeEnv();
    constructEventMock.mockReturnValue(completedEvent("job-1", "evt_dup"));

    const res1 = await call(makeReq("{}", { "stripe-signature": "sig" }));
    expect(res1.status).toBe(200);
    expect((await res1.json()).idempotent).toBeUndefined();

    const res2 = await call(makeReq("{}", { "stripe-signature": "sig" }));
    expect(res2.status).toBe(200);
    expect((await res2.json()).idempotent).toBe(true);

    expect(setPaymentStatusMock).toHaveBeenCalledTimes(1);
  });

  it("eventos não relacionados são ignorados", async () => {
    setStripeEnv();
    constructEventMock.mockReturnValue({ id: "evt_x", type: "customer.created", data: { object: {} } });

    const res = await call(makeReq("{}", { "stripe-signature": "sig" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ received: true });
    expect(setPaymentStatusMock).not.toHaveBeenCalled();
  });
});
