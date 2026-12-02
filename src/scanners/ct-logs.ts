import type { CtLogsResult } from "@/lib/types";
import { assertSafeUrl } from "@/lib/safe-net";

const TIMEOUT = 30000;
const MAX_RETRIES = 2;
const RETRY_DELAY_MS = 2000;

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

export async function scanCtLogs(domain: string): Promise<CtLogsResult> {
  const url = `https://crt.sh/json?q=${encodeURIComponent(domain)}`;
  await assertSafeUrl(url);

  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), TIMEOUT);

    try {
      const res = await fetch(url, {
        signal: controller.signal,
        headers: { "User-Agent": "OSINT-Suite/1.0" },
      });

      if (res.ok) {
        const entries: CtLogEntry[] = await res.json();

        // Extract unique subdomains from name_value and subject_name fields.
        const subdomains = new Set<string>();
        for (const entry of entries) {
          for (const field of [entry.name_value, entry.subject_name]) {
            if (!field) continue;
            for (const line of field.split("\n")) {
              const normalized = line.trim().replace(/\.$/, "").toLowerCase();
              if (normalized && normalized !== domain) {
                subdomains.add(normalized);
              }
            }
          }
        }

        return { subdomains: Array.from(subdomains).sort() };
      }

      lastError = new Error(`CT logs API returned HTTP ${res.status}`);
    } catch (e) {
      lastError = e;
    } finally {
      clearTimeout(timeoutId);
    }

    if (attempt < MAX_RETRIES) {
      await sleep(RETRY_DELAY_MS * (attempt + 1));
    }
  }

  const err = lastError;
  if (err instanceof Error && err.name === "AbortError") {
    throw new Error("CT logs lookup timeout");
  }
  throw new Error(`CT logs error: ${err instanceof Error ? err.message : "unknown"}`);
}

interface CtLogEntry {
  name_value?: string;
  subject_name?: string;
}
