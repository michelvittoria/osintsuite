import { getJob } from "./job-queue";

/**
 * Authorization check: does the given session own the job?
 * Returns false (not 403) to avoid leaking job existence (IDOR mitigation).
 */
export async function canAccessJob(jobId: string, sessionId: string): Promise<boolean> {
  const job = await getJob(jobId);
  if (!job) return false;
  if (!job.ownerId) return false; // legacy jobs without owner are not accessible
  return job.ownerId === sessionId;
}

/**
 * CSRF protection: validate Origin header against allowed origin.
 * Only required for mutating endpoints (POST, DELETE).
 */
export function validateOrigin(req: Request): boolean {
  const allowed = process.env.APP_ORIGIN;
  if (!allowed) return true; // no config = allow (dev)
  const origin = req.headers.get("origin");
  if (!origin) return false;
  return origin === allowed;
}
