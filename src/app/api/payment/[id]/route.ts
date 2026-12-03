import { NextRequest, NextResponse } from "next/server";
import { getJob, setPaymentStatus } from "@/lib/job-queue";
import { createHmac, timingSafeEqual } from "crypto";
import { getRedis, KEYS, TTL } from "@/lib/redis";

/**
 * Payment confirmation webhook/endpoint.
 *
 * This is a hook ready for Stripe / MercadoPago integration.
 * Currently it simply marks the job as paid so the PDF download is unlocked.
 *
 * Body: { jobId: string, paymentStatus: "paid" | "pending" }
 * Header: x-payment-signature (HMAC-SHA256 of raw body with PAYMENT_WEBHOOK_SECRET)
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const jobId = id;

  // --- Secret required: fail closed if not configured ---
  const secret = process.env.PAYMENT_WEBHOOK_SECRET;
  if (!secret) {
    console.error("[payment] PAYMENT_WEBHOOK_SECRET not configured");
    return NextResponse.json({ error: "Payment not configured" }, { status: 503 });
  }

  // --- Validate signature on raw body ---
  const signature = req.headers.get("x-payment-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing signature" }, { status: 401 });
  }

  const bodyText = await req.text();
  const expected = createHmac("sha256", secret).update(bodyText).digest("hex");
  if (!timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  let body: { jobId?: string; paymentStatus?: string; eventId?: string };
  try {
    body = JSON.parse(bodyText);
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  // --- Cross-check body.jobId vs URL id ---
  if (body.jobId !== id) {
    return NextResponse.json({ error: "jobId mismatch" }, { status: 400 });
  }

  const paymentStatus = body.paymentStatus;
  if (paymentStatus !== "paid" && paymentStatus !== "pending") {
    return NextResponse.json({ error: "Invalid paymentStatus" }, { status: 400 });
  }

  // --- Idempotency: ignore duplicate events ---
  const eventId = body.eventId ?? `${jobId}:${Date.now()}`;
  const redis = getRedis();
  const eventKey = KEYS.paymentEvent(eventId);
  const alreadyProcessed = await redis.get(eventKey);
  if (alreadyProcessed) {
    return NextResponse.json({ ok: true, jobId, paymentStatus, idempotent: true });
  }
  await redis.setex(eventKey, TTL.paymentEvent, "1");

  // --- Update job ---
  await setPaymentStatus(jobId, paymentStatus as "paid" | "pending");

  return NextResponse.json({ ok: true, jobId, paymentStatus });
}
