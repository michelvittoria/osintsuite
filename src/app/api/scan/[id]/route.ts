import { NextRequest, NextResponse } from "next/server";
import { getJob } from "@/lib/job-queue";

function sanitizeResult(result: any, targetType: string) {
  if (!result) return null;
  const sanitized = { ...result };
  return sanitized;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const jobId = id;
  const job = await getJob(jobId);

  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  return NextResponse.json({
    jobId: job.jobId,
    domain: job.domain,
    targetType: job.targetType,
    status: job.status,
    modules: job.modules,
    result: sanitizeResult(job.result, job.targetType),
    error: job.error || null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  });
}