"use client";

import * as React from "react";
import Link from "next/link";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from "recharts";
import {
  Target,
  MessageSquareText,
  Layers,
  Link2,
  ShieldCheck,
  ArrowUpRight,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
} from "lucide-react";
import { AppShell } from "@/components/dashboard/app-shell";
import { KpiCard } from "@/components/ui/kpi-card";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import {
  api,
  formatDateTime,
  OpportunityItem,
  OverviewResponse,
  peekApiCache,
  PipelineRunItem,
  shortModelName,
  SovSummaryResponse,
} from "@/lib/api";

export default function OverviewPage() {
  const cachedOv = peekApiCache<OverviewResponse>("/api/overview");
  const cachedSov = peekApiCache<SovSummaryResponse>("/api/sov/summary");
  const cachedOpps = peekApiCache<OpportunityItem[]>("/api/opportunities?limit=5");
  const cachedRuns = peekApiCache<PipelineRunItem[]>("/api/pipeline-runs?limit=5");
  const allCached = Boolean(cachedOv && cachedSov && cachedOpps && cachedRuns);

  const [overview, setOverview] = React.useState<OverviewResponse | null>(cachedOv);
  const [sov, setSov] = React.useState<SovSummaryResponse | null>(cachedSov);
  const [opps, setOpps] = React.useState<OpportunityItem[]>(cachedOpps ?? []);
  const [runs, setRuns] = React.useState<PipelineRunItem[]>(cachedRuns ?? []);
  const [loading, setLoading] = React.useState(!allCached);
  const [error, setError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    const hasAll = Boolean(
      peekApiCache("/api/overview") &&
        peekApiCache("/api/sov/summary") &&
        peekApiCache("/api/opportunities?limit=5") &&
        peekApiCache("/api/pipeline-runs?limit=5")
    );
    if (!hasAll) setLoading(true);
    setError(null);
    try {
      const [ov, sv, op, rn] = await Promise.all([
        api.overview(),
        api.sovSummary(),
        api.opportunities(5),
        api.pipelineRuns(5),
      ]);
      setOverview(ov);
      setSov(sv);
      setOpps(op);
      setRuns(rn);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load dashboard data");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  // Compute Pilgrim rank vs top competitor from live brand_sov
  const rankBadge = React.useMemo(() => {
    if (!overview?.brand_sov?.length) return undefined;
    const sorted = [...overview.brand_sov].sort((a, b) => b.sov_pct - a.sov_pct);
    const pilgrimIdx = sorted.findIndex((b) => b.is_target);
    const leader = sorted[0];
    if (pilgrimIdx === -1) return undefined;
    if (pilgrimIdx === 0) return { text: "#1 Leader", tone: "emerald" as const };
    const diff = (leader.sov_pct - sorted[pilgrimIdx].sov_pct).toFixed(1);
    return {
      text: `#${pilgrimIdx + 1} (-${diff}pp vs ${leader.brand})`,
      tone: "violet" as const,
    };
  }, [overview]);

  // Build Recharts dataset for grouped horizontal bar chart across both models
  const models = sov?.models || [];
  const geminiKey = models.find((m) => m.includes("gemini")) || models[0];
  const nemotronKey = models.find((m) => m.includes("nemotron")) || models[1];

  const chartData = React.useMemo(() => {
    if (!sov || !geminiKey) return [];
    const brandsList = sov.by_model[geminiKey]?.brands || [];
    return brandsList
      .map((b) => {
        const nemRow = nemotronKey
          ? sov.by_model[nemotronKey]?.brands.find((x) => x.brand === b.brand)
          : undefined;
        return {
          brand: b.brand,
          isTarget: b.is_target,
          gemini: b.sov_pct,
          nemotron: nemRow?.sov_pct ?? 0,
        };
      })
      .sort((a, b) => b.gemini + b.nemotron - (a.gemini + a.nemotron));
  }, [sov, geminiKey, nemotronKey]);

  const complianceRate = React.useMemo(() => {
    if (!overview || overview.counts.content_drafts === 0) return "0%";
    const pct =
      (overview.counts.compliance_passed_drafts /
        overview.counts.content_drafts) *
      100;
    return `${Math.round(pct)}%`;
  }, [overview]);

  return (
    <AppShell
      title="Executive Overview"
      subtitle="Live GEO/AEO visibility intelligence for Pilgrim across Indian hair-fall & growth queries"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && (
        <ErrorState
          title="Could not connect to GEO Radar API"
          message={error}
          onRetry={loadData}
        />
      )}

      {/* 5 KPI Cards */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {loading && !overview ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-[#27272A] bg-[#111114] p-4 space-y-3"
            >
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))
        ) : overview ? (
          <>
            <KpiCard
              title="Pilgrim Share of Voice"
              value={`${overview.pilgrim_sov_pct.toFixed(1)}%`}
              badge={rankBadge?.text}
              badgeTone={rankBadge?.tone || "violet"}
              subtitle={`Across ${overview.counts.model_answers} live AI answers`}
              icon={<Target className="h-4 w-4 text-violet-400" />}
              highlight
            />
            <KpiCard
              title="Total Reddit Signals"
              value={overview.counts.source_posts}
              subtitle={`${Object.keys(overview.subreddits).length} active subreddits`}
              badge="Deduplicated"
              badgeTone="zinc"
              icon={<MessageSquareText className="h-4 w-4" />}
            />
            <KpiCard
              title="Question Groups"
              value={overview.counts.question_clusters}
              subtitle={`${overview.counts.benchmark_questions} fixed SoV benchmarks`}
              icon={<Layers className="h-4 w-4" />}
            />
            <KpiCard
              title="Citations Extracted"
              value={overview.counts.citations}
              subtitle="Grounded & inline web URLs"
              icon={<Link2 className="h-4 w-4" />}
            />
            <KpiCard
              title="Compliance Pass Rate"
              value={complianceRate}
              badge={`${overview.counts.compliance_passed_drafts}/${overview.counts.content_drafts} Drafts`}
              badgeTone={
                overview.counts.content_drafts > 0 &&
                overview.counts.compliance_passed_drafts ===
                  overview.counts.content_drafts
                  ? "emerald"
                  : "amber"
              }
              subtitle="2-layer medical claims audit"
              icon={<ShieldCheck className="h-4 w-4 text-emerald-400" />}
            />
          </>
        ) : null}
      </div>

      {/* Main Chart: Grouped Horizontal Bar Chart */}
      <div className="rounded-xl border border-[#27272A] bg-[#111114] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 mb-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              Brand Share of Voice by Model
            </h2>
            <p className="text-xs text-zinc-400">
              % of AI answers mentioning each brand (Pilgrim highlighted)
            </p>
          </div>
          <div className="flex items-center gap-4 text-[11px] text-zinc-400">
            {geminiKey && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#7C3AED]" />
                {shortModelName(geminiKey)}
              </span>
            )}
            {nemotronKey && (
              <span className="inline-flex items-center gap-1.5">
                <span className="h-2.5 w-2.5 rounded-sm bg-[#10B981]" />
                {shortModelName(nemotronKey)}
              </span>
            )}
          </div>
        </div>

        {loading && chartData.length === 0 ? (
          <Skeleton className="h-[320px] w-full rounded-lg" />
        ) : chartData.length === 0 ? (
          <div className="flex h-[240px] items-center justify-center text-sm text-zinc-500">
            No SoV answers recorded yet. Run the SoV pipeline step.
          </div>
        ) : (
          <div className="h-[320px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={chartData}
                layout="vertical"
                margin={{ top: 4, right: 24, left: 20, bottom: 4 }}
                barGap={4}
              >
                <CartesianGrid
                  stroke="#27272A"
                  strokeDasharray="3 3"
                  horizontal={false}
                />
                <XAxis
                  type="number"
                  domain={[0, 100]}
                  tickFormatter={(v) => `${v}%`}
                  stroke="#71717A"
                  fontSize={11}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="brand"
                  width={128}
                  stroke="#A1A1AA"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{ fill: "rgba(255,255,255,0.03)" }}
                  contentStyle={{
                    backgroundColor: "#09090B",
                    borderColor: "#27272A",
                    borderRadius: "8px",
                    fontSize: "12px",
                    color: "#F4F4F5",
                  }}
                  formatter={(value: number, name: string) => [
                    `${value.toFixed(1)}%`,
                    name === "gemini"
                      ? shortModelName(geminiKey || "Gemini")
                      : shortModelName(nemotronKey || "Nemotron"),
                  ]}
                />
                {geminiKey && (
                  <Bar
                    dataKey="gemini"
                    name="gemini"
                    radius={[0, 4, 4, 0]}
                    barSize={14}
                  >
                    {chartData.map((entry) => (
                      <Cell
                        key={`g-${entry.brand}`}
                        fill={entry.isTarget ? "#8B5CF6" : "#5B21B6"}
                        fillOpacity={entry.isTarget ? 1 : 0.72}
                      />
                    ))}
                  </Bar>
                )}
                {nemotronKey && (
                  <Bar
                    dataKey="nemotron"
                    name="nemotron"
                    radius={[0, 4, 4, 0]}
                    barSize={14}
                  >
                    {chartData.map((entry) => (
                      <Cell
                        key={`n-${entry.brand}`}
                        fill={entry.isTarget ? "#10B981" : "#047857"}
                        fillOpacity={entry.isTarget ? 1 : 0.7}
                      />
                    ))}
                  </Bar>
                )}
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Bottom 2-Column Grid: Top 5 Opportunities + Recent Pipeline Runs */}
      <div className="grid gap-6 lg:grid-cols-3">
        {/* Top 5 Content Opportunities */}
        <div className="lg:col-span-2 rounded-xl border border-[#27272A] bg-[#111114] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#27272A] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Top 5 Content Opportunities
              </h2>
              <p className="text-xs text-zinc-400">
                Ranked by Reddit buyer demand × Pilgrim SoV gap
              </p>
            </div>
            <Link
              href="/content"
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              View Studio <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {loading && opps.length === 0 ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[#27272A] bg-zinc-900/50 text-[11px] uppercase tracking-wider text-zinc-500">
                  <tr>
                    <th className="px-5 py-3 font-medium">Question / Topic</th>
                    <th className="px-3 py-3 font-medium text-right">Mentions</th>
                    <th className="px-3 py-3 font-medium text-right">Pilgrim SoV</th>
                    <th className="px-3 py-3 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#27272A]">
                  {opps.map((o) => (
                    <tr
                      key={o.cluster_id}
                      className="hover:bg-zinc-900/40 transition-colors"
                    >
                      <td className="px-5 py-3">
                        <p className="font-medium text-zinc-200 line-clamp-1">
                          {o.canonical_question}
                        </p>
                        <p className="mt-0.5 text-[11px] text-zinc-500">
                          {o.recommended_product || o.cluster_label}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-zinc-300">
                        {o.reddit_mentions}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <span
                          className={
                            o.pilgrim_sov_rate === 0
                              ? "inline-flex rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 font-mono text-[11px] text-rose-300"
                              : "inline-flex rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 font-mono text-[11px] text-amber-300"
                          }
                        >
                          {Math.round(o.pilgrim_sov_rate * 100)}%
                        </span>
                      </td>
                      <td className="px-3 py-3 text-right font-mono font-semibold text-violet-300">
                        {o.opportunity_score.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                  {opps.length === 0 && (
                    <tr>
                      <td
                        colSpan={4}
                        className="px-5 py-8 text-center text-zinc-500"
                      >
                        No opportunities computed yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* Recent Pipeline Runs */}
        <div className="rounded-xl border border-[#27272A] bg-[#111114] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#27272A] px-5 py-4">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Recent Pipeline Runs
              </h2>
              <p className="text-xs text-zinc-400">Latest audit history</p>
            </div>
            <Link
              href="/pipeline"
              className="inline-flex items-center gap-1 text-xs font-medium text-violet-400 hover:text-violet-300"
            >
              Manage <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {loading && runs.length === 0 ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-[#27272A]">
              {runs.map((r) => {
                let step = "pipeline";
                try {
                  const meta = r.metadata ? JSON.parse(r.metadata) : {};
                  if (meta.step) step = String(meta.step);
                } catch {
                  // ignore
                }
                const ok = r.status === "completed";
                const running = r.status === "running";
                return (
                  <div
                    key={r.id}
                    className="flex items-center justify-between px-5 py-3 hover:bg-zinc-900/40 transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {ok ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                      ) : running ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-amber-400" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium capitalize text-zinc-200 truncate">
                          {step} run
                        </p>
                        <p className="flex items-center gap-1 text-[10px] font-mono text-zinc-500">
                          <Clock className="h-2.5 w-2.5" />
                          {formatDateTime(r.started_at)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={
                        ok
                          ? "rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300 capitalize"
                          : running
                          ? "rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-300 capitalize"
                          : "rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300 capitalize"
                      }
                    >
                      {r.status}
                    </span>
                  </div>
                );
              })}
              {runs.length === 0 && (
                <p className="px-5 py-8 text-center text-xs text-zinc-500">
                  No pipeline runs recorded yet.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
