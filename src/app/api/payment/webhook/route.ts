import { NextRequest, NextResponse } from "next/server";
import { getJob, setPaymentStatus } from "@/lib/job-queue";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { getRedis, KEYS, TTL } from "@/lib/redis";

/**
 * Fixed Stripe webhook endpoint.
 *
 * Receives events from Stripe Dashboard.
 * Reads jobId from checkout.session.metadata.jobId.
 */
export async function POST(req: NextRequest) {
  // --- Config checks ---
  if (!isStripeConfigured()) {
    console.error("[payment] Stripe not configured");
    return NextResponse.json({ error: "Payment not configured" }, { status: 503 });
  }

  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!webhookSecret) {
    console.error("[payment] STRIPE_WEBHOOK_SECRET not configured");
    return NextResponse.json({ error: "Payment not configured" }, { status: 503 });
  }

  // --- Validate Stripe signature ---
  const signature = req.headers.get("stripe-signature");
  if (!signature) {
    return NextResponse.json({ error: "Missing stripe-signature header" }, { status: 400 });
  }

  const bodyText = await req.text();
  let event;
  try {
    const stripe = getStripe();
    event = stripe.webhooks.constructEvent(bodyText, signature, webhookSecret);
  } catch (err) {
    console.error("[payment] Webhook signature verification failed:", err instanceof Error ? err.message : err);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  // --- Handle checkout.session.completed ---
  if (event.type === "checkout.session.completed") {
    const session = event.data.object as any;
    const metadataJobId = session.metadata?.jobId;

    if (!metadataJobId) {
      console.warn("[payment] No jobId in metadata:", JSON.stringify(session.metadata));
      return NextResponse.json({ received: true });
    }

    // Idempotency: ignore duplicate events
    const eventId = event.id;
    const redis = getRedis();
    const eventKey = KEYS.paymentEvent(eventId);
    const alreadyProcessed = await redis.get(eventKey);
    if (alreadyProcessed) {
      return NextResponse.json({ ok: true, jobId: metadataJobId, paymentStatus: "paid", idempotent: true });
    }
    await redis.setex(eventKey, TTL.paymentEvent, "1");

    // Verify job exists before marking paid
    const job = await getJob(metadataJobId);
    if (!job) {
      console.warn("[payment] Job not found for webhook:", metadataJobId);
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    // Update job
    await setPaymentStatus(metadataJobId, "paid");

    console.log("[payment] Job marked as paid:", metadataJobId);
    return NextResponse.json({ ok: true, jobId: metadataJobId, paymentStatus: "paid" });
  }

  // Ignore other event types
  return NextResponse.json({ received: true });
}
