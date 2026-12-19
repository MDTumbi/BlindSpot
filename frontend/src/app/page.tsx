"use client";

import { useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Globe,
  Layers,
  Loader2,
  Monitor,
  ShieldCheck,
  Smartphone,
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";

interface Issue {
  id: string;
  layer: 1 | 2 | 3;
  severity: "critical" | "high" | "medium" | "low";
  category: string;
  title: string;
  description: string;
  target?: string;
  viewport?: "desktop" | "mobile" | "all";
  screenshot_path?: string;
  recommendation?: string;
}

interface ScanSummary {
  total_issues: number;
  critical: number;
  high: number;
  medium: number;
  low: number;
  layer_counts: Record<string, number>;
  score: number;
}

interface DiscoveredEndpoint {
  method: string;
  url: string;
  status: number;
  resource_type?: string;
}

interface ScanJob {
  job_id: string;
  url: string;
  layers: number[];
  status: "queued" | "running" | "completed" | "failed";
  progress_message: string;
  created_at: string;
  completed_at?: string;
  error?: string;
  summary: ScanSummary;
  issues: Issue[];
  discovered_endpoints?: DiscoveredEndpoint[];
  screenshots: Record<string, string>;
  ai_report?: string;
}

const SEVERITY_STYLES: Record<string, string> = {
  critical: "bg-red-500/15 text-red-400 border-red-500/30",
  high: "bg-orange-500/15 text-orange-400 border-orange-500/30",
  medium: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  low: "bg-blue-500/15 text-blue-400 border-blue-500/30",
};

export default function Home() {
  const [url, setUrl] = useState("https://example.com");
  const [layers, setLayers] = useState<number[]>([1, 2, 3]);
  const [job, setJob] = useState<ScanJob | null>(null);
  const [recentJobs, setRecentJobs] = useState<ScanJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewportTab, setViewportTab] = useState<"desktop" | "mobile" | "flow">("desktop");
  const [showAnnotated, setShowAnnotated] = useState(true);
  const [severityFilter, setSeverityFilter] = useState<string>("all");
  const [layerFilter, setLayerFilter] = useState<string>("all");

  useEffect(() => {
    fetch(`${API_BASE}/api/scans`)
      .then((r) => (r.ok ? r.json() : []))
      .then((data) => setRecentJobs(data))
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!job || (job.status !== "queued" && job.status !== "running")) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/scans/${job.job_id}`);
        if (res.ok) {
          const updated: ScanJob = await res.json();
          setJob(updated);
          if (updated.status === "completed" || updated.status === "failed") {
            setLoading(false);
            setRecentJobs((prev) => [
              updated,
              ...prev.filter((p) => p.job_id !== updated.job_id),
            ]);
          }
        }
      } catch {
        // ignore transient poll errors
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [job]);

  const startScan = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const normalized = url.startsWith("http") ? url : `https://${url}`;
      const res = await fetch(`${API_BASE}/api/scans`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: normalized, layers }),
      });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `HTTP ${res.status}`);
      }
      const created: ScanJob = await res.json();
      setJob(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start scan");
      setLoading(false);
    }
  };

  const toggleLayer = (l: number) => {
    setLayers((prev) =>
      prev.includes(l)
        ? prev.length > 1
          ? prev.filter((x) => x !== l)
          : prev
        : [...prev, l].sort()
    );
  };

  const activeScreenshotKey =
    viewportTab === "flow"
      ? "layer2_flow"
      : `${viewportTab}_${showAnnotated ? "annotated" : "raw"}`;
  const activeScreenshot = job?.screenshots?.[activeScreenshotKey];

  const filteredIssues = (job?.issues || []).filter((issue) => {
    const sevOk = severityFilter === "all" ? true : issue.severity === severityFilter;
    const layerOk = layerFilter === "all" ? true : String(issue.layer) === layerFilter;
    return sevOk && layerOk;
  });

  return (
    <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
      {/* Header */}
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4 border-b border-zinc-800 pb-6">
        <div className="flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-400 ring-1 ring-indigo-500/40">
            <Eye className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-2xl font-bold tracking-tight text-white">
              BlindSpot
            </h1>
            <p className="text-sm text-zinc-400">
              3-Layer End-to-End Website Auditor · Playwright + AWS Strands Agents
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400">
          <ShieldCheck className="h-3.5 w-3.5" />
          Team Cold Start · Winter Hacks
        </span>
      </header>

      {/* Scan Form */}
      <section className="mb-8 rounded-2xl border border-zinc-800 bg-zinc-900/60 p-6 shadow-xl">
        <form onSubmit={startScan} className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <Globe className="pointer-events-none absolute left-3.5 top-3.5 h-5 w-5 text-zinc-500" />
              <input
                type="text"
                value={url}
                onChange={(e) => setUrl(e.target.value)}
                placeholder="https://your-site.com"
                className="w-full rounded-xl border border-zinc-700 bg-zinc-950 py-3 pl-11 pr-4 text-sm text-white placeholder-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500"
                required
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Scanning...
                </>
              ) : (
                <>
                  <Activity className="h-4 w-4" />
                  Run Audit
                </>
              )}
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-3 text-xs">
            <span className="flex items-center gap-1.5 text-zinc-400">
              <Layers className="h-3.5 w-3.5" /> Audit Layers:
            </span>
            {[
              { id: 1, label: "Layer 1: UI & Accessibility", ready: true },
              { id: 2, label: "Layer 2: Interactive Flows", ready: true },
              { id: 3, label: "Layer 3: API & Security", ready: true },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                disabled={!item.ready}
                onClick={() => toggleLayer(item.id)}
                className={`rounded-lg border px-3 py-1.5 font-medium transition ${
                  layers.includes(item.id)
                    ? "border-indigo-500/60 bg-indigo-500/20 text-indigo-300"
                    : "border-zinc-800 bg-zinc-950 text-zinc-500"
                } ${!item.ready ? "cursor-not-allowed opacity-50" : "hover:border-zinc-600"}`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">
            {error}
          </div>
        )}
      </section>

      {/* Active Scan Results */}
      {job && (
        <section className="space-y-6">
          {/* Status & Score Row */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 sm:col-span-2">
              <div className="text-xs uppercase tracking-wider text-zinc-400">
                Target & Status
              </div>
              <div className="mt-1 truncate text-base font-semibold text-white">
                {job.url}
              </div>
              <div className="mt-2 flex items-center gap-2 text-xs text-zinc-400">
                {job.status === "running" || job.status === "queued" ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-400" />
                ) : job.status === "completed" ? (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <AlertTriangle className="h-3.5 w-3.5 text-red-400" />
                )}
                <span>{job.progress_message}</span>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="text-xs uppercase tracking-wider text-zinc-400">
                Health Score
              </div>
              <div
                className={`mt-1 text-3xl font-bold ${
                  job.summary.score >= 80
                    ? "text-emerald-400"
                    : job.summary.score >= 50
                    ? "text-amber-400"
                    : "text-red-400"
                }`}
              >
                {job.summary.score}
                <span className="text-sm font-normal text-zinc-500">/100</span>
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="text-xs uppercase tracking-wider text-zinc-400">
                Total Issues
              </div>
              <div className="mt-1 text-3xl font-bold text-white">
                {job.summary.total_issues}
              </div>
            </div>

            <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
              <div className="text-xs uppercase tracking-wider text-zinc-400">
                Critical / High
              </div>
              <div className="mt-1 text-3xl font-bold text-orange-400">
                {job.summary.critical + job.summary.high}
              </div>
            </div>
          </div>

          {/* Annotated Screenshots + Issues Split */}
          {job.status === "completed" && (
            <div className="grid gap-6 lg:grid-cols-12">
              {/* Screenshot Panel */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-2">
                    <button
                      onClick={() => setViewportTab("desktop")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                        viewportTab === "desktop"
                          ? "bg-indigo-600 text-white"
                          : "bg-zinc-800 text-zinc-300"
                      }`}
                    >
                      <Monitor className="h-3.5 w-3.5" /> Desktop
                    </button>
                    <button
                      onClick={() => setViewportTab("mobile")}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                        viewportTab === "mobile"
                          ? "bg-indigo-600 text-white"
                          : "bg-zinc-800 text-zinc-300"
                      }`}
                    >
                      <Smartphone className="h-3.5 w-3.5" /> Mobile
                    </button>
                    {job?.screenshots?.layer2_flow && (
                      <button
                        onClick={() => setViewportTab("flow")}
                        className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium ${
                          viewportTab === "flow"
                            ? "bg-indigo-600 text-white"
                            : "bg-zinc-800 text-zinc-300"
                        }`}
                      >
                        <Activity className="h-3.5 w-3.5" /> Flow
                      </button>
                    )}
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-zinc-300">
                    <input
                      type="checkbox"
                      checked={showAnnotated}
                      onChange={(e) => setShowAnnotated(e.target.checked)}
                      className="rounded border-zinc-600 bg-zinc-900"
                    />
                    Show Issue Boxes
                  </label>
                </div>

                {activeScreenshot ? (
                  <div className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950">
                    <img
                      src={`${API_BASE}${activeScreenshot}`}
                      alt={`${viewportTab} screenshot`}
                      className="mx-auto max-h-[540px] w-auto object-contain"
                    />
                  </div>
                ) : (
                  <div className="flex h-64 items-center justify-center rounded-xl border border-dashed border-zinc-800 text-sm text-zinc-500">
                    No screenshot captured
                  </div>
                )}
              </div>

              {/* Issues List */}
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5 lg:col-span-6">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-base font-semibold text-white">
                    Detected Issues ({filteredIssues.length})
                  </h2>
                  <div className="flex gap-2">
                    <select
                      value={layerFilter}
                      onChange={(e) => setLayerFilter(e.target.value)}
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200"
                    >
                      <option value="all">All Layers</option>
                      <option value="1">Layer 1 (UI)</option>
                      <option value="2">Layer 2 (Flows)</option>
                      <option value="3">Layer 3 (API)</option>
                    </select>
                    <select
                      value={severityFilter}
                      onChange={(e) => setSeverityFilter(e.target.value)}
                      className="rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 py-1 text-xs text-zinc-200"
                    >
                      <option value="all">All Severities</option>
                      <option value="critical">Critical</option>
                      <option value="high">High</option>
                      <option value="medium">Medium</option>
                      <option value="low">Low</option>
                    </select>
                  </div>
                </div>

                <div className="max-h-[540px] space-y-3 overflow-y-auto pr-1">
                  {filteredIssues.length === 0 ? (
                    <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/10 p-6 text-center text-sm text-emerald-300">
                      No issues found for this filter!
                    </div>
                  ) : (
                    filteredIssues.map((issue) => (
                      <div
                        key={issue.id}
                        className="rounded-xl border border-zinc-800 bg-zinc-950/80 p-4"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-md border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                                SEVERITY_STYLES[issue.severity] || ""
                              }`}
                            >
                              {issue.severity}
                            </span>
                            <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                              L{issue.layer}
                            </span>
                            <span className="text-xs font-medium text-zinc-400">
                              {issue.category}
                            </span>
                            {issue.viewport && (
                              <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                {issue.viewport}
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-xs text-zinc-500">
                            {issue.id}
                          </span>
                        </div>
                        <h3 className="mt-2 text-sm font-semibold text-white">
                          {issue.title}
                        </h3>
                        <p className="mt-1 text-xs text-zinc-400">
                          {issue.description}
                        </p>
                        {issue.target && (
                          <div className="mt-2 truncate font-mono text-[11px] text-indigo-300">
                            Target: {issue.target}
                          </div>
                        )}
                        {issue.recommendation && (
                          <div className="mt-2 rounded-lg bg-zinc-900 px-3 py-2 text-xs text-zinc-300">
                            <span className="font-semibold text-emerald-400">
                              Fix:{" "}
                            </span>
                            {issue.recommendation}
                          </div>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {/* AWS Strands Agents Report */}
          {job.status === "completed" && job.ai_report && (
            <div className="rounded-2xl border border-indigo-500/30 bg-indigo-950/20 p-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-base font-semibold text-indigo-300">
                  AWS Strands Agents — Executive Audit Report
                </h2>
                <span className="rounded-full border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-0.5 text-[11px] font-medium text-indigo-300">
                  strands-agents SDK
                </span>
              </div>
              <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-200">
                {job.ai_report}
              </pre>
            </div>
          )}

          {/* Discovered API Endpoints */}
          {job.status === "completed" &&
            job.discovered_endpoints &&
            job.discovered_endpoints.length > 0 && (
              <div className="rounded-2xl border border-zinc-800 bg-zinc-900/60 p-5">
                <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-400">
                  Discovered API Endpoints ({job.discovered_endpoints.length})
                </h2>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-zinc-800 text-zinc-400">
                        <th className="py-2 pr-4 font-medium">Method</th>
                        <th className="py-2 pr-4 font-medium">Endpoint URL</th>
                        <th className="py-2 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-800/60">
                      {job.discovered_endpoints.map((ep, idx) => (
                        <tr key={`${ep.method}-${ep.url}-${idx}`}>
                          <td className="py-2 pr-4 font-mono font-semibold text-indigo-300">
                            {ep.method}
                          </td>
                          <td className="py-2 pr-4 font-mono text-zinc-300">
                            {ep.url}
                          </td>
                          <td
                            className={`py-2 font-mono font-semibold ${
                              ep.status >= 500
                                ? "text-red-400"
                                : ep.status >= 400
                                ? "text-orange-400"
                                : "text-emerald-400"
                            }`}
                          >
                            {ep.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
        </section>
      )}

      {/* Recent Scans */}
      {recentJobs.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-zinc-400">
            Recent Scans
          </h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {recentJobs.slice(0, 6).map((item) => (
              <button
                key={item.job_id}
                onClick={() => setJob(item)}
                className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/50 p-4 text-left transition hover:border-zinc-700"
              >
                <div className="min-w-0 pr-3">
                  <div className="truncate text-sm font-medium text-white">
                    {item.url}
                  </div>
                  <div className="mt-0.5 text-xs text-zinc-500">
                    {item.summary.total_issues} issues · {item.status}
                  </div>
                </div>
                <span className="text-lg font-bold text-indigo-400">
                  {item.summary.score}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
