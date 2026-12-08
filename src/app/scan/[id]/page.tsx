"use client";

import { useEffect, useRef, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import {
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowLeft,
  Download,
  Globe,
  Shield,
  Server,
  Network,
  Search,
  FileText,
  Terminal,
  MapPin,
  GitBranch,
  FileKey,
  Bot,
  Key,
  Mail,
  Waypoints,
  Cpu,
  Share2,
  Route,
  Clock as ClockIcon,
  Database,
  MailSearch,
  User,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import type { JobState, ModuleStatus, ScanResult } from "@/lib/types";
import { useTranslation } from "@/i18n";

const MODULE_ICONS: Record<string, React.ReactNode> = {
  dns: <Globe className="h-3.5 w-3.5" />,
  whois: <FileText className="h-3.5 w-3.5" />,
  ssl: <Shield className="h-3.5 w-3.5" />,
  http: <Server className="h-3.5 w-3.5" />,
  ports: <Network className="h-3.5 w-3.5" />,
  subdomains: <Search className="h-3.5 w-3.5" />,
  ipGeo: <MapPin className="h-3.5 w-3.5" />,
  ctLogs: <GitBranch className="h-3.5 w-3.5" />,
  securityTxt: <FileKey className="h-3.5 w-3.5" />,
  robotsTxt: <Bot className="h-3.5 w-3.5" />,
  dnssec: <Key className="h-3.5 w-3.5" />,
  emailSecurity: <Mail className="h-3.5 w-3.5" />,
  asnLookup: <Waypoints className="h-3.5 w-3.5" />,
  techFingerprint: <Cpu className="h-3.5 w-3.5" />,
  cdnDetection: <Server className="h-3.5 w-3.5" />,
  reverseIp: <Share2 className="h-3.5 w-3.5" />,
  traceroute: <Route className="h-3.5 w-3.5" />,
  wayback: <ClockIcon className="h-3.5 w-3.5" />,
  axfr: <Database className="h-3.5 w-3.5" />,
  emailHarvest: <MailSearch className="h-3.5 w-3.5" />,
  emailValidation: <Mail className="h-3.5 w-3.5" />,
  breachCheck: <Shield className="h-3.5 w-3.5" />,
  usernameEnum: <User className="h-3.5 w-3.5" />,
};

export default function ScanPage() {
  const params = useParams();
  const router = useRouter();
  const jobId = params.id as string;
  const { t } = useTranslation();

  const [job, setJob] = useState<JobState | null>(null);
  const [error, setError] = useState("");
  const [activeTab, setActiveTab] = useState<string>("dns");
  const [showPdfPaywall, setShowPdfPaywall] = useState(false);
  const [checkoutLoading, setCheckoutLoading] = useState(false);
  const [checkoutError, setCheckoutError] = useState("");
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);

  // After returning from Stripe (?paid=1 or ?session_id=...), confirm payment then download PDF.
  useEffect(() => {
    if (typeof window === "undefined") return;
    const url = new URL(window.location.href);
    const hasPaid = url.searchParams.get("paid") === "1";
    const sessionId = url.searchParams.get("session_id");
    if (hasPaid || sessionId) {
      url.searchParams.delete("paid");
      url.searchParams.delete("session_id");
      window.history.replaceState({}, "", url.toString());
      confirmAndDownload(sessionId || "");
    }
  }, [jobId]);

  const downloadPdf = async () => {
    const pdfRes = await fetch(`/api/export/${jobId}?format=pdf`, {
      credentials: "same-origin",
    });
    if (!pdfRes.ok) {
      console.error("[pdf] Download failed:", pdfRes.status);
      return false;
    }
    const blob = await pdfRes.blob();
    const url = window.URL.createObjectURL(blob);

    // Show PDF inline on the page (works even with popup blockers).
    setPdfUrl(url);

    // Also trigger a file download.
    const a = document.createElement("a");
    a.href = url;
    a.download = `${jobId}-scan.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    return true;
  };

  const confirmAndDownload = async (sessionId: string) => {
    try {
      // Confirm payment synchronously (webhook may not have arrived yet).
      if (sessionId) {
        const confirmRes = await fetch(`/api/checkout/confirm`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sessionId, jobId }),
          credentials: "same-origin",
        });
        if (!confirmRes.ok) {
          const errBody = await confirmRes.json().catch(() => ({}));
          console.error("[pdf] Confirm failed:", confirmRes.status, errBody);
          setCheckoutError(t("export.paywallError"));
          return;
        }
      }

      // Refresh local job state so paywall check sees paymentStatus === "paid".
      // Retry a few times: the webhook may land slightly after the redirect.
      for (let attempt = 0; attempt < 5; attempt++) {
        const jobRes = await fetch(`/api/scan/${jobId}`, { credentials: "same-origin" });
        if (jobRes.ok) {
          const jobData = await jobRes.json();
          setJob(jobData);
          if (jobData.paymentStatus === "paid") {
            await downloadPdf();
            return;
          }
        }
        await new Promise((r) => setTimeout(r, 1000));
      }
      console.error("[pdf] Payment not confirmed after retries");
      setCheckoutError(t("export.paywallError"));
    } catch (e) {
      console.error("[pdf] Download error:", e);
      setCheckoutError(t("export.paywallError"));
    }
  };

  const handleCheckout = async () => {
    setCheckoutLoading(true);
    setCheckoutError("");
    try {
      const res = await fetch(`/api/checkout/${jobId}`, {
        method: "POST",
        credentials: "same-origin",
      });
      const data = await res.json();
      if (!res.ok || !data.url) {
        setCheckoutError(t("export.paywallError"));
        return;
      }
      window.location.href = data.url;
    } catch {
      setCheckoutError(t("export.paywallError"));
    } finally {
      setCheckoutLoading(false);
    }
  };

  const handleStop = async () => {
    try {
      await fetch(`/api/scan/${jobId}`, { method: "DELETE", credentials: "same-origin" });
    } catch {
      // Ignore — server may already be processing
    }
  };

  useEffect(() => {
    let cancelled = false;
    let interval: NodeJS.Timeout;

    const poll = async () => {
      try {
        const res = await fetch(`/api/scan/${jobId}`, { credentials: "same-origin" });
        if (!res.ok) {
          if (res.status === 404) {
            setError(t("error.notFound"));
            clearInterval(interval);
            return;
          }
          throw new Error("Failed to fetch");
        }
        const data = await res.json();
        if (cancelled) return;
        setJob(data);
        // Set default active tab based on target type
        if (data.result?.targetType === "email") {
          setActiveTab("emailValidation");
        } else if (data.result?.targetType === "ip") {
          setActiveTab("ipGeo");
        } else if (data.result?.targetType === "username") {
          setActiveTab("usernameEnum");
        } else {
          setActiveTab("dns");
        }

        if (data.status === "done" || data.status === "error" || data.status === "cancelled") {
          clearInterval(interval);
        }
      } catch {
        if (!cancelled) setError(t("error.connection"));
      }
    };

    poll();
    interval = setInterval(poll, 1000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [jobId, t]);

  if (error) {
    return (
      <main className="min-h-screen flex items-center justify-center px-4">
        <div className="text-center panel p-6 sm:p-8 max-w-md w-full">
          <XCircle className="h-12 w-12 text-primary mx-auto mb-4" />
          <h1 className="text-xl font-bold mb-2">{t("scan.errorTitle")}</h1>
          <p className="text-muted-foreground mb-6 mono text-sm">{error}</p>
          <button
            onClick={() => router.push("/")}
            className="px-6 py-2.5 bg-primary text-primary-foreground rounded font-medium hover:shadow-[0_0_20px_hsl(var(--signal)/0.4)] transition-all"
          >
            {t("scan.backToSearch")}
          </button>
        </div>
      </main>
    );
  }

  if (!job) {
    return (
      <main className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-3" />
          <p className="label">{t("scan.connecting")}</p>
        </div>
      </main>
    );
  }

  const isDone = job.status === "done";
  const isError = job.status === "error";
  const isCancelled = job.status === "cancelled";
  const doneCount = Object.values(job.modules).filter((s) => s === "done").length;
  const totalCount = Object.keys(job.modules).length;

  return (
    <main className="min-h-screen px-4 sm:px-6 py-6 sm:py-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between mb-6 gap-4 flex-wrap">
        <div className="flex items-center gap-3 sm:gap-4 min-w-0">
          <button
            onClick={() => router.push("/")}
            className="p-2 border border-border hover:border-primary/50 hover:bg-secondary rounded transition-colors flex-shrink-0"
            aria-label={t("scan.back")}
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div className="min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <Terminal className="h-4 w-4 text-primary" />
              <span className="label">{t("scan.target")}</span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold tracking-tight break-all">{job.domain}</h1>
            <p className="text-xs text-muted-foreground mono mt-1">
              {isDone
                ? `${t("scan.complete")} — ${doneCount}/${totalCount} ${t("scan.modules")}`
                : isError
                ? t("error.scanFailed")
                : `${t("scan.scanning")} — ${doneCount}/${totalCount} ${t("scan.modules")}`}
            </p>
          </div>
        </div>

        {isDone && (
          <div className="flex gap-2 w-full sm:w-auto">
            <a
              href={`/api/export/${jobId}?format=json`}
              className="flex items-center justify-center gap-2 px-3 py-2 border border-border hover:border-primary/50 hover:bg-secondary rounded text-xs mono transition-colors flex-1 sm:flex-none"
            >
              <Download className="h-3.5 w-3.5" />
              {t("export.json")}
            </a>
            <a
              href={`/api/export/${jobId}?format=csv`}
              className="flex items-center justify-center gap-2 px-3 py-2 border border-border hover:border-primary/50 hover:bg-secondary rounded text-xs mono transition-colors flex-1 sm:flex-none"
            >
              <Download className="h-3.5 w-3.5" />
              {t("export.csv")}
            </a>
            <button
              onClick={async () => {
                if (job?.paymentStatus === "paid") {
                  await downloadPdf();
                } else {
                  setShowPdfPaywall(true);
                }
              }}
              className="flex items-center justify-center gap-2 px-3 py-2 border border-border hover:border-primary/50 hover:bg-secondary rounded text-xs mono transition-colors flex-1 sm:flex-none"
            >
              <FileText className="h-3.5 w-3.5" />
              {t("export.pdf")}
            </button>
          </div>
        )}

        {/* PDF viewer inline (shown after successful download) */}
        {pdfUrl && (
          <div className="mt-6 w-full max-w-4xl mx-auto border border-border rounded-lg overflow-hidden shadow-sm">
            <iframe
              className="w-full h-[600px] block"
              title="PDF preview"
              src={pdfUrl}
            />
          </div>
        )}

        {!isDone && !isError && !isCancelled && (
          <button
            onClick={handleStop}
            className="flex items-center gap-2 px-3 py-2 border border-destructive/30 bg-destructive/10 text-destructive rounded text-xs mono hover:bg-destructive/20 transition-colors"
          >
            <XCircle className="h-3.5 w-3.5" />
            {t("scan.stopAnalysis")}
          </button>
        )}
      </div>

      {/* Progress bar */}
      {!isDone && !isError && !isCancelled && (
        <div className="mb-6 h-1 bg-secondary rounded overflow-hidden relative">
          <div
            className="h-full bg-primary transition-all duration-500"
            style={{ width: `${(doneCount / totalCount) * 100}%` }}
          />
        </div>
      )}

      {/* Running / Cancelled status messages */}
      {!isDone && !isError && !isCancelled && (
        <div className="mb-6 p-3 border border-primary/30 bg-primary/5 rounded text-sm text-primary mono">
          {t("scan.running")}
        </div>
      )}

      {isCancelled && (
        <div className="mb-6 p-3 border border-destructive/30 bg-destructive/10 rounded text-sm text-destructive mono">
          {t("scan.cancelled")}
        </div>
      )}

      {/* Module status grid */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2 mb-8">
        {Object.entries(job.modules).map(([name, status]) => {
          const clickable = status === "done" || status === "error";
          return (
            <button
              key={name}
              type="button"
              disabled={!clickable}
              onClick={() => clickable && setActiveTab(name)}
              className={`flex items-center gap-2 px-3 py-2.5 rounded border text-xs mono transition-colors text-left ${
                status === "done"
                  ? "border-primary/30 bg-primary/5 text-primary hover:bg-primary/10"
                  : status === "error"
                  ? "border-destructive/30 bg-destructive/5 text-destructive hover:bg-destructive/10"
                  : status === "running"
                  ? "border-primary/50 bg-primary/10 text-primary animate-signal"
                  : "border-border text-muted-foreground"
              } ${clickable ? "cursor-pointer" : "cursor-default"}`}
            >
              {status === "done" ? (
                <CheckCircle2 className="h-3.5 w-3.5 flex-shrink-0" />
              ) : status === "error" ? (
                <XCircle className="h-3.5 w-3.5 flex-shrink-0 text-primary" />
              ) : status === "running" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin flex-shrink-0" />
              ) : (
                <Clock className="h-3.5 w-3.5 flex-shrink-0" />
              )}
              <span className="truncate">{t(`label.${name}`)}</span>
            </button>
          );
        })}
      </div>

      {isError && (
        <div className="p-4 border border-destructive/30 bg-destructive/10 rounded text-destructive mb-6 mono text-sm">
          {job.error || t("error.scanFailed")}
        </div>
      )}

      {/* Results */}
      {isDone && job.result && (
        <ResultView result={job.result} activeTab={activeTab} setActiveTab={setActiveTab} />
      )}

      {isCancelled && job.result && (
        <div className="space-y-4">
          <div className="p-3 border border-destructive/30 bg-destructive/10 rounded text-sm text-destructive mono">
            {t("scan.stoppedMessage")}
          </div>
          <ResultView
            result={job.result}
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            moduleStatuses={job.modules}
          />
        </div>
      )}

      {/* PDF Paywall Modal */}
      {showPdfPaywall && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-background border border-border rounded-lg p-6 max-w-sm w-full shadow-xl">
            <h2 className="text-lg font-bold mb-2">{t("export.paywallTitle")}</h2>
            <p className="text-sm text-muted-foreground mb-6 leading-relaxed">
              {t("export.paywallBody")}
            </p>
            <div className="flex gap-3">
              <button
                onClick={() => setShowPdfPaywall(false)}
                className="flex-1 px-4 py-2 border border-border rounded text-sm hover:bg-secondary transition-colors"
              >
                {t("export.paywallClose")}
              </button>
              <button
                onClick={handleCheckout}
                disabled={checkoutLoading}
                className="flex-1 px-4 py-2 bg-primary text-primary-foreground rounded text-sm font-medium hover:shadow-[0_0_20px_hsl(var(--signal)/0.4)] transition-all disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {checkoutLoading ? t("export.paywallProcessing") : t("export.paywallBtn")}
              </button>
              {checkoutError && (
                <span className="text-xs text-destructive mt-2 block">{checkoutError}</span>
              )}
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function ResultView({
  result,
  activeTab,
  setActiveTab,
  moduleStatuses,
}: {
  result: ScanResult;
  activeTab: string;
  setActiveTab: (t: string) => void;
  moduleStatuses?: Record<string, ModuleStatus>;
}) {
  const { t } = useTranslation();
  const tabBarRef = useRef<HTMLDivElement>(null);
  const tabs = [
    ...(result.targetType === "email"
      ? [
          { id: "emailValidation", label: t("tab.emailValidation"), data: result.modules.emailValidation },
          { id: "breachCheck", label: t("tab.breachCheck"), data: result.modules.breachCheck },
        ]
      : result.targetType === "username"
      ? [
          { id: "usernameEnum", label: t("tab.usernameEnum"), data: result.modules.usernameEnum },
        ]
      : [
          { id: "dns", label: t("tab.dns"), data: result.modules.dns },
          { id: "whois", label: t("tab.whois"), data: result.modules.whois },
          { id: "ssl", label: t("tab.ssl"), data: result.modules.ssl },
          { id: "http", label: t("tab.http"), data: result.modules.http },
          { id: "ports", label: t("tab.ports"), data: result.modules.ports },
          ...(result.targetType === "ip"
            ? [{ id: "ipGeo", label: t("tab.ipGeo"), data: result.modules.ipGeo }]
            : [
                { id: "subdomains", label: t("tab.subdomains"), data: result.modules.subdomains },
                { id: "ctLogs", label: t("tab.ctLogs"), data: result.modules.ctLogs },
                { id: "securityTxt", label: t("tab.securityTxt"), data: result.modules.securityTxt },
                { id: "robotsTxt", label: t("tab.robotsTxt"), data: result.modules.robotsTxt },
                { id: "dnssec", label: t("tab.dnssec"), data: result.modules.dnssec },
                { id: "emailSecurity", label: t("tab.emailSecurity"), data: result.modules.emailSecurity },
                { id: "asnLookup", label: t("tab.asnLookup"), data: result.modules.asnLookup },
                { id: "techFingerprint", label: t("tab.techFingerprint"), data: result.modules.techFingerprint },
                { id: "cdnDetection", label: t("tab.cdnDetection"), data: result.modules.cdnDetection },
                { id: "reverseIp", label: t("tab.reverseIp"), data: result.modules.reverseIp },
                { id: "traceroute", label: t("tab.traceroute"), data: result.modules.traceroute },
                { id: "wayback", label: t("tab.wayback"), data: result.modules.wayback },
                { id: "axfr", label: t("tab.axfr"), data: result.modules.axfr },
                { id: "emailHarvest", label: t("tab.emailHarvest"), data: result.modules.emailHarvest },
              ]),
        ]),
  ];

  return (
    <div>
      <div className="relative">
        <button
          onClick={() => tabBarRef.current?.scrollBy({ left: -200, behavior: "smooth" })}
          className="absolute left-0 top-0 bottom-0 w-8 flex items-center justify-center bg-gradient-to-r from-background to-transparent border-r border-border z-10 hover:bg-background/80 transition-opacity"
          aria-label={t("tab.scrollLeft")}
        >
          <ChevronLeft className="h-4 w-4 text-muted-foreground" />
        </button>
        <div ref={tabBarRef} className="flex gap-1 border-b border-border mb-6 overflow-x-auto scrollbar-hide">
          {tabs.map((tab) => {
            const modStatus = moduleStatuses?.[tab.id];
            const isPending = modStatus === "pending";
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex items-center gap-2 px-4 py-2.5 text-xs mono uppercase tracking-wider border-b-2 transition-colors whitespace-nowrap ${
                  activeTab === tab.id
                    ? "border-primary text-primary"
                    : "border-transparent text-muted-foreground hover:text-foreground"
                }`}
              >
                {MODULE_ICONS[tab.id]}
                {tab.label}
                {result.errors[tab.id] && (
                  <XCircle className="h-3 w-3 text-primary" />
                )}
                {isPending && (
                  <span className="ml-1.5 px-1.5 py-0.5 text-[10px] uppercase border border-destructive/30 text-destructive rounded">
                    {t("view.notAnalyzed")}
                  </span>
                )}
              </button>
            );
          })}
        </div>
        <button
          onClick={() => tabBarRef.current?.scrollBy({ left: 200, behavior: "smooth" })}
          className="absolute right-0 top-0 bottom-0 w-8 flex items-center justify-center bg-gradient-to-l from-background to-transparent border-l border-border z-10 hover:bg-background/80 transition-opacity"
          aria-label={t("tab.scrollRight")}
        >
          <ChevronRight className="h-4 w-4 text-muted-foreground" />
        </button>
      </div>

      <div className="space-y-4">
        {activeTab === "dns" && <ModuleView tab="dns" data={result.modules.dns} error={result.errors.dns} View={DnsView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "whois" && <ModuleView tab="whois" data={result.modules.whois} error={result.errors.whois} View={WhoisView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "ssl" && <ModuleView tab="ssl" data={result.modules.ssl} error={result.errors.ssl} View={SslView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "http" && <ModuleView tab="http" data={result.modules.http} error={result.errors.http} View={HttpView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "ports" && <ModuleView tab="ports" data={result.modules.ports} error={result.errors.ports} View={PortsView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "subdomains" && <ModuleView tab="subdomains" data={result.modules.subdomains} error={result.errors.subdomains} View={SubdomainsView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "ctLogs" && <ModuleView tab="ctLogs" data={result.modules.ctLogs} error={result.errors.ctLogs} View={CtLogsView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "securityTxt" && <ModuleView tab="securityTxt" data={result.modules.securityTxt} error={result.errors.securityTxt} View={SecurityTxtView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "robotsTxt" && <ModuleView tab="robotsTxt" data={result.modules.robotsTxt} error={result.errors.robotsTxt} View={RobotsTxtView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "dnssec" && <ModuleView tab="dnssec" data={result.modules.dnssec} error={result.errors.dnssec} View={DnssecView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "emailSecurity" && <ModuleView tab="emailSecurity" data={result.modules.emailSecurity} error={result.errors.emailSecurity} View={EmailSecurityView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "asnLookup" && <ModuleView tab="asnLookup" data={result.modules.asnLookup} error={result.errors.asnLookup} View={AsnLookupView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "techFingerprint" && <ModuleView tab="techFingerprint" data={result.modules.techFingerprint} error={result.errors.techFingerprint} View={TechFingerprintView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "cdnDetection" && <ModuleView tab="cdnDetection" data={result.modules.cdnDetection} error={result.errors.cdnDetection} View={CdnDetectionView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "reverseIp" && <ModuleView tab="reverseIp" data={result.modules.reverseIp} error={result.errors.reverseIp} View={ReverseIpView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "traceroute" && <ModuleView tab="traceroute" data={result.modules.traceroute} error={result.errors.traceroute} View={TracerouteView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "wayback" && <ModuleView tab="wayback" data={result.modules.wayback} error={result.errors.wayback} View={WaybackView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "axfr" && <ModuleView tab="axfr" data={result.modules.axfr} error={result.errors.axfr} View={AxfrView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "emailHarvest" && <ModuleView tab="emailHarvest" data={result.modules.emailHarvest} error={result.errors.emailHarvest} View={EmailHarvestView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "ipGeo" && <ModuleView tab="ipGeo" data={result.modules.ipGeo} error={result.errors.ipGeo} View={IpGeoView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "emailValidation" && <ModuleView tab="emailValidation" data={result.modules.emailValidation} error={result.errors.emailValidation} View={EmailValidationView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "breachCheck" && <ModuleView tab="breachCheck" data={result.modules.breachCheck} error={result.errors.breachCheck} View={BreachCheckView} t={t} moduleStatuses={moduleStatuses} />}
        {activeTab === "usernameEnum" && <ModuleView tab="usernameEnum" data={result.modules.usernameEnum} error={result.errors.usernameEnum} View={UsernameEnumView} t={t} moduleStatuses={moduleStatuses} />}
      </div>
    </div>
  );
}

function ModuleView<T extends Record<string, unknown>>({
  tab,
  data,
  error,
  View,
  t,
  moduleStatuses,
}: {
  tab: string;
  data?: T;
  error?: string;
  View: React.ComponentType<{ data: T; error?: string }>;
  t: (k: string) => string;
  moduleStatuses?: Record<string, ModuleStatus>;
}) {
  const isPending = moduleStatuses?.[tab] === "pending";
  if (isPending) {
    return (
      <div className="p-4 border border-border bg-secondary/50 rounded text-sm text-muted-foreground mono">
        {t("view.notAnalyzed")}
      </div>
    );
  }
  return <View data={data as T} error={error} />;
}

function ErrorBox({ error }: { error: string }) {
  return (
    <div className="p-4 border border-destructive/30 bg-destructive/10 rounded text-destructive text-sm mono">
      {error}
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="panel p-4">
      <h3 className="label mb-3 pb-2 border-b border-border">{title}</h3>
      {children}
    </div>
  );
}

function DnsView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.aRecords")}>
        <div className="space-y-1.5 mono text-sm">
          {data.records.length === 0 && <span className="text-muted-foreground">{t("view.noRecords")}</span>}
          {data.records.map((r: any, i: number) => (
            <div key={i} className="flex gap-3">
              <span className="text-primary w-14 flex-shrink-0">{r.type}</span>
              <span className="break-all">{r.value}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title={t("view.nameservers")}>
        <div className="space-y-1.5 mono text-sm">
          {data.nameservers.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
          {data.nameservers.map((ns: string, i: number) => (
            <div key={i} className="break-all">{ns}</div>
          ))}
        </div>
      </Card>

      <Card title={t("view.mxRecords")}>
        <div className="space-y-1.5 mono text-sm">
          {data.mx.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
          {data.mx.map((m: any, i: number) => (
            <div key={i} className="flex gap-3">
              <span className="text-primary w-8 flex-shrink-0">{m.priority}</span>
              <span className="break-all">{m.exchange}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title={t("view.txtRecords")}>
        <div className="space-y-1.5 mono text-xs">
          {data.txt.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
          {data.txt.map((txt: string, i: number) => (
            <div key={i} className="break-all">{txt}</div>
          ))}
        </div>
      </Card>

      {data.soa && (
        <Card title={t("view.soa")}>
          <div className="space-y-1.5 mono text-sm">
            <Row label={t("field.ns")} value={data.soa.nsname} />
            <Row label={t("field.hostmaster")} value={data.soa.hostmaster} />
            <Row label={t("field.serial")} value={String(data.soa.serial)} />
          </div>
        </Card>
      )}
    </div>
  );
}

function WhoisView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  const isIpWhois = !!(data.netRange || data.cidr || data.organization || data.orgName);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.registration")}>
        <div className="space-y-2 text-sm">
          <Row label={t("field.registrar")} value={data.registrar} />
          <Row label={t("field.registrant")} value={data.registrant} />
          <Row label={t("field.created")} value={data.createdDate} />
          <Row label={t("field.updated")} value={data.updatedDate} />
          <Row label={t("field.expiry")} value={data.expiryDate} />
        </div>
      </Card>

      <Card title={t("view.nameservers")}>
        <div className="space-y-1.5 mono text-sm">
          {data.nameservers.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
          {data.nameservers.map((ns: string, i: number) => (
            <div key={i} className="break-all">{ns}</div>
          ))}
        </div>
      </Card>

      <Card title={t("view.status")}>
        <div className="space-y-1 text-sm">
          {data.status.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
          {data.status.map((s: string, i: number) => (
            <div key={i} className="mono text-xs break-all">{s}</div>
          ))}
        </div>
      </Card>

      {isIpWhois && (
        <Card title={t("view.ipWhois")}>
          <div className="space-y-2 text-sm">
            <Row label="NetRange" value={data.netRange} />
            <Row label="CIDR" value={data.cidr} />
            <Row label="NetName" value={data.netName} />
            <Row label="NetHandle" value={data.netHandle} />
            <Row label="NetType" value={data.netType} />
            <Row label={t("field.organization")} value={data.organization} />
            <Row label="OrgName" value={data.orgName} />
            <Row label="OrgId" value={data.orgId} />
            <Row label={t("field.address")} value={data.address} />
            <Row label={t("field.city")} value={data.city} />
            <Row label={t("field.country")} value={data.country} />
            <Row label="RegDate" value={data.regDate} />
            <Row label="Updated" value={data.updated} />
            <Row label="Ref" value={data.ref} />
          </div>
        </Card>
      )}
    </div>
  );
}

function SslView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  const expiringSoon = data.daysRemaining < 30;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.certificate")}>
        <div className="space-y-2 text-sm">
          <Row label={t("field.subject")} value={data.subject} />
          <Row label={t("field.issuer")} value={data.issuer} />
          <Row label={t("field.protocol")} value={data.protocol} />
          <Row label={t("field.serial")} value={data.serialNumber} mono />
        </div>
      </Card>

      <Card title={t("view.validity")}>
        <div className="space-y-2 text-sm">
          <Row label={t("field.validFrom")} value={new Date(data.validFrom).toLocaleString()} />
          <Row label={t("field.validTo")} value={new Date(data.validTo).toLocaleString()} />
          <div className="flex justify-between gap-4">
            <span className="text-muted-foreground flex-shrink-0">{t("field.daysRemaining")}</span>
            <span className={`mono font-semibold ${expiringSoon ? "text-destructive" : "text-primary"}`}>
              {data.daysRemaining}
            </span>
          </div>
        </div>
      </Card>

      <Card title={`${t("view.sans")} (${data.sans.length})`}>
        <div className="space-y-1 mono text-xs max-h-64 overflow-y-auto">
          {data.sans.map((san: string, i: number) => (
            <div key={i} className="break-all">{san}</div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function HttpView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.response")}>
        <div className="space-y-2 text-sm">
          <Row label={t("view.status")} value={`${data.status} ${data.statusText}`} />
          <Row label={t("field.server")} value={data.server} />
          <Row label={t("field.finalUrl")} value={data.finalUrl} mono />
          <Row label={t("field.title")} value={data.title} />
        </div>
      </Card>

      {data.redirects.length > 1 && (
        <Card title={t("view.redirectChain")}>
          <div className="space-y-1 mono text-xs">
            {data.redirects.map((r: string, i: number) => (
              <div key={i} className="break-all">
                <span className="text-primary">{i + 1}.</span> {r}
              </div>
            ))}
          </div>
        </Card>
      )}

      <Card title={t("view.headers")}>
        <div className="space-y-1 mono text-xs max-h-96 overflow-y-auto">
          {Object.entries(data.headers).map(([k, v]) => (
            <div key={k} className="break-all">
              <span className="text-muted-foreground">{k}:</span> {String(v)}
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function PortsView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  const open = data.filter((p: any) => p.open);
  const closed = data.filter((p: any) => !p.open);

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={`${t("view.openPorts")} (${open.length})`}>
        <div className="space-y-1.5 mono text-sm">
          {open.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
          {open.map((p: any) => (
            <div key={p.port} className="flex gap-3">
              <span className="text-primary w-12 flex-shrink-0">{p.port}</span>
              <span className="text-muted-foreground">{p.service}</span>
            </div>
          ))}
        </div>
      </Card>

      <Card title={`${t("view.closedPorts")} (${closed.length})`}>
        <div className="flex flex-wrap gap-1.5 mono text-xs">
          {closed.map((p: any) => (
            <span key={p.port} className="px-2 py-1 border border-border rounded text-muted-foreground">
              {p.port}
            </span>
          ))}
        </div>
      </Card>
    </div>
  );
}

function SubdomainsView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <Card title={t("view.foundSubdomains", { n: data.length })}>
      <div className="space-y-1.5 mono text-sm">
        {data.length === 0 && <span className="text-muted-foreground">{t("view.noneFound")}</span>}
        {data.map((s: any, i: number) => (
          <div key={i} className="flex gap-3 flex-wrap">
            <span className="break-all">{s.subdomain}</span>
            <span className="text-muted-foreground text-xs">{s.ips.join(", ")}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function CtLogsView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <Card title={t("view.ctEntries", { n: data.subdomains.length })}>
      <div className="space-y-1.5 mono text-sm max-h-96 overflow-y-auto">
        {data.subdomains.length === 0 && <span className="text-muted-foreground">{t("view.noEntries")}</span>}
        {data.subdomains.map((sub: string, i: number) => (
          <div key={i} className="break-all">
            {sub}
          </div>
        ))}
      </div>
    </Card>
  );
}

function SecurityTxtView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  const raw = typeof data.raw === "string" ? data.raw : "";
  const preferredLanguages = Array.isArray(data.preferredLanguages) ? data.preferredLanguages : [];

  if (!data.exists) {
    return <Card title={t("module.securityTxt")}><span className="text-muted-foreground text-sm">{t("view.notFound")}</span></Card>;
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.parsedFields")}>
        <div className="space-y-2 text-sm">
          <Row label={t("field.contact")} value={data.contact} mono />
          <Row label={t("field.expires")} value={data.expires} />
          <Row label={t("view.policy")} value={data.policy} mono />
          <Row label={t("field.encryption")} value={data.encryption} mono />
          <Row label={t("field.acknowledgments")} value={data.acknowledgments} mono />
          <Row label={t("field.canonical")} value={data.canonical} mono />
          {preferredLanguages.length > 0 && (
            <Row label={t("field.preferredLanguages")} value={preferredLanguages.join(", ")} />
          )}
        </div>
      </Card>

      <Card title={t("view.rawContent")}>
        <pre className="mono text-xs whitespace-pre-wrap break-all max-h-64 overflow-y-auto">
          {raw}
        </pre>
      </Card>
    </div>
  );
}

function RobotsTxtView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  const disallow = Array.isArray(data.disallow) ? data.disallow : [];
  const allow = Array.isArray(data.allow) ? data.allow : [];
  const sitemaps = Array.isArray(data.sitemaps) ? data.sitemaps : [];
  const raw = typeof data.raw === "string" ? data.raw : "";

  if (!data.exists) {
    return <Card title={t("module.robotsTxt")}><span className="text-muted-foreground text-sm">{t("view.notFound")}</span></Card>;
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.rules")}>
        <div className="space-y-3 text-sm">
          <div>
            <h4 className="label mb-1.5 pb-1 border-b border-border">{t("view.disallow")} ({disallow.length})</h4>
            <div className="space-y-1 mono text-xs">
              {disallow.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
              {disallow.map((r: string, i: number) => (
                <div key={i} className="break-all">{r}</div>
              ))}
            </div>
          </div>
          <div>
            <h4 className="label mb-1.5 pb-1 border-b border-border">{t("view.allow")} ({allow.length})</h4>
            <div className="space-y-1 mono text-xs">
              {allow.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
              {allow.map((r: string, i: number) => (
                <div key={i} className="break-all">{r}</div>
              ))}
            </div>
          </div>
        </div>
      </Card>

      <div className="space-y-4">
        <Card title={t("view.sitemaps")}>
          <div className="space-y-1 mono text-xs">
            {sitemaps.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
            {sitemaps.map((s: string, i: number) => (
              <div key={i} className="break-all">{s}</div>
            ))}
          </div>
        </Card>

        <Card title={t("view.crawlDelay")}>
          <div className="text-sm">
            {data.crawlDelay ? `${data.crawlDelay}s` : <span className="text-muted-foreground">{t("view.notSet")}</span>}
          </div>
        </Card>

        <Card title={t("view.rawContent")}>
          <pre className="mono text-xs whitespace-pre-wrap break-all max-h-64 overflow-y-auto">
            {raw}
          </pre>
        </Card>
      </div>
    </div>
  );
}

function DnssecView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  if (!data.hasDnssec) {
    return <Card title={t("module.dnssec")}><span className="text-muted-foreground text-sm">{t("view.notEnabled")}</span></Card>;
  }

  return (
    <Card title={t("module.dnssec")}>
      <div className="space-y-2 text-sm">
        <Row label={t("view.validated")} value={data.validated ? t("view.yes") : t("view.no")} mono />
        <Row label={t("view.algorithm")} value={data.algorithm ? String(data.algorithm) : "N/A"} mono />
        <Row label={t("view.keyTag")} value={data.keyTag ? String(data.keyTag) : "N/A"} mono />
        <Row label={t("view.digestType")} value={data.digestType ? String(data.digestType) : "N/A"} mono />
        <Row label={t("view.digest")} value={data.digest || "N/A"} mono />
      </div>
    </Card>
  );
}

function EmailSecurityView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <div className="grid gap-4 md:grid-cols-3">
      <Card title={t("view.spf")}>
        <div className="space-y-2 text-sm">
          {data.spf ? (
            <>
              <Row label={t("field.valid")} value={data.spf.valid ? t("view.yes") : t("view.no")} mono />
              <Row label={t("view.allMechanism")} value={data.spf.all} mono />
              <Row label={t("view.record")} value={data.spf.record} mono />
            </>
          ) : (
            <span className="text-muted-foreground">{t("view.notFound")}</span>
          )}
        </div>
      </Card>

      <Card title={t("view.dmarc")}>
        <div className="space-y-2 text-sm">
          {data.dmarc ? (
            <>
              <Row label={t("view.policy")} value={data.dmarc.policy} mono />
              <Row label={t("field.pct")} value={`${data.dmarc.pct}%`} mono />
              <Row label={t("view.record")} value={data.dmarc.record} mono />
            </>
          ) : (
            <span className="text-muted-foreground">{t("view.notFound")}</span>
          )}
        </div>
      </Card>

      <Card title={t("view.dkim")}>
        <div className="space-y-2 text-sm">
          {data.dkim.selectors.length > 0 ? (
            <>
              <Row label={t("view.selectors")} value={data.dkim.selectors.join(", ")} mono />
              {data.dkim.selectors.map((s: string) => (
                <Row key={s} label={s} value={data.dkim.records[s]?.slice(0, 80)} mono />
              ))}
            </>
          ) : (
            <span className="text-muted-foreground">{t("view.noSelectors")}</span>
          )}
        </div>
      </Card>
    </div>
  );
}

function AsnLookupView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  if (data.asns.length === 0) {
    return <Card title={t("module.asnLookup")}><span className="text-muted-foreground text-sm">{t("view.noAsn")}</span></Card>;
  }

  return (
    <Card title={t("view.asnEntries", { n: data.asns.length })}>
      <div className="space-y-3 text-sm">
        {data.asns.map((a: any, i: number) => (
          <div key={i} className="border-t border-border pt-3 first:border-0 first:pt-0">
            <Row label={t("field.ip")} value={a.ip} mono />
            <Row label={t("field.asn")} value={a.asn} mono />
            <Row label={t("field.organization")} value={a.org} />
            <Row label={t("field.isp")} value={a.isp} />
          </div>
        ))}
      </div>
    </Card>
  );
}

function IpGeoView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.location")}>
        <div className="space-y-2 text-sm">
          <Row label={t("field.ip")} value={data.query} mono />
          <Row label={t("field.country")} value={data.country} />
          <Row label={t("field.countryCode")} value={data.countryCode} mono />
          <Row label={t("field.region")} value={data.regionName} />
          <Row label={t("field.city")} value={data.city} />
          <Row label={t("field.timezone")} value={data.timezone} mono />
        </div>
      </Card>

      <Card title={t("view.network")}>
        <div className="space-y-2 text-sm">
          <Row label={t("field.isp")} value={data.isp} />
          <Row label={t("field.organization")} value={data.org} />
          <Row label={t("field.asn")} value={data.asn} mono />
        </div>
      </Card>
    </div>
  );
}

function TechFingerprintView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  if (data.technologies.length === 0) {
    return <Card title={t("module.techFingerprint")}><span className="text-muted-foreground text-sm">{t("view.noTech")}</span></Card>;
  }

  return (
    <Card title={t("view.techDetected", { n: data.technologies.length })}>
      <div className="space-y-3 text-sm">
        {data.technologies.map((tech: any, i: number) => (
          <div key={i} className="border-t border-border pt-3 first:border-0 first:pt-0">
            <Row label={t("field.name")} value={tech.name} />
            <Row label={t("field.confidence")} value={`${tech.confidence}%`} mono />
            {tech.version && <Row label={t("field.version")} value={tech.version} mono />}
            <Row label={t("field.categories")} value={tech.categories.join(", ")} />
          </div>
        ))}
      </div>
    </Card>
  );
}

function CdnDetectionView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  const evidence = Array.isArray(data.evidence) ? data.evidence : [];
  const headers = data.headers && typeof data.headers === "object" ? data.headers : {};

  return (
    <Card title={t("module.cdnDetection")}>
      <div className="space-y-3 text-sm">
        <Row label={t("view.detected")} value={data.detected ? t("view.yes") : t("view.no")} mono />
        {data.provider && <Row label={t("view.provider")} value={data.provider} />}
        {data.cname && <Row label={t("field.cname")} value={data.cname} mono />}
        <Row label={t("view.evidence")} value={evidence.length > 0 ? evidence.join(", ") : t("view.none")} />
        <div className="pt-2">
          <span className="text-muted-foreground">{t("view.headers")}:</span>
          <div className="space-y-1 mt-1 text-xs mono">
            {Object.entries(headers).map(([k, v]) => (
              <div key={k} className="text-muted-foreground/70">{k}: {String(v)}</div>
            ))}
            {Object.keys(headers).length === 0 && (
              <div className="text-muted-foreground/70">{t("view.none")}</div>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}

function ReverseIpView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <Card title={t("view.reverseIpTitle", { n: data.domains.length, ip: data.ip })}>
      <div className="space-y-2 text-sm max-h-96 overflow-y-auto">
        {data.domains.length === 0 ? (
          <span className="text-muted-foreground">{t("view.noDomains")}</span>
        ) : (
          data.domains.map((d: string, i: number) => (
            <Row key={i} label={d} value="" mono />
          ))
        )}
      </div>
    </Card>
  );
}

function TracerouteView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  if (data.hops.length === 0) {
    return <Card title={t("module.traceroute")}><span className="text-muted-foreground text-sm">{t("view.noHops")}</span></Card>;
  }

  return (
    <Card title={t("view.tracerouteTitle", { n: data.hops.length })}>
      <div className="space-y-2 text-sm font-mono">
        {data.hops.map((h: any) => (
          <div key={h.hop} className="flex gap-4">
            <span className="text-muted-foreground w-8">{h.hop}</span>
            <span className="w-32">{h.ip}</span>
            <span className="w-24">{h.rtt.toFixed(1)} ms</span>
            <span>{h.hostname || ""}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

function WaybackView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <Card title={t("view.waybackTitle", { n: data.total })}>
      <div className="space-y-2 text-sm max-h-96 overflow-y-auto">
        {data.snapshots.length === 0 ? (
          <span className="text-muted-foreground">{t("view.noSnapshots")}</span>
        ) : (
          data.snapshots.slice(0, 50).map((s: any, i: number) => (
            <div key={i} className="flex gap-2">
              <span className="text-muted-foreground mono w-28">{s.timestamp}</span>
              <a href={s.url} target="_blank" rel="noopener noreferrer" className="text-primary hover:underline break-all mono text-xs">
                {s.url}
              </a>
            </div>
          ))
        )}
        {data.snapshots.length > 50 && (
          <p className="text-xs text-muted-foreground mt-2">{t("scan.showingFirst", { n: 50, total: data.snapshots.length })}</p>
        )}
      </div>
    </Card>
  );
}

function AxfrView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <Card title={t("view.axfrTitle")}>
      <div className="space-y-3 text-sm">
        <Row label={t("view.vulnerable")} value={data.vulnerable ? t("view.yes") : t("view.no")} mono />
        {data.nameservers.map((ns: any, i: number) => (
          <div key={i} className="border-t border-border pt-3 first:border-0 first:pt-0">
            <Row label={t("field.nameserver")} value={ns.ns} mono />
            <Row label={t("view.axfrAllowed")} value={ns.axfr ? t("view.yes") : t("view.no")} mono />
            {ns.axfr && ns.records && ns.records.length > 0 && (
              <div className="mt-2 space-y-1 text-xs mono">
                {ns.records.slice(0, 20).map((r: any, j: number) => (
                  <div key={j} className="text-muted-foreground/70 pl-4">{r.type} {r.value}</div>
                ))}
                {ns.records.length > 20 && <div className="text-muted-foreground/50 pl-4">{t("view.andMore", { n: ns.records.length - 20 })}</div>}
              </div>
            )}
          </div>
        ))}
      </div>
    </Card>
  );
}

function EmailHarvestView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  const allEmails = [...new Set(data.emails as string[])];

  return (
    <Card title={t("view.emailHarvestTitle", { n: allEmails.length })}>
      <div className="space-y-3 text-sm">
        <div>
          <span className="text-muted-foreground">{t("view.sources")}:</span>
          <div className="flex gap-4 mt-1 text-xs">
            <span>WHOIS: {data.sources.whois.length}</span>
            <span>TXT: {data.sources.txt.length}</span>
            <span>{t("view.other")}: {data.sources.other.length}</span>
          </div>
        </div>
        <div className="max-h-96 overflow-y-auto space-y-1">
          {allEmails.length === 0 ? (
            <span className="text-muted-foreground">{t("view.noEmails")}</span>
          ) : (
            allEmails.map((e: string, i: number) => (
              <Row key={i} label={e} value="" mono />
            ))
          )}
        </div>
      </div>
    </Card>
  );
}

function EmailValidationView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.emailStatus")}>
        <div className="space-y-2 text-sm">
          <Row label={t("field.email")} value={data.email} mono />
          <Row label={t("field.syntaxValid")} value={data.syntaxValid ? t("view.yes") : t("view.no")} />
          <Row label={t("field.deliverable")} value={data.deliverable ? t("view.yes") : t("view.no")} />
          <Row label={t("field.disposable")} value={data.disposable ? t("view.yes") : t("view.no")} />
          <Row label={t("field.roleAccount")} value={data.role ? t("view.yes") : t("view.no")} />
          <Row label={t("field.valid")} value={data.valid ? t("view.yes") : t("view.no")} />
        </div>
      </Card>

      <Card title={t("view.mxRecords")}>
        <div className="space-y-1.5 mono text-sm">
          {data.mx.length === 0 && <span className="text-muted-foreground">{t("view.none")}</span>}
          {data.mx.map((m: any, i: number) => (
            <div key={i} className="flex gap-3">
              <span className="text-primary w-8 flex-shrink-0">{m.priority}</span>
              <span className="break-all">{m.exchange}</span>
            </div>
          ))}
        </div>
      </Card>

      {data.suggestions.length > 0 && (
        <Card title={t("view.suggestions")}>
          <div className="space-y-1.5 mono text-sm">
            {data.suggestions.map((s: string, i: number) => (
              <div key={i} className="break-all text-primary">{s}</div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function BreachCheckView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  if (!data.checked) {
    return (
      <Card title={t("view.breachStatus")}>
        <span className="text-muted-foreground text-sm">
          {t("view.breachNotChecked")}
        </span>
      </Card>
    );
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.breachStatus")}>
        <div className="space-y-2 text-sm">
          <Row label={t("field.email")} value={data.email} mono />
          <Row label={t("field.breached")} value={data.breached ? t("view.yes") : t("view.no")} />
          <Row label={t("field.totalBreaches")} value={String(data.totalBreaches)} />
        </div>
      </Card>

      {data.breaches.length > 0 && (
        <Card title={t("view.breaches")}>
          <div className="max-h-96 overflow-y-auto space-y-2">
            {data.breaches.map((b: any, i: number) => (
              <div key={i} className="border-t border-border pt-2 first:border-0 first:pt-0">
                <Row label={b.name} value={String(b.count)} mono />
                {b.description && (
                  <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{b.description}</p>
                )}
              </div>
            ))}
          </div>
        </Card>
      )}
    </div>
  );
}

function UsernameEnumView({ data, error }: { data: any; error?: string }) {
  const { t } = useTranslation();
  if (error) return <ErrorBox error={error} />;
  if (!data) return null;

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card title={t("view.usernameTitle", { n: data.platforms.length })}>
        <div className="space-y-2 text-sm">
          <Row label={t("field.totalBreaches")} value={String(data.foundCount)} />
          <Row label={t("view.platform")} value={String(data.platforms.length)} />
        </div>
      </Card>

      <Card title={t("view.platform")}>
        <div className="max-h-96 overflow-y-auto space-y-2">
          {data.platforms.length === 0 && (
            <span className="text-muted-foreground text-sm">{t("view.noEntries")}</span>
          )}
          {data.platforms.map((p: any) => (
            <div key={p.platform} className="flex items-center justify-between border-b border-border/50 pb-2 last:border-0 last:pb-0">
              <div>
                <span className="text-sm font-medium">{p.platform}</span>
                <a
                  href={p.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="block text-xs text-primary hover:underline mono break-all"
                >
                  {p.url}
                </a>
              </div>
              <span
                className={`px-2 py-0.5 rounded text-xs font-bold ${
                  p.error
                    ? "bg-destructive/10 text-destructive border border-destructive/30"
                    : p.exists
                    ? "bg-primary/10 text-primary border border-primary/30"
                    : "bg-muted/50 text-muted-foreground border border-muted/30"
                }`}
              >
                {p.error ? t("view.notExists") : p.exists ? t("view.exists") : t("view.notExists")}
              </span>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Row({ label, value, mono }: { label: string; value?: string; mono?: boolean }) {
  return (
    <div className="flex justify-between gap-4">
      <span className="text-muted-foreground flex-shrink-0">{label}</span>
      <span className={`text-right break-all ${mono ? "mono text-xs" : ""}`}>
        {value || "—"}
      </span>
    </div>
  );
}