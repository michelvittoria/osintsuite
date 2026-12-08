import { NextRequest, NextResponse } from "next/server";
import { getJob, setPaymentStatus } from "@/lib/job-queue";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { validateOrigin } from "@/lib/authz";

export const runtime = "nodejs";

/**
 * Confirma um pagamento Stripe após o redirect do checkout.
 * Verifica a sessão no Stripe e marca o job como "paid" de forma síncrona.
 * Body: { sessionId, jobId }
 */
export async function POST(req: NextRequest) {
  // CSRF guard
  const origin = req.headers.get("origin");
  console.log("[checkout/confirm] origin:", origin, "APP_ORIGIN:", process.env.APP_ORIGIN);
  if (!validateOrigin(req)) {
    console.warn("[checkout/confirm] Origin rejected — origin:", origin);
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  if (!isStripeConfigured()) {
    console.error("[checkout/confirm] Stripe not configured");
    return NextResponse.json({ error: "Payment not configured" }, { status: 503 });
  }

  const { sessionId, jobId } = await req.json();
  console.log("[checkout/confirm] sessionId:", sessionId?.slice(0, 15), "jobId:", jobId);
  if (!sessionId || !jobId) {
    return NextResponse.json({ error: "Missing sessionId or jobId" }, { status: 400 });
  }

  try {
    const stripe = getStripe();
    const session = await stripe.checkout.sessions.retrieve(sessionId);
    console.log("[checkout/confirm] Stripe session payment_status:", session.payment_status);

    if (session.payment_status !== "paid") {
      return NextResponse.json(
        { error: "Payment not completed", payment_status: session.payment_status },
        { status: 400 }
      );
    }

    // Verifica que o job existe e pertence a esta sessão (metadata.jobId)
    const job = await getJob(jobId);
    if (!job) {
      console.warn("[checkout/confirm] Job not found:", jobId);
      return NextResponse.json({ error: "Job not found" }, { status: 404 });
    }

    if (session.metadata?.jobId && session.metadata.jobId !== jobId) {
      return NextResponse.json({ error: "Session jobId mismatch" }, { status: 400 });
    }

    // Marca como pago (idempotente)
    await setPaymentStatus(jobId, "paid");
    console.log("[checkout/confirm] Job marked as paid:", jobId);

    return NextResponse.json({ ok: true, jobId, paymentStatus: "paid" });
  } catch (e) {
    console.error("[checkout/confirm] failed:", e instanceof Error ? e.message : e);
    return NextResponse.json({ error: "Confirmation failed" }, { status: 500 });
  }
}
