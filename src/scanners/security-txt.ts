import type { SecurityTxtResult } from "@/lib/types";
import { fetchTextFollowingRedirects } from "./fetch-text";

const TIMEOUT = 8000;

export async function scanSecurityTxt(domain: string): Promise<SecurityTxtResult> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), TIMEOUT);

  try {
    // Strategy 1: https://domain/.well-known/security.txt
    let result = await attemptFetch(`https://${domain}/.well-known/security.txt`, controller.signal);
    if (result && result.ok) return parseResult(result.body);

    // Strategy 2: https://domain/security.txt (RFC 9116 allows both)
    result = await attemptFetch(`https://${domain}/security.txt`, controller.signal);
    if (result && result.ok) return parseResult(result.body);

    // Strategy 3: http://domain/.well-known/security.txt
    result = await attemptFetch(`http://${domain}/.well-known/security.txt`, controller.signal);
    if (result && result.ok) return parseResult(result.body);

    // Strategy 4: http://domain/security.txt
    result = await attemptFetch(`http://${domain}/security.txt`, controller.signal);
    if (result && result.ok) return parseResult(result.body);

    // Strategy 5-6: www. prefix variants
    result = await attemptFetch(`https://www.${domain}/.well-known/security.txt`, controller.signal);
    if (result && result.ok) return parseResult(result.body);

    result = await attemptFetch(`https://www.${domain}/security.txt`, controller.signal);
    if (result && result.ok) return parseResult(result.body);

    return { exists: false, raw: "" };
  } catch (e) {
    if (e instanceof Error && e.name === "AbortError") {
      throw new Error("security.txt lookup timeout");
    }
    return { exists: false, raw: "" };
  } finally {
    clearTimeout(timeoutId);
  }
}

async function attemptFetch(url: string, signal: AbortSignal): Promise<{ ok: boolean; body: string } | null> {
  try {
    const res = await fetchTextFollowingRedirects(url, signal);
    return res ? { ok: res.ok, body: res.body } : null;
  } catch {
    return null;
  }
}

/** Minimal RFC 9116 security.txt parser. */
function parseResult(raw: string): SecurityTxtResult {
  const fields = parseSecurityTxt(raw);
  return {
    exists: true,
    contact: fields.contact || undefined,
    expires: fields.expires || undefined,
    encryption: fields.encryption || undefined,
    acknowledgments: fields.acknowledgments || undefined,
    policy: fields.policy || undefined,
    preferredLanguages: fields["preferred-languages"]?.split(",").map((s) => s.trim()),
    canonical: fields.canonical || undefined,
    raw,
  };
}

function parseSecurityTxt(raw: string): Record<string, string> {
  const fields: Record<string, string> = {};
  let currentKey = "";

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    if (/^\s/.test(line) && currentKey) {
      fields[currentKey] += "\n" + trimmed;
      continue;
    }

    const idx = trimmed.indexOf(":");
    if (idx === -1) continue;

    currentKey = trimmed.slice(0, idx).toLowerCase().trim();
    fields[currentKey] = trimmed.slice(idx + 1).trim();
  }

  return fields;
}
