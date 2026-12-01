import { getRedis } from "@/lib/redis";
import type { EmailValidationResult } from "@/lib/types";

const DISPOSABLE_DOMAINS = new Set([
  "tempmail.com", "throwaway.email", "guerrillamail.com", "mailinator.com",
  "yopmail.com", "sharklasers.com", "guerrillamailblock.com", "grr.la",
  "dispostable.com", "trashmail.com", "10minutemail.com", "temp-mail.org",
  "fakeinbox.com", "maildrop.cc", "discard.email", "getnada.com",
]);

const ROLE_PREFIXES = new Set([
  "admin", "administrator", "webmaster", "postmaster", "hostmaster",
  "info", "support", "sales", "contact", "help", "abuse", "noreply",
  "no-reply", "mailer-daemon", "root", "security", "marketing",
  "billing", "hr", "jobs", "careers", "legal", "compliance",
]);

export async function scanEmailValidation(email: string): Promise<EmailValidationResult> {
  const redis = getRedis();
  const cacheKey = `email:val:${email}`;
  const cached = await redis.get(cacheKey);
  if (cached) return JSON.parse(cached);

  const localPart = email.split("@")[0];
  const domain = email.split("@")[1].toLowerCase();

  // Syntax check
  const syntaxValid = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/.test(email);

  // MX lookup via DNS module
  let mxRecords: { priority: number; exchange: string }[] = [];
  try {
    const dns = await import("dns/promises");
    const mxResults = await dns.resolveMx(domain).catch(() => []);
    mxRecords = mxResults.map((r: any) => ({ priority: r.priority ?? 10, exchange: r.exchange }));
  } catch {
    // No MX — deliverable is false
  }

  const disposable = DISPOSABLE_DOMAINS.has(domain);
  const role = ROLE_PREFIXES.has(localPart.toLowerCase());
  const deliverable = mxRecords.length > 0 && !disposable;

  // Suggestions for common typos
  const suggestions: string[] = [];
  const domainParts = domain.split(".");
  if (domainParts.length >= 2) {
    const tld = domainParts.pop() || "";
    const base = domainParts.join(".");
    const swaps: Record<string, string[]> = {
      "gm": ["gmail.com"],
      "ya": ["yahoo.com"],
      "ho": ["hotmail.com"],
      "outl": ["outlook.com"],
      "proton": ["protonmail.com"],
    };
    for (const [prefix, correct] of Object.entries(swaps)) {
      if (base.startsWith(prefix) && base !== correct[0].split(".")[0]) {
        suggestions.push(`${base}.${tld}`);
      }
    }
  }

  const result: EmailValidationResult = {
    email,
    valid: syntaxValid && deliverable && !disposable,
    syntaxValid,
    deliverable,
    disposable,
    role,
    mx: mxRecords,
    domain,
    localPart,
    suggestions,
  };

  await redis.setex(cacheKey, 3600, JSON.stringify(result));
  return result;
}
