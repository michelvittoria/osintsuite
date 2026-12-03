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

let warnedMissingOrigin = false;

/**
 * CSRF protection: validate Origin header against allowed origin.
 * Only required for mutating endpoints (POST, DELETE).
 *
 * In production (NODE_ENV=production), a missing APP_ORIGIN causes rejection
 * instead of allow-all (fail-closed). A one-time warning is logged at first
 * use without crashing the process.
 */
export function validateOrigin(req: Request): boolean {
  const allowed = process.env.APP_ORIGIN;

  if (!allowed) {
    if (process.env.NODE_ENV === "production") {
      if (!warnedMissingOrigin) {
        warnedMissingOrigin = true;
        console.warn(
          "[authz] APP_ORIGIN not set in production — rejecting all mutating requests (fail-closed). " +
            "Set APP_ORIGIN to your public URL."
        );
      }
      return false;
    }
    return true; // dev: no config = allow
  }

  const origin = req.headers.get("origin");
  if (!origin) return false;
  return origin === allowed;
}
