import { NextRequest, NextResponse } from "next/server";
import { getJob, setPaymentStatus } from "@/lib/job-queue";

/**
 * Payment confirmation webhook/endpoint.
 *
 * This is a hook ready for Stripe / MercadoPago integration.
 * Currently it simply marks the job as paid so the PDF download is unlocked.
 *
 * Body: { jobId: string, paymentStatus: "paid" | "pending" }
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const jobId = id;

  const job = await getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  let body: { paymentStatus?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid body" }, { status: 400 });
  }

  const paymentStatus = body.paymentStatus;
  if (paymentStatus !== "paid" && paymentStatus !== "pending") {
    return NextResponse.json({ error: "Invalid paymentStatus" }, { status: 400 });
  }

  await setPaymentStatus(jobId, paymentStatus as "paid" | "pending");

  return NextResponse.json({ ok: true, jobId, paymentStatus });
}
