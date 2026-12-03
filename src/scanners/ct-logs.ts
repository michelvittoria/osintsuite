import type { CtLogsResult } from "@/lib/types";
import { assertSafeUrl } from "@/lib/safe-net";

const TIMEOUT = 30000;
const MAX_RETRIES = 4;
const RETRY_DELAY_MS = 2000;

const FALLBACK_URLS = [
  (domain: string) => `https://crt.sh/json?q=${encodeURIComponent(domain)}`,
  (domain: string) => `https://crt.sh/json?q=%25.${encodeURIComponent(domain)}&output=json`,
];

async function sleep(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

function jitter(ms: number): number {
  return ms + Math.floor(Math.random() * (ms * 0.2));
}

export async function scanCtLogs(domain: string): Promise<CtLogsResult> {
  let lastError: unknown;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    const url = FALLBACK_URLS[attempt % FALLBACK_URLS.length](domain);
    await assertSafeUrl(url);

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

      // 502/503/504 are transient server errors → retry. Other statuses are
      // likely permanent → fail fast.
      if (res.status >= 500 && res.status < 600) {
        lastError = new Error(`CT logs API returned HTTP ${res.status}`);
      } else {
        lastError = new Error(`CT logs API returned HTTP ${res.status}`);
        break;
      }
    } catch (e) {
      lastError = e;
    } finally {
      clearTimeout(timeoutId);
    }

    if (attempt < MAX_RETRIES) {
      await sleep(jitter(RETRY_DELAY_MS * (attempt + 1)));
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
