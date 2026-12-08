import { cookies } from "next/headers";
import { getJob } from "@/lib/job-queue";
import type { JobState, TargetType } from "@/lib/types";
import { notFound } from "next/navigation";
import { ArrowLeft, Printer } from "lucide-react";
import { getDict } from "@/i18n";

const MODULES_BY_TYPE: Record<TargetType, string[]> = {
  domain: ["dns","whois","ssl","http","ports","subdomains","ctLogs","securityTxt","robotsTxt","dnssec","emailSecurity","asnLookup","techFingerprint","cdnDetection","reverseIp","traceroute","wayback","axfr","emailHarvest"],
  ip: ["dns","whois","ssl","http","ports","ipGeo","traceroute","reverseIp","cdnDetection","wayback"],
  email: ["emailValidation","breachCheck"],
  username: ["usernameEnum"],
};

export default async function ReportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const jobId = id;
  const cookieLocale = (await cookies()).get("NEXT_LOCALE")?.value;
  const locale = cookieLocale === "en" || cookieLocale === "pt" ? cookieLocale : "pt";
  const dict = await getDict(locale);
  const t = (key: string) => dict[key] || key;

  const job: JobState | null = await getJob(jobId);
  if (!job || !job.result) {
    notFound();
  }

  const r = job.result;
  const scannedAt = new Date(r.scannedAt).toLocaleString();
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
