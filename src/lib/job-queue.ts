import { getRedis, KEYS, TTL } from "@/lib/redis";
import type { JobState, ScanResult, ModuleStatus, TargetType, PaymentStatus } from "@/lib/types";
import { runScan, ModuleName, MODULES, IP_MODULES, EMAIL_MODULES, USERNAME_MODULES } from "@/scanners";

const JOB_TIMEOUT = 60000; // 60s max per job

function modulesFor(targetType: TargetType): ModuleName[] {
  if (targetType === "ip") return IP_MODULES;
  if (targetType === "email") return EMAIL_MODULES;
  if (targetType === "username") return USERNAME_MODULES;
  return MODULES;
}

export async function createJob(value: string, targetType: TargetType, ownerId?: string): Promise<string> {
  const redis = getRedis();
  const jobId = crypto.randomUUID();
  const now = Date.now();

  const modules = modulesFor(targetType);

  const job: JobState = {
    jobId,
    domain: value,
    targetType,
    status: "pending",
    modules: Object.fromEntries(modules.map((m) => [m, "pending"])),
    paymentStatus: "pending",
    ownerId,
    createdAt: now,
    updatedAt: now,
  };

  await redis.setex(KEYS.job(jobId), TTL.job, JSON.stringify(job));
  return jobId;
}

export async function getJob(jobId: string): Promise<JobState | null> {
  const redis = getRedis();
  const data = await redis.get(KEYS.job(jobId));
  return data ? JSON.parse(data) : null;
}

export async function updateJob(jobId: string, updates: Partial<JobState>): Promise<void> {
  const redis = getRedis();
  const existing = await getJob(jobId);
  if (!existing) return;

  const updated: JobState = {
    ...existing,
    ...updates,
    modules: { ...existing.modules, ...(updates.modules ?? {}) },
    updatedAt: Date.now(),
  };
  await redis.setex(KEYS.job(jobId), TTL.job, JSON.stringify(updated));
}

export async function setJobResult(jobId: string, result: ScanResult): Promise<void> {
  // Derive final module statuses from the result so the UI never shows a
  // module stuck at "running" after the job completes.
  const modules: Record<string, ModuleStatus> = {};
  const activeModules = modulesFor(result.targetType);
  for (const name of activeModules) {
    modules[name] = result.errors[name] ? "error" : "done";
  }
  await updateJob(jobId, { status: "done", result, modules });
}

export async function setJobError(jobId: string, error: string): Promise<void> {
  await updateJob(jobId, { status: "error", error });
}

export async function setPaymentStatus(jobId: string, paymentStatus: PaymentStatus): Promise<void> {
  await updateJob(jobId, { paymentStatus });
}

export async function cancelJob(jobId: string): Promise<void> {
  await updateJob(jobId, { status: "cancelled" });
}

export async function isJobCancelled(jobId: string): Promise<boolean> {
  const job = await getJob(jobId);
  return job?.status === "cancelled";
}

export async function processJob(jobId: string): Promise<void> {
  const job = await getJob(jobId);
  if (!job || job.status !== "pending") return;

  await updateJob(jobId, { status: "running" });

  const timeoutPromise = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error("Job timeout")), JOB_TIMEOUT)
  );

  try {
    const result = await Promise.race([
      runScan(job.domain, job.targetType, async (module, status) => {
        await updateJob(jobId, {
          modules: { [module]: status },
        });
      }, jobId),
      timeoutPromise,
    ]);

    // Check if job was cancelled during scan (e.g., user clicked Stop).
    // If so, persist partial results but keep the "cancelled" status so the
    // UI can render whatever modules finished before the user stopped it.
    const currentJob = await getJob(jobId);
    if (currentJob?.status === "cancelled") {
      const modules: Record<string, ModuleStatus> = {};
      const activeModules = modulesFor(result.targetType);
      for (const name of activeModules) {
        const status = (currentJob.modules as Record<string, ModuleStatus>)[name];
        modules[name] = status === "done" || status === "error" ? status : "pending";
      }
      await updateJob(jobId, { result, modules });
      return;
    }

    await setJobResult(jobId, result);
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Unknown error";
    await setJobError(jobId, msg);
  }
}

export async function startWorker(): Promise<void> {
  setInterval(async () => {
    const redis = getRedis();
    const keys = await redis.keys("job:*");
    for (const key of keys) {
      const jobId = key.replace("job:", "");
      const job = await getJob(jobId);
      if (job && job.status === "pending") {
        processJob(jobId).catch(console.error);
      }
    }
  }, 1000);
}