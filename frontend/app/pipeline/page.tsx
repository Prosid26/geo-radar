"use client";

import * as React from "react";
import {
  Play,
  CalendarClock,
  CheckCircle2,
  AlertCircle,
  Loader2,
  KeyRound,
  RefreshCw,
} from "lucide-react";
import { AppShell } from "@/components/dashboard/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import {
  api,
  clearApiCache,
  formatDateTime,
  peekApiCache,
  PipelineRunItem,
  PipelineStep,
  safeParseJson,
} from "@/lib/api";

interface ParsedRunMetrics {
  step: string;
  trigger?: string;
  fetched?: number;
  inserted?: number;
  updated?: number;
  discarded?: number;
  note?: string;
}

function extractRunMetrics(run: PipelineRunItem): ParsedRunMetrics {
  const meta = safeParseJson(run.metadata);
  const step = String(meta.step || "pipeline");
  const trigger = meta.trigger ? String(meta.trigger) : "api";
  const summary = (meta.summary || {}) as Record<string, unknown>;
  const ingest = (summary.ingest || meta.result || {}) as Record<string, unknown>;

  if (typeof ingest.fetched_raw === "number") {
    return {
      step,
      trigger,
      fetched: ingest.fetched_raw,
      inserted: Number(ingest.inserted ?? 0),
      updated: Number(ingest.updated ?? 0),
      discarded: Number(ingest.discarded_noise ?? 0),
    };
  }

  const sov = (summary.sov || meta.result || {}) as Record<string, unknown>;
  if (typeof sov.total_questions === "number") {
    return {
      step,
      trigger,
      note: `${sov.total_questions} q • ${(sov.models_completed as string[] | undefined)?.length ?? 0} models`,
    };
  }

  const cluster = (summary.cluster || meta.result || {}) as Record<string, unknown>;
  if (typeof cluster.groups_saved === "number") {
    return {
      step,
      trigger,
      note: `${cluster.source_posts_processed ?? "?"} posts → ${cluster.groups_saved} groups`,
    };
  }

  const content = (summary.content || meta.result || {}) as Record<string, unknown>;
  if (typeof content.drafts_generated === "number") {
    return {
      step,
      trigger,
      note: `${content.drafts_generated} drafts generated`,
    };
  }

  return { step, trigger };
}

export default function PipelineSchedulePage() {
  const cachedRuns = peekApiCache<PipelineRunItem[]>("/api/pipeline-runs?limit=50");
  const [runs, setRuns] = React.useState<PipelineRunItem[]>(cachedRuns ?? []);
  const [loading, setLoading] = React.useState(!cachedRuns);
  const [error, setError] = React.useState<string | null>(null);

  const [secret, setSecret] = React.useState("");
  const [triggeringStep, setTriggeringStep] = React.useState<PipelineStep | null>(null);
  const [triggerBanner, setTriggerBanner] = React.useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const loadData = React.useCallback(async () => {
    if (!peekApiCache("/api/pipeline-runs?limit=50")) setLoading(true);
    setError(null);
    try {
      const data = await api.pipelineRuns(50);
      setRuns(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load pipeline history");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const handleTrigger = async (step: PipelineStep) => {
    setTriggeringStep(step);
    setTriggerBanner(null);
    try {
      const res = await api.triggerPipeline(step, secret.trim() || undefined);
      setTriggerBanner({
        tone: "success",
        text: `Triggered '${step}' successfully (Run ${res.run_id.slice(0, 8)} • ${res.status}).`,
      });
      await loadData();
    } catch (e) {
      setTriggerBanner({
        tone: "error",
        text: `Trigger '${step}' failed: ${e instanceof Error ? e.message : "Unknown error"}`,
      });
    } finally {
      setTriggeringStep(null);
    }
  };

  return (
    <AppShell
      title="Pipeline & Schedule"
      subtitle="Audit every execution run, verify idempotency, trigger manual refreshes, and monitor weekly automation"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Trigger Controls + Weekly Schedule Card */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-[#27272A] bg-[#111114] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Trigger Pipeline
              </h2>
              <p className="text-xs text-zinc-400">
                Run individual stages or full end-to-end refresh via FastAPI
              </p>
            </div>
            <div className="relative">
              <KeyRound className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="X-Pipeline-Secret (optional)"
                className="rounded-lg border border-[#27272A] bg-[#09090B] py-1.5 pl-8 pr-3 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none w-56"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {(
              [
                { step: "ingest", label: "Ingest" },
                { step: "sov", label: "SoV" },
                { step: "content", label: "Content" },
                { step: "run-all", label: "Run All" },
              ] as const
            ).map((btn) => {
              const busy = triggeringStep === btn.step;
              const isAll = btn.step === "run-all";
              return (
                <button
                  key={btn.step}
                  onClick={() => handleTrigger(btn.step)}
                  disabled={triggeringStep !== null}
                  className={
                    isAll
                      ? "inline-flex items-center gap-2 rounded-lg bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50 transition-colors"
                      : "inline-flex items-center gap-2 rounded-lg border border-[#27272A] bg-zinc-900 px-4 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50 transition-colors"
                  }
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {busy ? `Running ${btn.label}...` : btn.label}
                </button>
              );
            })}
          </div>

          {triggerBanner && (
            <div
              className={`rounded-lg border px-3 py-2 text-xs ${
                triggerBanner.tone === "success"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : "border-rose-500/30 bg-rose-500/10 text-rose-300"
              }`}
            >
              {triggerBanner.text}
            </div>
          )}
        </div>

        {/* GitHub Actions Weekly Schedule Card */}
        <div className="rounded-xl border border-[#27272A] bg-[#111114] p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-violet-400" />
              <h2 className="text-sm font-semibold text-zinc-100">
                Weekly Automation
              </h2>
            </div>
            <p className="mt-1 text-xs text-zinc-400">
              Configured via <code className="font-mono text-zinc-300">.github/workflows/weekly-pipeline.yml</code>
            </p>
            <div className="mt-4 space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2">
                <span className="text-zinc-400">Schedule</span>
                <span className="font-mono text-zinc-200">0 6 * * 1 (UTC)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2">
                <span className="text-zinc-400">IST Window</span>
                <span className="font-mono text-zinc-200">Mon 11:30 AM</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-[#27272A] bg-[#09090B] px-3 py-2">
                <span className="text-zinc-400">Manual Dispatch</span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                  Enabled
                </span>
              </div>
            </div>
          </div>
          <p className="mt-3 text-[10px] text-zinc-500">
            Uploads <code className="font-mono">output/</code> CSVs &amp; Markdown drafts as workflow artifacts on every run.
          </p>
        </div>
      </div>

      {/* Full Run Audit Table */}
      <div className="rounded-xl border border-[#27272A] bg-[#111114] overflow-hidden">
        <div className="flex items-center justify-between border-b border-[#27272A] px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Pipeline Run Audit Log ({runs.length})
            </h2>
            <p className="text-xs text-zinc-400">
              Live execution history from PostgreSQL (look for <strong className="text-emerald-300">inserted: 0</strong> idempotent re-runs)
            </p>
          </div>
          <button
            onClick={() => {
              clearApiCache();
              loadData();
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-zinc-900 px-2.5 py-1 text-[11px] text-zinc-300 hover:bg-zinc-800"
          >
            <RefreshCw className="h-3 w-3" /> Reload
          </button>
        </div>

        {loading && runs.length === 0 ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#27272A] bg-zinc-900/60 text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-5 py-3 font-medium">Run / Step</th>
                  <th className="px-3 py-3 font-medium">Status</th>
                  <th className="px-3 py-3 font-medium text-right">Fetched</th>
                  <th className="px-3 py-3 font-medium text-right">Inserted</th>
                  <th className="px-3 py-3 font-medium text-right">Updated</th>
                  <th className="px-3 py-3 font-medium text-right">Skipped / Noise</th>
                  <th className="px-5 py-3 font-medium text-right">Started</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A]">
                {runs.map((r) => {
                  const m = extractRunMetrics(r);
                  const isIdempotentIngest =
                    m.step === "ingest" &&
                    typeof m.inserted === "number" &&
                    m.inserted === 0 &&
                    (m.fetched ?? 0) > 0;
                  const ok = r.status === "completed";
                  const running = r.status === "running";
                  return (
                    <tr
                      key={r.id}
                      className="hover:bg-zinc-900/40 transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold capitalize text-zinc-100">
                            {m.step}
                          </span>
                          <span className="rounded-md border border-[#27272A] bg-zinc-900 px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
                            {r.id.slice(0, 8)}
                          </span>
                          {isIdempotentIngest && (
                            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                              Idempotent ✓
                            </span>
                          )}
                        </div>
                        {m.note && (
                          <p className="mt-0.5 text-[11px] font-mono text-zinc-500">
                            {m.note}
                          </p>
                        )}
                        {r.error_message && (
                          <p className="mt-0.5 text-[11px] text-rose-400 truncate max-w-md">
                            {r.error_message}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium capitalize ${
                            ok
                              ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                              : running
                              ? "border-amber-500/30 bg-amber-500/10 text-amber-300"
                              : "border-rose-500/30 bg-rose-500/10 text-rose-300"
                          }`}
                        >
                          {ok ? (
                            <CheckCircle2 className="h-3 w-3" />
                          ) : running ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <AlertCircle className="h-3 w-3" />
                          )}
                          {r.status}
                        </span>
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-zinc-300">
                        {m.fetched !== undefined ? m.fetched.toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono font-semibold text-zinc-100">
                        {m.inserted !== undefined ? m.inserted.toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-zinc-300">
                        {m.updated !== undefined ? m.updated.toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-zinc-400">
                        {m.discarded !== undefined ? m.discarded.toLocaleString() : "—"}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                        {formatDateTime(r.started_at)}
                      </td>
                    </tr>
                  );
                })}
                {runs.length === 0 && (
                  <tr>
                    <td
                      colSpan={7}
                      className="px-5 py-10 text-center text-zinc-500"
                    >
                      No pipeline runs recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </AppShell>
  );
}

