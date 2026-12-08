import { NextRequest, NextResponse } from "next/server";
import { getJob } from "@/lib/job-queue";
import { getStripe, isStripeConfigured } from "@/lib/stripe";
import { validateOrigin } from "@/lib/authz";

export const runtime = "nodejs";

/**
 * Creates a Stripe Checkout Session for PDF download of a scan job.
 * Returns { url } — frontend redirects user to Stripe hosted checkout.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  // CSRF guard
  if (!validateOrigin(req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const { id } = await params;
  const jobId = id;

  // --- Config checks ---
  if (!isStripeConfigured()) {
    return NextResponse.json(
      { error: "Payment not configured" },
      { status: 503 }
    );
  }

  // --- Validate job exists and is done ---
  const job = await getJob(jobId);
  if (!job || !job.result) {
    return NextResponse.json({ error: "Job not found or incomplete" }, { status: 404 });
  }

  // Already paid? Skip checkout.
  if (job.paymentStatus === "paid") {
    return NextResponse.json({ url: `/api/export/${jobId}?format=pdf` });
  }

  try {
    const stripe = getStripe();

    const session = await stripe.checkout.sessions.create({
      mode: "payment",
      line_items: [
        {
          price: process.env.STRIPE_PRICE_ID!,
          quantity: 1,
        },
      ],
      metadata: {
        jobId,
        domain: job.domain,
        targetType: job.targetType,
      },
      success_url: `${process.env.NEXT_PUBLIC_APP_URL}/scan/${jobId}?paid=1&session_id={{CHECKOUT_SESSION_ID}}`,
      cancel_url: `${process.env.NEXT_PUBLIC_APP_URL}/scan/${jobId}`,
      customer_creation: "if_required",
    });

    return NextResponse.json({ url: session.url });
  } catch (e) {
    console.error("[checkout] Stripe session creation failed:", e instanceof Error ? e.message : e);
    return NextResponse.json(
      { error: "Failed to create checkout session" },
      { status: 500 }
    );
  }
}
