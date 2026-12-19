"use client";

import { useEffect, useState, useCallback, ReactNode } from "react";
import Link from "next/link";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  Copy,
  Cpu,
  Download,
  Eye,
  FileText,
  Globe,
  History,
  Image as ImageIcon,
  Layers,
  Loader2,
  LogOut,
  Monitor,
  Server,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Terminal,
  User as UserIcon,
  X,
} from "lucide-react";

const API_BASE = process.env.NEXT_PUBLIC_API_BASE || "http://localhost:8000";

interface AuthUser {
  id: string;
  name: string;
  email: string;
}

function CopyButton({
  text,
  label = "Copy",
  iconOnly = false,
}: {
  text: string;
  label?: string;
  iconOnly?: boolean;
}) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <button
      type="button"
      onClick={handleCopy}
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      className={`inline-flex h-7 shrink-0 items-center gap-1 rounded-md border px-2 font-mono text-[10px] font-medium transition whitespace-nowrap ${
        copied
          ? "border-[#54e78b]/50 bg-[#0d2417] text-[#54e78b]"
          : "border-white/15 bg-[#08090d] text-zinc-300 hover:border-white/30 hover:text-white"
      }`}
    >
      {copied ? (
        <Check className="h-3 w-3 shrink-0" />
      ) : (
        <Copy className="h-3 w-3 shrink-0" />
      )}
      {!iconOnly && <span>{copied ? "Copied" : label}</span>}
    </button>
  );
}

function CompareScreenshotSlider({
  rawSrc,
  annotatedSrc,
  isMobile,
}: {
  rawSrc: string;
  annotatedSrc: string;
  isMobile: boolean;
}) {
  const [position, setPosition] = useState(55);

  const content = (
    <div className="relative h-full w-full select-none overflow-hidden rounded-md">
      {/* Annotated (full width underneath, right side revealed) */}
      <img
        src={annotatedSrc}
        alt="Annotated screenshot"
        className="block h-full w-full object-contain"
        draggable={false}
      />
      {/* Raw (clipped to left side) */}
      <div
        className="pointer-events-none absolute inset-0 overflow-hidden"
        style={{ clipPath: `inset(0 ${100 - position}% 0 0)` }}
      >
        <img
          src={rawSrc}
          alt="Raw screenshot"
          className="block h-full w-full object-contain"
          draggable={false}
        />
      </div>
      {/* Vertical divider line */}
      <div
        className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-[#54e78b] shadow-[0_0_8px_rgba(84,231,139,0.75)]"
        style={{ left: `${position}%` }}
      >
        <div className="absolute left-1/2 top-1/2 flex h-7 w-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-[#54e78b] bg-[#08090d] font-mono text-[10px] font-bold text-[#54e78b]">
          ↔
        </div>
      </div>
      {/* Corner labels */}
      <span className="pointer-events-none absolute left-2 top-2 z-10 rounded bg-[#08090d]/85 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-zinc-200">
        Raw
      </span>
      <span className="pointer-events-none absolute right-2 top-2 z-10 rounded bg-[#08090d]/85 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-[#54e78b]">
        Annotated
      </span>
      {/* Accessible range input covering container for smooth drag/touch/keyboard */}
      <input
        type="range"
        min={0}
        max={100}
        value={position}
        onChange={(e) => setPosition(Number(e.target.value))}
        aria-label="Compare raw and annotated screenshot"
        className="absolute inset-0 z-20 h-full w-full cursor-ew-resize opacity-0"
      />
    </div>
  );

  if (isMobile) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center bg-[#060608] px-4 py-4">
        <div className="mx-auto flex h-full max-h-[395px] w-full max-w-[240px] flex-col rounded-[1.5rem] border border-white/15 bg-[#0c0e13] p-2 shadow-lg">
          <div className="mx-auto mb-1.5 h-1 w-10 shrink-0 rounded-full bg-white/15" />
          <div className="min-h-0 flex-1 overflow-hidden rounded-[1rem]">
            {content}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-0 flex-1 items-center justify-center bg-[#060608] p-2">
      <div className="relative h-full w-full">{content}</div>
    </div>
  );
}

function getAuthHeaders(token: string | null): Record<string, string> {
  return token ? { Authorization: `Bearer ${token}` } : {};
}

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

const SEVERITY_STYLES: Record<
  string,
  { badge: string; border: string; dot: string }
> = {
  critical: {
    badge: "bg-red-500/15 text-red-300 border-red-500/35",
    border: "border-red-500/25 hover:border-red-400/50",
    dot: "bg-red-400",
  },
  high: {
    badge: "bg-orange-500/15 text-orange-300 border-orange-500/35",
    border: "border-orange-500/25 hover:border-orange-400/50",
    dot: "bg-orange-400",
  },
  medium: {
    badge: "bg-amber-500/15 text-amber-300 border-amber-500/35",
    border: "border-amber-500/20 hover:border-amber-400/45",
    dot: "bg-amber-400",
  },
  low: {
    badge: "bg-cyan-500/15 text-cyan-300 border-cyan-500/35",
    border: "border-cyan-500/20 hover:border-cyan-400/45",
    dot: "bg-cyan-400",
  },
};

const METHOD_STYLES: Record<string, string> = {
  GET: "bg-cyan-500/15 text-cyan-300 border-cyan-500/30",
  POST: "bg-mint/15 text-mint border-mint/30",
  PUT: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  PATCH: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  DELETE: "bg-red-500/15 text-red-300 border-red-500/30",
};

const PIPELINE_STAGES = [
  { id: 1, key: "layer 1", label: "Layer 1: UI & A11y", desc: "Playwright + Pillow" },
  { id: 2, key: "layer 2", label: "Layer 2: Flows & Network", desc: "JS · CORS · 4xx/5xx" },
  { id: 3, key: "layer 3", label: "Layer 3: API & Security", desc: "Headers · Edge cases" },
  { id: 4, key: "strands", label: "AWS Strands Agent", desc: "Executive report" },
];

function getActiveStageIndex(job: ScanJob): number {
  const msg = (job.progress_message || "").toLowerCase();
  if (job.status === "completed") return 4;
  if (msg.includes("strands") || msg.includes("report")) return 3;
  if (msg.includes("layer 3")) return 2;
  if (msg.includes("layer 2")) return 1;
  return 0;
}

function getScorePalette(score: number) {
  if (score >= 80) {
    return { stroke: "#54e78b", text: "text-[#54e78b]", glow: "rgba(84,231,139,0.28)", label: "Healthy" };
  }
  if (score >= 50) {
    return { stroke: "#f59e0b", text: "text-amber-400", glow: "rgba(245,158,11,0.25)", label: "Needs Work" };
  }
  return { stroke: "#ef4444", text: "text-red-400", glow: "rgba(239,68,68,0.28)", label: "Critical Risk" };
}

function HealthScoreGauge({ score }: { score: number }) {
  const [displayScore, setDisplayScore] = useState(0);
  const clamped = Math.max(0, Math.min(100, score));
  const palette = getScorePalette(clamped);

  useEffect(() => {
    let frame = 0;
    const start = performance.now();
    const duration = 750;
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplayScore(Math.round(clamped * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [clamped]);

  const radius = 50;
  const circumference = 2 * Math.PI * radius;
  const targetOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="relative flex h-32 w-32 shrink-0 items-center justify-center">
      <svg className="h-full w-full -rotate-90" viewBox="0 0 120 120" aria-label={`Health score ${clamped} out of 100`}>
        <circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke="rgba(255,255,255,0.08)"
          strokeWidth="9"
        />
        <motion.circle
          cx="60"
          cy="60"
          r={radius}
          fill="none"
          stroke={palette.stroke}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={circumference}
          initial={{ strokeDashoffset: circumference }}
          animate={{ strokeDashoffset: targetOffset }}
          transition={{ duration: 0.85, ease: [0.22, 1, 0.36, 1] }}
          style={{
            filter: `drop-shadow(0 0 8px ${palette.glow})`,
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        <span
          className={`font-display text-3xl font-bold leading-none ${palette.text} ${
            clamped >= 80 ? "bs-glow" : ""
          }`}
        >
          {displayScore}
        </span>
        <span className="mt-1 font-mono text-[10px] uppercase tracking-widest text-zinc-400">
          / 100
        </span>
      </div>
    </div>
  );
}

function ScanPipelineTerminal({ job }: { job: ScanJob }) {
  const activeIdx = getActiveStageIndex(job);

  return (
    <div className="glass-card relative overflow-hidden rounded-lg border-white/10">
      {/* Subtle scanning beam */}
      <div className="relative h-0.5 w-full overflow-hidden bg-white/5">
        <div className="terminal-scan-beam h-full w-1/3" />
      </div>
      {/* Terminal Chrome */}
      <div className="flex items-center justify-between border-b border-white/10 bg-[#0b0d10]/90 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-red-500/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-amber-400/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-[#54e78b]/80" />
          <span className="ml-2 flex items-center gap-1.5 font-mono text-xs text-zinc-400">
            <Terminal className="h-3.5 w-3.5 text-cyan-400" />
            blindspot-runner — job:{job.job_id}
          </span>
        </div>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-500/30 bg-cyan-500/10 px-2.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-cyan-300">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-cyan-400" />
          {job.status}
        </span>
      </div>

      {/* Stage Grid */}
      <div className="p-5">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {PIPELINE_STAGES.map((stage, idx) => {
            const isLayerEnabled =
              stage.id === 4 || job.layers.includes(stage.id);
            const isDone = idx < activeIdx && isLayerEnabled;
            const isActive = idx === activeIdx && isLayerEnabled;
            const isSkipped = !isLayerEnabled;

            return (
              <div
                key={stage.id}
                className={`rounded-xl border p-3.5 transition ${
                  isActive
                    ? "border-cyan-400/50 bg-cyan-500/10 shadow-[0_0_20px_rgba(34,211,238,0.12)]"
                    : isDone
                    ? "border-[#54e78b]/35 bg-[#54e78b]/10"
                    : isSkipped
                    ? "border-white/5 bg-white/[0.01] opacity-45"
                    : "border-white/10 bg-white/[0.02]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-zinc-400">
                    Stage {idx + 1}/4
                  </span>
                  {isActive ? (
                    <Loader2 className="h-4 w-4 animate-spin text-cyan-400" />
                  ) : isDone ? (
                    <CheckCircle2 className="h-4 w-4 text-[#54e78b]" />
                  ) : (
                    <span className="h-2.5 w-2.5 rounded-full bg-zinc-700" />
                  )}
                </div>
                <div className="mt-2 font-display text-sm font-semibold text-white">
                  {stage.label}
                </div>
                <div className="mt-0.5 font-mono text-[11px] text-zinc-400">
                  {isSkipped ? "Skipped" : stage.desc}
                </div>
              </div>
            );
          })}
        </div>

        {/* Live Log Line */}
        <div className="mt-4 flex items-center gap-2.5 rounded-xl border border-white/10 bg-[#09090b]/90 px-4 py-3 font-mono text-xs text-zinc-300">
          <span className="text-[#54e78b]">$</span>
          <span className="truncate">{job.progress_message}</span>
          <span className="ml-auto hidden shrink-0 text-zinc-500 sm:inline">
            target={job.url}
          </span>
        </div>
      </div>
    </div>
  );
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      return (
        <code
          key={idx}
          className="rounded border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[12px] text-cyan-300"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function ReportMarkdown({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  return (
    <div className="space-y-2 text-sm leading-relaxed text-zinc-300">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trim();
        if (!line) return <div key={idx} className="h-1" />;

        // Hide developer-local LLM key / .env setup instructions from end users
        const lower = line.toLowerCase();
        if (
          lower.includes("gemini_api_key") ||
          lower.includes("groq_api_key") ||
          lower.includes("ollama") ||
          lower.includes("backend/.env")
        ) {
          return null;
        }

        if (line.startsWith("## ")) {
          const heading = line.slice(3);
          const dashIdx = heading.indexOf(" — ");
          return (
            <h3
              key={idx}
              className="pt-1 font-display text-lg font-bold tracking-tight text-white"
            >
              {dashIdx !== -1 ? (
                <>
                  <span>{renderInlineMarkdown(heading.slice(0, dashIdx))}</span>
                  <span className="hidden sm:inline">{" — "}</span>
                  <span className="mt-0.5 block break-all text-sm font-medium text-cyan-300 sm:mt-0 sm:inline sm:break-normal sm:text-lg sm:font-bold sm:text-white">
                    {renderInlineMarkdown(heading.slice(dashIdx + 3))}
                  </span>
                </>
              ) : (
                renderInlineMarkdown(heading)
              )}
            </h3>
          );
        }
        if (line.startsWith("### ")) {
          return (
            <h4
              key={idx}
              className="pt-3 font-display text-sm font-semibold uppercase tracking-wider text-[#54e78b]"
            >
              {renderInlineMarkdown(line.slice(4))}
            </h4>
          );
        }
        if (line.startsWith("> ")) {
          return (
            <p
              key={idx}
              className="mt-3 border-t border-white/[0.07] pt-3 font-mono text-[11px] leading-relaxed text-zinc-500"
            >
              {renderInlineMarkdown(line.slice(2))}
            </p>
          );
        }
        if (line.startsWith("- ") || line.startsWith("* ")) {
          return (
            <div key={idx} className="flex items-start gap-2.5 pl-1">
              <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#54e78b]" />
              <span>{renderInlineMarkdown(line.slice(2))}</span>
            </div>
          );
        }
        const numMatch = line.match(/^(\d+)\.\s+(.*)$/);
        if (numMatch) {
          return (
            <div
              key={idx}
              className="flex items-start gap-3 rounded-xl border border-white/[0.07] bg-white/[0.025] px-3.5 py-2.5"
            >
              <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-md bg-[#54e78b]/15 font-mono text-[11px] font-semibold text-[#54e78b]">
                {numMatch[1]}
              </span>
              <span className="min-w-0 flex-1">
                {renderInlineMarkdown(numMatch[2])}
              </span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineMarkdown(line)}</p>;
      })}
    </div>
  );
}

function formatRelativeTime(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return "";
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function formatEndpointDisplay(
  rawUrl: string,
  baseUrl: string
): { short: string; isFirstParty: boolean } {
  try {
    const parsed = new URL(rawUrl);
    const base = new URL(baseUrl);
    return {
      short: `${parsed.origin}${parsed.pathname}`,
      isFirstParty: parsed.origin === base.origin,
    };
  } catch {
    return { short: rawUrl, isFirstParty: false };
  }
}

function RecentScansDrawer({
  open,
  onClose,
  scans,
  activeJobId,
  onSelect,
  user,
}: {
  open: boolean;
  onClose: () => void;
  scans: ScanJob[];
  activeJobId?: string;
  onSelect: (scan: ScanJob) => void;
  user: AuthUser | null;
}) {
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <div
          className="fixed inset-0 z-50 flex justify-end"
          role="dialog"
          aria-modal="true"
          aria-label="Recent Scans"
        >
          {/* Backdrop */}
          <motion.button
            type="button"
            aria-label="Close recent scans drawer"
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed inset-0 bg-black/65 backdrop-blur-sm"
          />

          {/* Drawer Panel */}
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", stiffness: 360, damping: 36 }}
            className="relative z-10 flex h-full w-full max-w-md flex-col border-l border-white/10 bg-[#0e0e11]/95 shadow-2xl backdrop-blur-xl"
          >
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div className="flex items-center gap-2.5">
            <History className="h-4 w-4 text-cyan-400" />
            <h2 className="font-display text-base font-semibold text-white">
              Recent Scans
            </h2>
            <span className="rounded-full border border-white/10 bg-white/5 px-2 py-0.5 font-mono text-[11px] text-zinc-300">
              {scans.length}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/5 text-zinc-300 transition hover:border-white/25 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="hud-scroll flex-1 space-y-2.5 overflow-y-auto p-4">
          {!user ? (
            <div className="rounded-lg border border-dashed border-white/15 bg-[#08090d] p-6 text-center">
              <UserIcon className="mx-auto mb-2 h-6 w-6 text-zinc-500" />
              <p className="text-sm font-medium text-white">
                Sign in to view your scan history
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Recent scans are strictly private to each account.
              </p>
              <div className="mt-4 flex justify-center gap-2">
                <Link
                  href="/signin"
                  onClick={onClose}
                  className="inline-flex h-9 items-center rounded-lg border border-white/15 bg-white/5 px-4 text-xs font-medium text-white hover:border-white/30"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  onClick={onClose}
                  className="inline-flex h-9 items-center rounded-lg bg-[#54e78b] px-4 text-xs font-bold text-[#05120a] hover:bg-[#6ef09f]"
                >
                  Sign Up
                </Link>
              </div>
            </div>
          ) : scans.length === 0 ? (
            <div className="rounded-xl border border-dashed border-white/15 p-8 text-center text-sm text-zinc-400">
              No scans yet. Run your first audit to populate history.
            </div>
          ) : (
            scans.map((item) => {
              const isSelected = item.job_id === activeJobId;
              const isFailed = item.status === "failed";
              const palette = getScorePalette(item.summary.score);
              const relTime = formatRelativeTime(item.created_at);
              return (
                <button
                  key={item.job_id}
                  type="button"
                  onClick={() => {
                    onSelect(item);
                    onClose();
                  }}
                  className={`flex w-full items-center justify-between gap-3 rounded-lg border p-3.5 text-left transition ${
                    isSelected
                      ? "border-[#54e78b]/50 bg-[#54e78b]/10"
                      : "border-white/10 bg-[#08090d] hover:border-white/25 hover:bg-white/[0.04]"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-mono text-xs font-medium text-white" title={item.url}>
                      {item.url}
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                      <span
                        className={`rounded-md border px-1.5 py-0.5 font-mono text-[10px] uppercase ${
                          item.status === "completed"
                            ? "border-[#54e78b]/30 bg-[#54e78b]/10 text-[#54e78b]"
                            : isFailed
                            ? "border-red-500/30 bg-red-500/10 text-red-300"
                            : "border-cyan-500/30 bg-cyan-500/10 text-cyan-300"
                        }`}
                      >
                        {item.status}
                      </span>
                      <span>{item.summary.total_issues} issues</span>
                      {relTime && (
                        <span className="font-mono text-[10px] text-zinc-500">
                          {relTime}
                        </span>
                      )}
                    </div>
                  </div>
                  <div
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border bg-[#0c0e13] font-display text-sm font-bold ${
                      isFailed
                        ? "border-red-500/25 font-mono text-xs text-red-400/90"
                        : `border-white/10 text-base ${palette.text}`
                    }`}
                  >
                    {isFailed ? "ERR" : item.summary.score}
                  </div>
                </button>
              );
            })
          )}
        </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}

export default function Home() {
  const [url, setUrl] = useState("https://example.com");
  const [layers, setLayers] = useState<number[]>([1, 2, 3]);
  const [job, setJob] = useState<ScanJob | null>(null);
  const [recentJobs, setRecentJobs] = useState<ScanJob[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [viewportTab, setViewportTab] = useState<"desktop" | "mobile" | "flow">("desktop");
  const [showAnnotated, setShowAnnotated] = useState(true);
  const [compareMode, setCompareMode] = useState(false);
  const [evidencePulse, setEvidencePulse] = useState(false);
  const [severityFilters, setSeverityFilters] = useState<string[]>([]);
  const [layerFilters, setLayerFilters] = useState<string[]>([]);

  const toggleSeverityFilter = (val: string) => {
    if (val === "all") {
      setSeverityFilters([]);
      return;
    }
    setSeverityFilters((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
    );
  };

  const toggleLayerFilter = (val: string) => {
    if (val === "all") {
      setLayerFilters([]);
      return;
    }
    setLayerFilters((prev) =>
      prev.includes(val) ? prev.filter((x) => x !== val) : [...prev, val]
    );
  };
  const [expandedIssueId, setExpandedIssueId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);

  const getInitials = (name: string) =>
    name
      .trim()
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0]?.toUpperCase() || "")
      .join("") || "U";

  useEffect(() => {
    if (!profileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setProfileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [profileOpen]);

  const signOut = async () => {
    try {
      if (token) {
        await fetch(`${API_BASE}/api/auth/signout`, {
          method: "POST",
          headers: getAuthHeaders(token),
        });
      }
    } catch {
      // ignore network error on sign out
    }
    localStorage.removeItem("blindspot_token");
    localStorage.removeItem("blindspot_user");
    setToken(null);
    setUser(null);
    setRecentJobs([]);
  };

  const downloadPdf = async () => {
    if (!job || downloadingPdf) return;
    if (!user || !token) {
      window.location.href = "/signin";
      return;
    }
    setDownloadingPdf(true);
    try {
      const res = await fetch(`${API_BASE}/api/scans/${job.job_id}/report.pdf`, {
        headers: getAuthHeaders(token),
      });
      if (res.status === 401) {
        localStorage.removeItem("blindspot_token");
        localStorage.removeItem("blindspot_user");
        window.location.href = "/signin";
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      const blobUrl = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = blobUrl;
      a.download = `blindspot-report-${job.job_id}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(blobUrl);
    } catch (err) {
      setError(
        err instanceof Error
          ? `PDF download failed: ${err.message}`
          : "PDF download failed"
      );
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleToggleIssue = (issue: Issue, isOpen: boolean) => {
    setExpandedIssueId(isOpen ? null : issue.id);
    if (!isOpen && job) {
      if (issue.layer === 2 && job.screenshots?.layer2_flow) {
        setViewportTab("flow");
      } else if (issue.viewport === "mobile") {
        setViewportTab("mobile");
      } else {
        setViewportTab("desktop");
      }
      setCompareMode(false);
      setShowAnnotated(true);
      setEvidencePulse(true);
      setTimeout(() => setEvidencePulse(false), 900);
    }
  };

  const selectJob = useCallback((selected: ScanJob) => {
    setJob(selected);
    setUrl(selected.url);
    setViewportTab("desktop");
    setShowAnnotated(true);
    setCompareMode(false);
    setExpandedIssueId(selected.issues[0]?.id ?? null);
  }, []);

  useEffect(() => {
    const savedToken = localStorage.getItem("blindspot_token");
    if (!savedToken) return;
    setToken(savedToken);
    fetch(`${API_BASE}/api/auth/me`, { headers: getAuthHeaders(savedToken) })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.user) {
          setUser(data.user);
          return fetch(`${API_BASE}/api/scans`, {
            headers: getAuthHeaders(savedToken),
          })
            .then((sr) => (sr.ok ? sr.json() : []))
            .then((scans: ScanJob[]) => setRecentJobs(scans));
        }
        localStorage.removeItem("blindspot_token");
        localStorage.removeItem("blindspot_user");
        setToken(null);
        return null;
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!job || (job.status !== "queued" && job.status !== "running")) return;
    const timer = setInterval(async () => {
      try {
        const res = await fetch(`${API_BASE}/api/scans/${job.job_id}`, {
          headers: getAuthHeaders(token),
        });
        if (res.ok) {
          const updated: ScanJob = await res.json();
          setJob(updated);
          if (updated.status === "completed" || updated.status === "failed") {
            setLoading(false);
            if (updated.issues.length > 0) {
              setExpandedIssueId(updated.issues[0].id);
            }
            if (user) {
              setRecentJobs((prev) => [
                updated,
                ...prev.filter((p) => p.job_id !== updated.job_id),
              ]);
            }
          }
        }
      } catch {
        // ignore transient poll errors
      }
    }, 1200);
    return () => clearInterval(timer);
  }, [job, token, user]);

  const startScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !token) {
      window.location.href = "/signin";
      return;
    }
    setError(null);
    setLoading(true);
    setExpandedIssueId(null);
    try {
      const normalized = url.startsWith("http") ? url : `https://${url}`;
      const res = await fetch(`${API_BASE}/api/scans`, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...getAuthHeaders(token) },
        body: JSON.stringify({ url: normalized, layers }),
      });
      if (res.status === 401) {
        localStorage.removeItem("blindspot_token");
        localStorage.removeItem("blindspot_user");
        window.location.href = "/signin";
        return;
      }
      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || `HTTP ${res.status}`);
      }
      const created: ScanJob = await res.json();
      setJob(created);
      setViewportTab("desktop");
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
    const sevOk =
      severityFilters.length === 0
        ? true
        : severityFilters.includes(issue.severity);
    const layerOk =
      layerFilters.length === 0
        ? true
        : layerFilters.includes(String(issue.layer));
    return sevOk && layerOk;
  });

  const isRunning = job?.status === "queued" || job?.status === "running";
  const scorePalette = job ? getScorePalette(job.summary.score) : getScorePalette(100);

  return (
    <MotionConfig reducedMotion="user">
    <div className="mesh-bg relative min-h-screen overflow-x-hidden">
      <div className="scanline-overlay" aria-hidden="true" />

      {/* Fixed Top Header */}
      <header className="fixed inset-x-0 top-0 z-40 border-b border-white/10 bg-[#08090d]/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <a href="#audit" className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#54e78b]/35 bg-[#54e78b]/10 text-[#54e78b]">
              <Eye className="h-5 w-5" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-white">
              BlindSpot
            </span>
          </a>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Primary sections">
            <a
              href="#audit"
              className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
            >
              Audit
            </a>
            {job &&
              [
                { href: "#evidence", label: "Evidence" },
                { href: "#issues", label: "Issues" },
                { href: "#endpoints", label: "Endpoints" },
                { href: "#report", label: "Report" },
              ].map((link) => (
                <a
                  key={link.href}
                  href={link.href}
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-zinc-300 transition hover:bg-white/[0.06] hover:text-white"
                >
                  {link.label}
                </a>
              ))}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              className="inline-flex h-9 items-center gap-2 rounded-lg border border-white/15 bg-white/[0.05] px-3 text-xs font-medium text-white transition hover:border-[#54e78b]/40 hover:bg-white/[0.09] sm:px-3.5"
            >
              <History className="h-3.5 w-3.5 text-[#54e78b]" />
              <span className="hidden sm:inline">Recent Scans</span>
              {user && recentJobs.length > 0 && (
                <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">
                  {recentJobs.length}
                </span>
              )}
            </button>

            {user ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileOpen((v) => !v)}
                  aria-label="Open profile menu"
                  aria-expanded={profileOpen}
                  title={user.name}
                  className="flex h-9 w-9 items-center justify-center rounded-full border border-[#54e78b]/40 bg-[#54e78b]/15 font-display text-xs font-bold text-[#54e78b] transition hover:bg-[#54e78b]/25"
                >
                  {getInitials(user.name)}
                </button>
                {profileOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-40"
                      onClick={() => setProfileOpen(false)}
                      aria-hidden="true"
                    />
                    <div className="absolute right-0 z-50 mt-2 w-56 rounded-lg border border-white/10 bg-[#0c0e13] p-1.5 shadow-2xl">
                      <div className="border-b border-white/10 px-3 py-2">
                        <div className="truncate text-sm font-semibold text-white">
                          {user.name}
                        </div>
                        <div className="truncate font-mono text-[11px] text-zinc-400">
                          {user.email}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setProfileOpen(false);
                          signOut();
                        }}
                        className="mt-1 flex w-full items-center gap-2 rounded-md px-3 py-2 text-xs font-medium text-red-300 transition hover:bg-red-500/10"
                      >
                        <LogOut className="h-3.5 w-3.5" />
                        Sign Out
                      </button>
                    </div>
                  </>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <Link
                  href="/signin"
                  className="inline-flex h-9 items-center rounded-lg border border-white/15 bg-white/[0.05] px-3 text-xs font-medium text-white transition hover:border-white/30"
                >
                  Sign In
                </Link>
                <Link
                  href="/signup"
                  className="hidden h-9 items-center rounded-lg bg-[#54e78b] px-3.5 text-xs font-bold text-[#05120a] transition hover:bg-[#6ef09f] sm:inline-flex"
                >
                  Sign Up
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="relative z-10 mx-auto max-w-7xl px-4 pb-24 pt-24 sm:px-6 md:pb-14 lg:px-8">
        {/* Hero & URL Audit Bar */}
        <section id="audit" className="relative mb-8">
          <div
            className="hero-ambient-glow absolute -inset-x-8 -top-10 -bottom-6 -z-10"
            aria-hidden="true"
          />
          <div className="mb-6 max-w-4xl">
            <motion.h1
              initial={{ opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, ease: "easeOut" }}
              className="font-display text-[1.75rem] font-bold leading-[1.15] tracking-tight text-white sm:text-4xl lg:text-[2.75rem]"
            >
              Audit every layer from a{" "}
              <span className="whitespace-nowrap bg-gradient-to-r from-[#54e78b] to-cyan-300 bg-clip-text text-transparent">
                single URL.
              </span>
            </motion.h1>
            <motion.p
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.45, delay: 0.08, ease: "easeOut" }}
              className="mt-3 text-sm leading-relaxed text-zinc-400 sm:text-base"
            >
              Automated UI &amp; accessibility checks, interactive flow crash detection,
              safe API security probing, and prioritized fix plans synthesized by{" "}
              <span className="font-medium text-zinc-200">AWS Strands Agents</span>.
            </motion.p>
          </div>

          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, delay: 0.14, ease: "easeOut" }}
            className="glass-card relative overflow-hidden rounded-lg p-4 sm:p-5"
          >
            <div
              className="hero-sweep-beam absolute inset-y-0 left-0 w-1/3"
              aria-hidden="true"
            />
            <form onSubmit={startScan} className="relative z-10 space-y-4">
              <div className="flex flex-col gap-3 sm:flex-row">
                <div className="relative flex-1">
                  <Globe className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-zinc-400" />
                  <input
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://your-site.com"
                    aria-label="Target website URL"
                    className="h-[46px] w-full rounded-lg border border-white/10 bg-[#08090d] pl-12 pr-4 font-mono text-sm text-white placeholder-zinc-500 transition focus:border-[#54e78b]/60 focus:outline-none focus:ring-1 focus:ring-[#54e78b]/30"
                    required
                  />
                </div>
                <button
                  type="submit"
                  disabled={loading}
                  className="inline-flex h-[46px] shrink-0 items-center justify-center gap-2 rounded-lg bg-[#54e78b] px-6 font-display text-sm font-bold text-[#05120a] transition-all duration-200 hover:bg-[#6ef09f] hover:shadow-[0_0_24px_rgba(84,231,139,0.35)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Auditing...
                    </>
                  ) : (
                    <>
                      <Activity className="h-4 w-4" />
                      Run Audit
                    </>
                  )}
                </button>
              </div>

              <div className="flex flex-col items-start gap-2 text-xs sm:flex-row sm:items-center">
                <span className="inline-flex shrink-0 items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  <Layers className="h-3.5 w-3.5 text-cyan-400" /> Layers
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {[
                    { id: 1, label: "L1 · UI & Accessibility" },
                    { id: 2, label: "L2 · Interactive Flows" },
                    { id: 3, label: "L3 · API & Security" },
                  ].map((item) => {
                    const active = layers.includes(item.id);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => toggleLayer(item.id)}
                        aria-pressed={active}
                        className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 font-medium transition ${
                          active
                            ? "border-cyan-400/60 bg-[#0c2329] text-cyan-100"
                            : "border-white/20 bg-[#08090d] text-zinc-200 hover:border-white/40 hover:text-white"
                        }`}
                      >
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            active ? "bg-[#54e78b]" : "bg-zinc-600"
                          }`}
                        />
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 1-Click Demo Preset Chips */}
              <div className="flex flex-wrap items-center gap-2 border-t border-white/[0.08] pt-3 text-xs">
                <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                  Try:
                </span>
                {[
                  { label: "example.com", value: "https://example.com" },
                  {
                    label: "broken_images",
                    value: "https://the-internet.herokuapp.com/broken_images",
                  },
                  { label: "Self-Audit", value: "http://localhost:3000/" },
                ].map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setUrl(preset.value)}
                    className="inline-flex h-7 items-center rounded-md border border-white/15 bg-[#08090d] px-2.5 font-mono text-[11px] text-zinc-200 transition hover:border-[#54e78b]/50 hover:text-[#54e78b]"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </form>

            {error && (
              <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-sm text-red-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
                <span className="break-words">{error}</span>
              </div>
            )}
          </motion.div>
        </section>

        {/* Live Scan Pipeline Terminal */}
        <AnimatePresence mode="wait">
          {job && isRunning && (
            <motion.section
              key="pipeline-terminal"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="mb-8"
            >
              <ScanPipelineTerminal job={job} />
            </motion.section>
          )}
        </AnimatePresence>

        {/* Active Job Failure Banner */}
        {job && job.status === "failed" && (
          <section className="mb-8 rounded-2xl border border-red-500/35 bg-red-950/30 p-5 backdrop-blur-md">
            <div className="flex items-start gap-3">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-red-400" />
              <div className="min-w-0">
                <h2 className="font-display text-base font-semibold text-red-200">
                  Audit failed for <span className="font-mono">{job.url}</span>
                </h2>
                <p className="mt-1 break-words font-mono text-xs text-red-300/90">
                  {job.progress_message}
                </p>
              </div>
            </div>
          </section>
        )}

        {/* Animated Health Score & Bento Summary */}
        {job && job.status === "completed" && (
          <section className="animate-fade-up mb-8 space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <div className="font-mono text-xs uppercase tracking-widest text-emerald-400/80">
                  01 / SUMMARY
                </div>
                <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-white md:text-2xl">
                  Audit Summary
                </h2>
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={downloadPdf}
                  disabled={downloadingPdf}
                  className="inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-lg border border-[#54e78b]/40 bg-[#54e78b]/15 px-3.5 font-mono text-xs font-semibold text-[#54e78b] transition hover:bg-[#54e78b]/25 disabled:cursor-not-allowed disabled:opacity-60 sm:h-9 sm:text-sm"
                >
                  {downloadingPdf ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Download className="h-3.5 w-3.5" />
                  )}
                  {downloadingPdf ? "Generating PDF..." : "Download PDF"}
                </button>
              </div>
            </div>

            <div className="grid gap-4 lg:grid-cols-12">
              {/* Health Score Gauge Card */}
              <div className="glass-card flex flex-col items-center gap-5 rounded-lg p-6 sm:flex-row lg:col-span-5">
                <HealthScoreGauge score={job.summary.score} />
                <div className="min-w-0 flex-1 text-center sm:text-left">
                  <div className="inline-flex items-center gap-1.5 rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-zinc-300">
                    <CheckCircle2 className="h-3 w-3 text-[#54e78b]" />
                    Audit Complete
                  </div>
                  <h2 className="mt-2 font-display text-xl font-bold text-white">
                    {scorePalette.label}
                  </h2>
                  <p className="mt-1 truncate font-mono text-xs text-zinc-400" title={job.url}>
                    {job.url}
                  </p>
                  <div className="mt-3 flex flex-wrap justify-center gap-2 sm:justify-start">
                    {[
                      { key: "1", label: "L1" },
                      { key: "2", label: "L2" },
                      { key: "3", label: "L3" },
                    ].map((l) => (
                      <span
                        key={l.key}
                        className="rounded-md border border-white/10 bg-[#08090d] px-2.5 py-1 font-mono text-[11px] text-zinc-300"
                      >
                        <span className="text-cyan-300">{l.label}:</span>{" "}
                        <span className="font-semibold text-white">
                          {job.summary.layer_counts[l.key] ?? 0}
                        </span>
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Severity Bento Grid */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:col-span-7">
                {[
                  {
                    label: "Critical",
                    value: job.summary.critical,
                    color: "text-red-400",
                    ring: "hover:border-red-500/40",
                    bar: "bg-red-400",
                  },
                  {
                    label: "High",
                    value: job.summary.high,
                    color: "text-orange-400",
                    ring: "hover:border-orange-500/40",
                    bar: "bg-orange-400",
                  },
                  {
                    label: "Medium",
                    value: job.summary.medium,
                    color: "text-amber-400",
                    ring: "hover:border-amber-500/40",
                    bar: "bg-amber-400",
                  },
                  {
                    label: "Low",
                    value: job.summary.low,
                    color: "text-cyan-300",
                    ring: "hover:border-cyan-400/40",
                    bar: "bg-cyan-400",
                  },
                ].map((stat) => {
                  const key = stat.label.toLowerCase();
                  const isActive = severityFilters.includes(key);
                  return (
                  <button
                    key={stat.label}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => {
                      setSeverityFilters((prev) =>
                        prev.includes(key) ? prev.filter((x) => x !== key) : [key]
                      );
                      document
                        .getElementById("issues")
                        ?.scrollIntoView({ behavior: "smooth" });
                    }}
                    className={`glass-card flex flex-col justify-between rounded-lg p-4 text-left transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-400/35 ${
                      isActive ? "ring-1 ring-[#54e78b]/70 border-[#54e78b]/50" : stat.ring
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-zinc-400">
                        {stat.label}
                      </span>
                      <span className={`h-2 w-2 rounded-full ${stat.bar}`} />
                    </div>
                    <div className={`mt-3 font-display text-3xl font-bold ${stat.color}`}>
                      {stat.value}
                    </div>
                    <span className="mt-1 font-mono text-[10px] text-zinc-400">
                      {isActive ? "Active · Clear" : "Filter →"}
                    </span>
                  </button>
                  );
                })}
              </div>
            </div>
          </section>
        )}

        {/* Evidence Screenshot Viewer & Issues Split */}
        {job && job.status === "completed" && (
          <div className="grid items-stretch gap-6 lg:grid-cols-12">
            {/* Evidence Screenshot Viewer */}
            <section
              id="evidence"
              className={`glass-card animate-fade-up flex min-w-0 flex-col rounded-lg p-4 transition-shadow duration-300 sm:p-5 lg:col-span-6 lg:h-[620px] ${
                evidencePulse ? "ring-2 ring-[#54e78b]/70" : ""
              }`}
            >
              <div className="mb-4">
                <div className="font-mono text-xs uppercase tracking-widest text-emerald-400/80">
                  02 / EVIDENCE
                </div>
                <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-white md:text-2xl">
                  Visual Evidence
                </h2>
              </div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#08090d] p-1">
                  <button
                    type="button"
                    onClick={() => setViewportTab("desktop")}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 py-0 text-xs font-medium transition ${
                      viewportTab === "desktop"
                        ? "bg-white/10 text-white shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Monitor className="h-3.5 w-3.5" /> Desktop
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewportTab("mobile")}
                    className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 py-0 text-xs font-medium transition ${
                      viewportTab === "mobile"
                        ? "bg-white/10 text-white shadow-sm"
                        : "text-zinc-400 hover:text-zinc-200"
                    }`}
                  >
                    <Smartphone className="h-3.5 w-3.5" /> Mobile
                  </button>
                  {job.screenshots?.layer2_flow && (
                    <button
                      type="button"
                      onClick={() => setViewportTab("flow")}
                      className={`inline-flex h-7 items-center gap-1.5 rounded-md px-3 py-0 text-xs font-medium transition ${
                        viewportTab === "flow"
                          ? "bg-white/10 text-white shadow-sm"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      <Activity className="h-3.5 w-3.5" /> Flow
                    </button>
                  )}
                </div>

                {viewportTab !== "flow" && (
                  <div className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-[#08090d] p-1 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode(false);
                        setShowAnnotated(true);
                      }}
                      className={`inline-flex h-7 items-center rounded-md px-2.5 py-0 font-medium transition ${
                        !compareMode && showAnnotated
                          ? "bg-[#54e78b]/20 text-[#54e78b]"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      Annotated
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCompareMode(false);
                        setShowAnnotated(false);
                      }}
                      className={`inline-flex h-7 items-center rounded-md px-2.5 py-0 font-medium transition ${
                        !compareMode && !showAnnotated
                          ? "bg-white/10 text-white"
                          : "text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      Raw
                    </button>
                    {job.screenshots?.[`${viewportTab}_raw`] &&
                      job.screenshots?.[`${viewportTab}_annotated`] && (
                        <button
                          type="button"
                          onClick={() => setCompareMode(true)}
                          className={`inline-flex h-7 items-center rounded-md px-2.5 py-0 font-medium transition ${
                            compareMode
                              ? "bg-cyan-500/20 text-cyan-200"
                              : "text-zinc-400 hover:text-zinc-200"
                          }`}
                        >
                          Compare
                        </button>
                      )}
                  </div>
                )}
              </div>

              {/* Browser Chrome Frame */}
              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-lg border border-white/10 bg-[#09090b]">
                <div className="flex shrink-0 items-center gap-2 border-b border-white/10 bg-white/[0.03] px-3 py-2">
                  <span className="h-2.5 w-2.5 rounded-full bg-red-500/75" />
                  <span className="h-2.5 w-2.5 rounded-full bg-amber-400/75" />
                  <span className="h-2.5 w-2.5 rounded-full bg-[#54e78b]/75" />
                  <div className="ml-2 min-w-0 flex-1 truncate rounded-md border border-white/10 bg-[#09090b] px-2.5 py-0.5 font-mono text-[11px] text-zinc-400">
                    {job.url}
                  </div>
                </div>

                {compareMode &&
                viewportTab !== "flow" &&
                job.screenshots?.[`${viewportTab}_raw`] &&
                job.screenshots?.[`${viewportTab}_annotated`] ? (
                  <CompareScreenshotSlider
                    rawSrc={`${API_BASE}${job.screenshots[`${viewportTab}_raw`]}`}
                    annotatedSrc={`${API_BASE}${job.screenshots[`${viewportTab}_annotated`]}`}
                    isMobile={viewportTab === "mobile"}
                  />
                ) : activeScreenshot ? (
                  viewportTab === "mobile" ? (
                    <div className="flex min-h-0 flex-1 items-center justify-center bg-[#060608] px-4 py-4">
                      <div className="mx-auto flex h-full max-h-[395px] w-full max-w-[240px] flex-col rounded-[1.5rem] border border-white/15 bg-[#0c0e13] p-2 shadow-lg">
                        <div className="mx-auto mb-1.5 h-1 w-10 shrink-0 rounded-full bg-white/15" />
                        <img
                          src={`${API_BASE}${activeScreenshot}`}
                          alt={`${viewportTab} ${showAnnotated ? "annotated" : "raw"} screenshot`}
                          className="min-h-0 w-full flex-1 rounded-[1rem] object-contain"
                        />
                      </div>
                    </div>
                  ) : (
                    <div className="flex min-h-0 flex-1 items-center justify-center bg-[#060608] p-2">
                      <img
                        src={`${API_BASE}${activeScreenshot}`}
                        alt={`${viewportTab} ${showAnnotated ? "annotated" : "raw"} screenshot`}
                        className="max-h-full w-auto rounded-md object-contain"
                      />
                    </div>
                  )
                ) : (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 text-sm text-zinc-500">
                    <ImageIcon className="h-6 w-6 opacity-50" />
                    <span>No screenshot captured for this view</span>
                  </div>
                )}
              </div>
            </section>

            {/* Interactive Issue Cards */}
            <section
              id="issues"
              className="glass-card animate-fade-up flex min-w-0 flex-col rounded-lg p-4 sm:p-5 lg:col-span-6 lg:h-[620px]"
            >
              <div className="mb-3 shrink-0 space-y-2.5">
                <div className="flex items-end justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs uppercase tracking-widest text-emerald-400/80">
                      03 / FINDINGS
                    </div>
                    <div className="mt-1 flex items-center gap-2.5">
                      <h2 className="font-display text-xl font-semibold tracking-tight text-white md:text-2xl">
                        Findings
                      </h2>
                      <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-xs text-zinc-300">
                        <ShieldAlert className="h-3 w-3 text-orange-400" />
                        {filteredIssues.length}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Pill Filter Buttons */}
                <div className="flex flex-col gap-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-1.5 border-b border-white/[0.08] pb-2">
                    {[
                      { value: "all", label: "All" },
                      { value: "1", label: "L1" },
                      { value: "2", label: "L2" },
                      { value: "3", label: "L3" },
                    ].map((opt) => {
                      const active =
                        opt.value === "all"
                          ? layerFilters.length === 0
                          : layerFilters.includes(opt.value);
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => toggleLayerFilter(opt.value)}
                          aria-pressed={active}
                          className={`rounded-full border px-2.5 py-1 font-mono font-medium transition ${
                            active
                              ? "border-cyan-400/60 bg-[#0c2329] text-cyan-100"
                              : "border-white/15 bg-[#08090d] text-zinc-300 hover:border-white/30 hover:text-white"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    {[
                      { value: "all", label: "All" },
                      { value: "critical", label: "Critical" },
                      { value: "high", label: "High" },
                      { value: "medium", label: "Medium" },
                      { value: "low", label: "Low" },
                    ].map((opt) => {
                      const active =
                        opt.value === "all"
                          ? severityFilters.length === 0
                          : severityFilters.includes(opt.value);
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => toggleSeverityFilter(opt.value)}
                          aria-pressed={active}
                          className={`rounded-full border px-2.5 py-1 font-mono font-medium transition ${
                            active
                              ? "border-[#54e78b]/60 bg-[#0d2417] text-[#54e78b]"
                              : "border-white/15 bg-[#08090d] text-zinc-300 hover:border-white/30 hover:text-white"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="hud-scroll min-h-0 flex-1 space-y-2.5 overflow-y-auto pr-1">
                <AnimatePresence initial={false}>
                {filteredIssues.length === 0 ? (
                  <motion.div
                    key="no-issues"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    className="rounded-xl border border-[#54e78b]/25 bg-[#54e78b]/10 p-8 text-center text-sm text-[#54e78b]"
                  >
                    No issues match the selected filters.
                  </motion.div>
                ) : (
                  filteredIssues.map((issue) => {
                    const sev = SEVERITY_STYLES[issue.severity] || SEVERITY_STYLES.low;
                    const isOpen = expandedIssueId === issue.id;
                    return (
                      <motion.div
                        layout
                        key={issue.id}
                        initial={{ opacity: 0, y: 8 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -6 }}
                        transition={{ duration: 0.18, ease: "easeOut" }}
                        className={`rounded-xl border bg-[#09090b]/80 transition ${sev.border}`}
                      >
                        <button
                          type="button"
                          onClick={() => handleToggleIssue(issue, isOpen)}
                          aria-expanded={isOpen}
                          className="flex w-full items-start justify-between gap-3 p-3.5 text-left"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span
                                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-mono text-[10px] font-semibold uppercase ${sev.badge}`}
                              >
                                <span className={`h-1.5 w-1.5 rounded-full ${sev.dot}`} />
                                {issue.severity}
                              </span>
                              <span className="rounded-md border border-white/10 bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-cyan-300">
                                L{issue.layer}
                              </span>
                              <span className="text-xs text-zinc-400">
                                {issue.category}
                              </span>
                              {issue.viewport && (
                                <span className="rounded bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                                  {issue.viewport}
                                </span>
                              )}
                            </div>
                            <h3 className="mt-2 font-display text-sm font-semibold text-white">
                              {issue.title}
                            </h3>
                          </div>

                          <div className="flex shrink-0 items-center gap-2 pt-0.5">
                            <span className="font-mono text-[11px] text-zinc-500">
                              {issue.id}
                            </span>
                            <ChevronDown
                              className={`h-4 w-4 text-zinc-400 transition-transform ${
                                isOpen ? "rotate-180 text-[#54e78b]" : ""
                              }`}
                            />
                          </div>
                        </button>

                        {isOpen && (
                          <div className="space-y-3 border-t border-white/[0.07] px-3.5 pb-3.5 pt-3 text-xs">
                            <p className="leading-relaxed text-zinc-300">
                              {issue.description}
                            </p>
                            {issue.target && (
                              <div className="flex items-center justify-between gap-2 overflow-x-auto rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 font-mono text-[11px] text-cyan-300">
                                <div className="min-w-0 truncate">
                                  <span className="text-zinc-500">target: </span>
                                  {issue.target}
                                </div>
                                <CopyButton text={issue.target} label="Copy Selector" />
                              </div>
                            )}
                            {issue.recommendation && (
                              <div className="space-y-2 rounded-md border border-white/10 bg-[#08090d] p-3 text-zinc-200">
                                <div>
                                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-[#54e78b]">
                                    Fix // Recommendation:{" "}
                                  </span>
                                  <span>{issue.recommendation}</span>
                                </div>
                                <div className="flex justify-end">
                                  <CopyButton text={issue.recommendation} label="Copy Fix" />
                                </div>
                              </div>
                            )}
                          </div>
                        )}
                      </motion.div>
                    );
                  })
                )}
                </AnimatePresence>
              </div>
            </section>
          </div>
        )}

        {/* Discovered API Endpoints (04 / ENDPOINTS) */}
        {job && job.status === "completed" && (
          <section
            id="endpoints"
            className="glass-card animate-fade-up mt-8 rounded-lg p-4 sm:p-5"
          >
            <div className="mb-4">
              <div className="font-mono text-xs uppercase tracking-widest text-emerald-400/80">
                04 / ENDPOINTS
              </div>
              <div className="mt-1 flex items-center gap-2.5">
                <h2 className="font-display text-xl font-semibold tracking-tight text-white md:text-2xl">
                  API Endpoints
                </h2>
                <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-white/5 px-2.5 py-0.5 font-mono text-xs text-zinc-300">
                  <Server className="h-3 w-3 text-cyan-400" />
                  {job.discovered_endpoints?.length ?? 0}
                </span>
              </div>
            </div>

            {job.discovered_endpoints && job.discovered_endpoints.length > 0 ? (
              <table className="w-full table-fixed text-left text-xs">
                <thead>
                  <tr className="border-b border-white/10 font-mono text-[10px] uppercase tracking-wider text-zinc-400 sm:text-[11px]">
                    <th className="w-[64px] py-2 pr-2 font-medium sm:w-[82px]">
                      Method
                    </th>
                    <th className="py-2 pr-2 font-medium">Endpoint URL</th>
                    <th className="w-[66px] py-2 text-right font-medium sm:w-[90px]">
                      Status
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {job.discovered_endpoints.map((ep, idx) => {
                    const methodStyle =
                      METHOD_STYLES[ep.method.toUpperCase()] ||
                      "bg-white/10 text-zinc-200 border-white/15";
                    const statusStyle =
                      ep.status >= 500
                        ? "border-red-500/35 bg-red-500/15 text-red-300"
                        : ep.status >= 400
                        ? "border-orange-500/35 bg-orange-500/15 text-orange-300"
                        : "border-[#54e78b]/35 bg-[#54e78b]/15 text-[#54e78b]";
                    const { short, isFirstParty } = formatEndpointDisplay(
                      ep.url,
                      job.url
                    );
                    return (
                      <tr
                        key={`${ep.method}-${ep.url}-${idx}`}
                        className="transition hover:bg-white/[0.03]"
                      >
                        <td className="py-2.5 pr-2 align-middle">
                          <span
                            className={`inline-block rounded-md border px-1.5 py-0.5 font-mono text-[10px] font-semibold sm:px-2 sm:text-[11px] ${methodStyle}`}
                          >
                            {ep.method}
                          </span>
                        </td>
                        <td className="min-w-0 py-2.5 pr-2 align-middle">
                          <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
                            <span
                              className={`inline-block shrink-0 rounded border px-1 py-0.5 font-mono text-[9px] font-semibold uppercase sm:hidden ${
                                isFirstParty
                                  ? "border-[#54e78b]/30 bg-[#54e78b]/10 text-[#54e78b]"
                                  : "border-white/10 bg-white/[0.04] text-zinc-400"
                              }`}
                            >
                              {isFirstParty ? "1P" : "3P"}
                            </span>
                            <span
                              className="min-w-0 flex-1 truncate font-mono text-[11px] text-zinc-200 sm:text-xs"
                              title={ep.url}
                            >
                              {short}
                            </span>
                            <span
                              className={`hidden shrink-0 rounded border px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider sm:inline-block ${
                                isFirstParty
                                  ? "border-[#54e78b]/30 bg-[#54e78b]/10 text-[#54e78b]"
                                  : "border-white/10 bg-white/[0.04] text-zinc-400"
                              }`}
                            >
                              {isFirstParty ? "1st-party" : "3rd-party"}
                            </span>
                            <CopyButton text={ep.url} label="Copy endpoint URL" iconOnly />
                          </div>
                        </td>
                        <td className="py-2.5 text-right align-middle">
                          <span
                            className={`inline-block rounded-full border px-2 py-0.5 font-mono text-[10px] font-semibold sm:px-2.5 sm:text-[11px] ${statusStyle}`}
                          >
                            {ep.status}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            ) : (
              <div className="rounded-md border border-dashed border-white/10 bg-[#08090d] px-4 py-5 text-center font-mono text-xs text-zinc-500">
                No XHR / fetch API endpoints were triggered during this scan.
              </div>
            )}
          </section>
        )}

        {/* AWS Strands Agents Executive Report (05 / AI REPORT) */}
        {job && job.status === "completed" && job.ai_report && (
          <section
            id="report"
            className="animate-fade-up mt-6 overflow-hidden rounded-lg border border-white/10 bg-[#0c0e13]"
          >
            <div className="border-b border-white/10 bg-[#08090d] px-5 py-4 sm:px-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-mono text-xs uppercase tracking-widest text-emerald-400/80">
                    05 / AI REPORT
                  </div>
                  <h2 className="mt-1 font-display text-xl font-semibold tracking-tight text-white md:text-2xl">
                    AI Audit Report
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className={`inline-flex h-8 items-center whitespace-nowrap rounded-lg border border-white/10 bg-[#0c0e13] px-3.5 font-mono text-xs font-semibold sm:h-9 sm:text-sm ${scorePalette.text}`}
                  >
                    Score {job.summary.score}/100
                  </span>
                  <span className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-3.5 font-mono text-xs font-medium text-cyan-200 sm:h-9 sm:text-sm">
                    <Cpu className="h-3.5 w-3.5 shrink-0" />
                    strands-agents SDK
                  </span>
                  <button
                    type="button"
                    onClick={downloadPdf}
                    disabled={downloadingPdf}
                    className="inline-flex h-8 items-center gap-2 whitespace-nowrap rounded-lg border border-[#54e78b]/40 bg-[#54e78b]/15 px-3.5 font-mono text-xs font-semibold text-[#54e78b] transition hover:bg-[#54e78b]/25 disabled:cursor-not-allowed disabled:opacity-60 sm:h-9 sm:text-sm"
                  >
                    {downloadingPdf ? (
                      <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
                    ) : (
                      <Download className="h-4 w-4 shrink-0" />
                    )}
                    Download PDF
                  </button>
                </div>
              </div>
            </div>

            <div className="p-5 sm:p-6">
              <div className="mb-4 flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[#54e78b]/30 bg-[#54e78b]/10 text-[#54e78b]">
                  <Sparkles className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-display text-base font-semibold text-white md:text-lg">
                    AWS Strands Agents — Executive Synthesis
                  </h3>
                  <p className="font-mono text-xs text-zinc-400">
                    Action plan synthesized across enabled layers
                  </p>
                </div>
              </div>

              <ReportMarkdown content={job.ai_report} />
            </div>
          </section>
        )}

        {/* Empty State */}
        {!job && (
          <section className="grid gap-4 sm:grid-cols-3">
            {[
              {
                icon: Monitor,
                title: "Layer 1 · UI & Accessibility",
                desc: "Desktop & mobile screenshots annotated with Pillow bounding boxes for contrast, overflow, alt text, and labels.",
              },
              {
                icon: Activity,
                title: "Layer 2 · Interactive Flows",
                desc: "Clicks buttons and fills forms safely to catch uncaught JS crashes, CORS blocks, broken assets, and 4xx/5xx API errors.",
              },
              {
                icon: ShieldCheck,
                title: "Layer 3 · API & Security",
                desc: "Checks security headers, version leaks, latency, unauthenticated paths, and malformed JSON error handling.",
              },
            ].map((card) => (
              <div
                key={card.title}
                className="glass-card rounded-2xl p-5 transition-all duration-200 hover:-translate-y-0.5 hover:border-emerald-400/35"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl border border-cyan-400/25 bg-cyan-500/10 text-cyan-300">
                  <card.icon className="h-5 w-5" />
                </div>
                <h2 className="mt-4 font-display text-base font-semibold text-white">
                  {card.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">
                  {card.desc}
                </p>
              </div>
            ))}
          </section>
        )}

        {/* Compact footer with subtle vertical hairline pinstripe */}
        <footer className="footer-pinstripe mt-12 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#0c0e13] px-5 py-4 font-mono text-[11px] text-zinc-400">
          <span className="inline-flex items-center gap-1.5">
            <Clock className="h-3.5 w-3.5 text-[#54e78b]" />
            BlindSpot · 3-Layer AI Website Auditor
          </span>
          <span>Powered by AWS Strands Agents</span>
        </footer>
      </main>

      {/* Mobile Floating Bottom Pill Nav (< md, only once a scan is loaded) */}
      {job && (
        <nav
          aria-label="Mobile quick navigation"
          className="fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 items-center gap-1 rounded-full border border-white/15 bg-[#0c0e13]/90 p-1.5 shadow-2xl backdrop-blur-md md:hidden"
        >
          {[
            { href: "#audit", label: "Audit", icon: Activity },
            { href: "#evidence", label: "Shots", icon: ImageIcon },
            { href: "#issues", label: "Issues", icon: ShieldAlert },
            { href: "#report", label: "Report", icon: FileText },
          ].map((item) => (
            <a
              key={item.href}
              href={item.href}
              className="inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-medium text-zinc-200 transition hover:bg-white/10 active:bg-[#54e78b]/20 active:text-[#54e78b]"
            >
              <item.icon className="h-3.5 w-3.5" />
              {item.label}
            </a>
          ))}
        </nav>
      )}

      {/* Recent Scans Slide-Out Drawer */}
      <RecentScansDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        scans={recentJobs}
        activeJobId={job?.job_id}
        onSelect={selectJob}
        user={user}
      />
    </div>
    </MotionConfig>
  );
}
