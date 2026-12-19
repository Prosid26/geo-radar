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
      note: `${sov.total_questions} q · ${(sov.models_completed as string[] | undefined)?.length ?? 0} models`,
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
        text: `Triggered '${step}' successfully (Run ${res.run_id.slice(0, 8)} · ${res.status}).`,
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
      subtitle="Execution ledger, idempotency verification, manual triggers, and weekly automation"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 apothecary-card rounded-lg p-5 lg:p-6 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-spruce)]">
                Manual Execution
              </p>
              <h2 className="mt-0.5 font-display text-xl font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                Trigger Live Pipeline
              </h2>
            </div>
            <div className="relative">
              <KeyRound className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="password"
                value={secret}
                onChange={(e) => setSecret(e.target.value)}
                placeholder="X-Pipeline-Secret (optional)"
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-1.5 pl-8 pr-3 font-mono text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-spruce)] focus:bg-[var(--bg-surface)] focus:outline-none w-56"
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
                      ? "inline-flex items-center gap-2 rounded-md bg-[var(--btn-primary-bg)] px-4 py-2 text-xs font-medium text-[var(--btn-primary-text)] hover:opacity-90 disabled:opacity-50 transition-opacity"
                      : "inline-flex items-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 py-2 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50 transition-colors"
                  }
                >
                  {busy ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Play className="h-3.5 w-3.5" />
                  )}
                  {busy ? `Running ${btn.label}…` : btn.label}
                </button>
              );
            })}
          </div>

          {triggerBanner && (
            <div
              className={`rounded-md border px-3 py-2 font-mono text-[11px] ${
                triggerBanner.tone === "success"
                  ? "border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)]"
                  : "border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] text-[var(--accent-terracotta)]"
              }`}
            >
              {triggerBanner.text}
            </div>
          )}
        </div>

        <div className="apothecary-card rounded-lg p-5 lg:p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-[var(--accent-spruce)]" />
              <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                Weekly Schedule
              </h2>
            </div>
            <p className="mt-1 font-mono text-[10px] text-[var(--text-muted)]">
              .github/workflows/weekly-pipeline.yml
            </p>
            <div className="mt-4 space-y-2 text-[11px] font-mono">
              <div className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2">
                <span className="text-[var(--text-muted)]">CRON (UTC)</span>
                <span className="text-[var(--text-primary)]">0 6 * * 1</span>
              </div>
              <div className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2">
                <span className="text-[var(--text-muted)]">IST WINDOW</span>
                <span className="text-[var(--text-primary)]">Mon 11:30 AM</span>
              </div>
              <div className="flex items-center justify-between rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-3 py-2">
                <span className="text-[var(--text-muted)]">DISPATCH</span>
                <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-1.5 py-0.5 text-[9.5px] text-[var(--accent-spruce)]">
                  ENABLED
                </span>
              </div>
            </div>
          </div>
          <p className="mt-3 text-[10.5px] text-[var(--text-muted)]">
            Archives <code className="font-mono text-[var(--text-secondary)]">output/</code> CSVs &amp; Markdown drafts on every run.
          </p>
        </div>
      </div>

      <div className="apothecary-card rounded-lg overflow-hidden">
        <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
          <div>
            <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Pipeline Run Audit Log ({runs.length})
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Live PostgreSQL trace — <strong className="text-[var(--accent-spruce)]">inserted: 0</strong> verifies strict idempotency
            </p>
          </div>
          <button
            onClick={() => {
              clearApiCache();
              loadData();
            }}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--text-primary)] hover:border-[var(--text-primary)] transition-colors"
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
              <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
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
              <tbody className="divide-y divide-[var(--border-hairline)]">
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
                      className={
                        isIdempotentIngest
                          ? "bg-[var(--accent-spruce-tint)] hover:opacity-95 transition-opacity"
                          : "hover:bg-[var(--bg-subtle)] transition-colors"
                      }
                    >
                      <td className="px-5 py-3.5">
                        <div className="flex items-center gap-2">
                          <span className="font-semibold capitalize text-[var(--text-primary)]">
                            {m.step}
                          </span>
                          <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                            {r.id.slice(0, 8)}
                          </span>
                          {isIdempotentIngest && (
                            <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-spruce)]">
                              Idempotent ✓
                            </span>
                          )}
                        </div>
                        {m.note && (
                          <p className="mt-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
                            {m.note}
                          </p>
                        )}
                        {r.error_message && (
                          <p className="mt-0.5 text-[11px] text-[var(--accent-terracotta)] truncate max-w-md">
                            {r.error_message}
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-3.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded border px-2 py-0.5 font-mono text-[10px] font-medium capitalize ${
                            ok
                              ? "border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)]"
                              : running
                              ? "border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-tint)] text-[var(--accent-ochre)]"
                              : "border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] text-[var(--accent-terracotta)]"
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
                      <td className="px-3 py-3.5 text-right font-mono text-[var(--text-secondary)] tabular-nums">
                        {m.fetched !== undefined ? m.fetched.toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                        {m.inserted !== undefined ? m.inserted.toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-[var(--text-secondary)] tabular-nums">
                        {m.updated !== undefined ? m.updated.toLocaleString() : "—"}
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-[var(--text-muted)] tabular-nums">
                        {m.discarded !== undefined ? m.discarded.toLocaleString() : "—"}
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono text-[10.5px] text-[var(--text-secondary)] whitespace-nowrap tabular-nums">
                        {formatDateTime(r.started_at)}
                      </td>
                    </tr>
                  );
                })}
                {runs.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-[var(--text-muted)]">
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
