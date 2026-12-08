import { NextRequest, NextResponse } from "next/server";
import { getJob, cancelJob } from "@/lib/job-queue";
import { getOrCreateSession } from "@/lib/session";
import { canAccessJob, validateOrigin } from "@/lib/authz";

/**
 * Allowlist of fields exposed per module. Anything not listed here is stripped
 * from the API response (prevents leaking raw whois, http bodies, headers,
 * cookies, auth headers, etc.).
 */
const MODULE_ALLOWLIST: Record<string, string[]> = {
  dns: ["records", "nameservers", "mx", "txt", "soa"],
  whois: [
    "registrar",
    "registrant",
    "createdDate",
    "updatedDate",
    "expiryDate",
    "nameservers",
    "status",
    "netRange",
    "cidr",
    "netName",
    "netHandle",
    "netType",
    "organization",
    "orgName",
    "orgId",
    "address",
    "city",
    "country",
    "regDate",
    "updated",
    "ref",
  ],
  ssl: ["subject", "issuer", "validFrom", "validTo", "daysRemaining", "serialNumber", "sans", "protocol"],
  http: ["status", "statusText", "server", "redirects", "finalUrl", "title", "headers"],
  ports: ["port", "open", "service", "banner"],
  subdomains: ["subdomain", "ips"],
  ipGeo: ["query", "country", "countryCode", "regionName", "city", "isp", "org", "asn", "timezone"],
  ctLogs: ["subdomains"],
  dnssec: ["hasDnssec", "algorithm", "keyTag", "digestType", "digest", "validated"],
  emailSecurity: ["spf", "dmarc", "dkim"],
  asnLookup: ["asns"],
  techFingerprint: ["technologies"],
  securityTxt: ["exists", "contact", "expires", "encryption", "acknowledgments", "policy", "preferredLanguages", "canonical", "raw"],
  robotsTxt: ["exists", "disallow", "allow", "sitemaps", "crawlDelay", "raw"],
  reverseIp: ["ip", "domains"],
  traceroute: ["hops"],
  cdnDetection: ["detected", "provider", "evidence", "cname", "headers"],
  wayback: ["snapshots", "total"],
  axfr: ["vulnerable", "nameservers"],
  emailHarvest: ["emails", "sources"],
  emailValidation: ["email", "valid", "syntaxValid", "deliverable", "disposable", "role", "mx", "domain", "localPart", "suggestions"],
  breachCheck: ["email", "breached", "breaches", "totalBreaches", "checked"],
  usernameEnum: ["username", "platforms", "foundCount", "notFoundCount", "errorCount", "checked"],
};

function sanitizeModule(name: string, value: any): any {
  if (value === null || value === undefined) return value;
  const allowed = MODULE_ALLOWLIST[name];
  if (!allowed) return null; // unknown module -> drop entirely
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeObject(item, allowed));
  }
  return sanitizeObject(value, allowed);
}

function sanitizeObject(obj: any, allowed: string[]): any {
  const out: Record<string, any> = {};
  for (const key of allowed) {
    if (key in obj) out[key] = obj[key];
  }
  return out;
}

function sanitizeResult(result: any, targetType: string): any {
  if (!result) return null;
  const sanitized: Record<string, any> = {
    domain: result.domain,
    targetType: result.targetType,
    scannedAt: result.scannedAt,
    errors: result.errors || {},
  };
  const modules: Record<string, any> = {};
  for (const [name, value] of Object.entries(result.modules || {})) {
    modules[name] = sanitizeModule(name, value);
  }
  sanitized.modules = modules;
  return sanitized;
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const jobId = id;

  const session = await getOrCreateSession(_req);
  const allowed = await canAccessJob(jobId, session.sessionId);
  if (!allowed) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const job = await getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  return NextResponse.json({
    jobId: job.jobId,
    domain: job.domain,
    targetType: job.targetType,
    status: job.status,
    paymentStatus: job.paymentStatus,
    modules: job.modules,
    result: sanitizeResult(job.result, job.targetType),
    error: job.error || null,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  });
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const jobId = id;

  // CSRF: validate Origin on mutating endpoint
  if (!validateOrigin(_req)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }

  const session = await getOrCreateSession(_req);
  const allowed = await canAccessJob(jobId, session.sessionId);
  if (!allowed) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  const job = await getJob(jobId);
  if (!job) {
    return NextResponse.json({ error: "Job not found" }, { status: 404 });
  }

  if (job.status !== "running" && job.status !== "pending") {
    return NextResponse.json(
      { error: "Job is not running", status: job.status },
      { status: 409 }
    );
  }

  await cancelJob(jobId);
  return NextResponse.json({ jobId: jobId, status: "cancelled" });
}
