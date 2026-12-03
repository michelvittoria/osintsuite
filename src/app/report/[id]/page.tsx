"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Loader2, Printer, ArrowLeft } from "lucide-react";
import type { JobState, TargetType } from "@/lib/types";
import { useTranslation } from "@/i18n";

export default function ReportPage() {
  const params = useParams();
  const jobId = params.id as string;
  const { t } = useTranslation();
  const [job, setJob] = useState<JobState | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/scan/${jobId}`, { credentials: "same-origin" })
      .then((res) => {
        if (!res.ok) throw new Error("not found");
        return res.json();
      })
      .then((data) => {
        if (!cancelled) setJob(data);
      })
      .catch(() => {
        if (!cancelled) setError(t("error.notFound"));
      });
    return () => {
      cancelled = true;
    };
  }, [jobId, t]);

  if (error) {
    return (
      <main className="min-h-screen flex items-center justify-center p-6">
        <p className="text-destructive mono">{error}</p>
      </main>
    );
  }

  if (!job || !job.result) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </main>
    );
  }

  const r = job.result;
  const scannedAt = new Date(r.scannedAt).toLocaleString();

  // Show only modules relevant to this target type.
  const MODULES_BY_TYPE: Record<TargetType, string[]> = {
    domain: ["dns","whois","ssl","http","ports","subdomains","ctLogs","securityTxt","robotsTxt","dnssec","emailSecurity","asnLookup","techFingerprint","cdnDetection","reverseIp","traceroute","wayback","axfr","emailHarvest"],
    ip: ["dns","whois","ssl","http","ports","ipGeo","traceroute","reverseIp","cdnDetection","wayback"],
    email: ["emailValidation","breachCheck"],
    username: ["usernameEnum"],
  };
  const relevantModules = MODULES_BY_TYPE[r.targetType] ?? Object.keys(r.modules);

  return (
    <main className="min-h-screen bg-white text-black print:bg-white">
      {/* Toolbar — hidden on print */}
      <div className="print:hidden sticky top-0 z-10 flex items-center justify-between gap-3 px-6 py-3 bg-neutral-100 border-b border-neutral-300">
        <a
          href={`/scan/${jobId}`}
          className="flex items-center gap-2 text-sm text-neutral-700 hover:text-black"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("report.back")}
        </a>
        <button
          onClick={() => window.print()}
          className="flex items-center gap-2 px-4 py-2 bg-black text-white rounded text-sm hover:bg-neutral-800"
        >
          <Printer className="h-4 w-4" />
          {t("report.print")}
        </button>
      </div>

      <article className="max-w-4xl mx-auto px-8 py-10 print:px-0 print:py-0">
        {/* Header */}
        <header className="border-b-2 border-black pb-4 mb-6">
          <div className="flex items-baseline justify-between">
            <h1 className="text-2xl font-bold tracking-tight">OSINT SUITE</h1>
            <span className="text-xs text-neutral-500">{t("report.title")}</span>
          </div>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div>
              <span className="text-neutral-500">{t("report.target")}: </span>
              <span className="font-mono font-semibold break-all">{r.domain}</span>
            </div>
            <div>
              <span className="text-neutral-500">{t("report.type")}: </span>
              <span className="font-mono uppercase">{r.targetType}</span>
            </div>
            <div>
              <span className="text-neutral-500">{t("report.scannedAt")}: </span>
              <span className="font-mono">{scannedAt}</span>
            </div>
            <div>
              <span className="text-neutral-500">{t("report.jobId")}: </span>
              <span className="font-mono text-xs">{jobId}</span>
            </div>
          </div>
        </header>

        {/* Modules */}
        <div className="space-y-6">
          {relevantModules.map((name) => {
            const data = r.modules[name as keyof typeof r.modules];
            if (data == null) return null;
            return (
              <section key={name} className="break-inside-avoid">
                <h2 className="text-sm font-bold uppercase tracking-wide border-b border-neutral-300 pb-1 mb-2">
                  {t(`label.${name}`)}
                </h2>
                <pre className="text-xs font-mono whitespace-pre-wrap break-all bg-neutral-50 p-3 rounded border border-neutral-200">
                  {JSON.stringify(data, null, 2)}
                </pre>
              </section>
            );
          })}
        </div>

        {/* Errors */}
        {Object.keys(r.errors).length > 0 && (
          <section className="mt-6 break-inside-avoid">
            <h2 className="text-sm font-bold uppercase tracking-wide border-b border-neutral-300 pb-1 mb-2">
              {t("report.errors")}
            </h2>
            <ul className="text-xs font-mono space-y-1">
              {Object.entries(r.errors).map(([mod, msg]) => (
                <li key={mod}>
                  <span className="font-semibold">{mod}:</span> {msg}
                </li>
              ))}
            </ul>
          </section>
        )}

        <footer className="mt-10 pt-4 border-t border-neutral-300 text-xs text-neutral-500">
          {t("report.footer")}
        </footer>
      </article>
    </main>
  );
}
