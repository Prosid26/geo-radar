"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
  LabelList,
  ReferenceLine,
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
import { useTheme } from "@/components/ui/theme-provider";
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

const VisibilityOrrery3D = dynamic(
  () => import("@/components/ui/visibility-orrery-3d"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[320px] w-full items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
          Loading 3D Monoliths…
        </span>
      </div>
    ),
  }
);

export default function OverviewCommandCenterPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";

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

  const rankBadge = React.useMemo(() => {
    if (!overview?.brand_sov?.length) return undefined;
    const sorted = [...overview.brand_sov].sort((a, b) => b.sov_pct - a.sov_pct);
    const pilgrimIdx = sorted.findIndex((b) => b.is_target);
    const leader = sorted[0];
    if (pilgrimIdx === -1) return undefined;
    if (pilgrimIdx === 0) return { text: "#1 Leader", tone: "spruce" as const };
    const diff = (leader.sov_pct - sorted[pilgrimIdx].sov_pct).toFixed(1);
    return {
      text: `#${pilgrimIdx + 1} · -${diff}pp vs ${leader.brand}`,
      tone: "terracotta" as const,
    };
  }, [overview]);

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
    return `${Math.round(
      (overview.counts.compliance_passed_drafts /
        overview.counts.content_drafts) *
        100
    )}%`;
  }, [overview]);

  const leaderComparison = React.useMemo(() => {
    if (!overview?.brand_sov?.length) return null;
    const sorted = [...overview.brand_sov].sort((a, b) => b.sov_pct - a.sov_pct);
    const pilgrim = sorted.find((b) => b.is_target);
    const leader = sorted[0];
    if (!pilgrim || !leader) return null;
    const rank = sorted.findIndex((b) => b.is_target) + 1;
    const maxVal = Math.max(leader.sov_pct, pilgrim.sov_pct, 1);
    return {
      rank,
      pilgrimPct: pilgrim.sov_pct,
      leaderName: leader.brand,
      leaderPct: leader.sov_pct,
      isLeader: rank === 1,
      pilgrimBarWidth: Math.round((pilgrim.sov_pct / maxVal) * 100),
      leaderBarWidth: Math.round((leader.sov_pct / maxVal) * 100),
    };
  }, [overview]);

  const palette = {
    grid: isDark ? "#1E3439" : "#E6E0D6",
    axis: isDark ? "#9DB3B6" : "#475B5E",
    label: isDark ? "#F1F6F5" : "#0E2023",
    cursor: isDark ? "rgba(22,39,43,0.75)" : "rgba(234,229,220,0.65)",
    tooltipBg: isDark ? "#0B1618" : "#FFFFFF",
    tooltipBorder: isDark ? "#2C4A50" : "#E0DAD0",
    spruce: isDark ? "#26C6C1" : "#00767A",
    ochre: isDark ? "#E8AC54" : "#C5832B",
    compA: isDark ? "#3B5F66" : "#5C767A",
    compB: isDark ? "#8C7758" : "#C4B39A",
    barLabel: isDark ? "#F1F6F5" : "#0E2023",
  };

  return (
    <AppShell
      title="Overview"
      subtitle="Live visibility intelligence for Pilgrim across Indian hair-fall & hair-growth queries"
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

      {/* Editorial Hierarchy KPI Grid (Pilgrim Hero 2-col + 4 balanced tiles) */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-6">
        {loading && !overview ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className={`apothecary-card rounded-lg p-4 space-y-3 ${
                i === 0 ? "lg:col-span-2" : ""
              }`}
            >
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-8 w-20" />
              <Skeleton className="h-3 w-32" />
            </div>
          ))
        ) : overview ? (
          <>
            <KpiCard
              title="Pilgrim SoV"
              value={`${overview.pilgrim_sov_pct.toFixed(1)}%`}
              badge={rankBadge?.text}
              badgeTone={rankBadge?.tone || "spruce"}
              subtitle={`Across ${overview.counts.model_answers} live AI answers`}
              icon={<Target className="h-4 w-4" />}
              hero
            >
              {leaderComparison && (
                <div className="mt-3 space-y-1.5">
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    {!leaderComparison.isLeader && (
                      <div
                        className="absolute inset-y-0 left-0 rounded-full bg-[var(--text-muted)] opacity-35"
                        style={{ width: `${leaderComparison.leaderBarWidth}%` }}
                      />
                    )}
                    <div
                      className="relative h-full rounded-full bg-[var(--accent-spruce)] transition-all duration-300"
                      style={{ width: `${leaderComparison.pilgrimBarWidth}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                    <span>
                      Pilgrim {leaderComparison.pilgrimPct.toFixed(1)}%
                    </span>
                    <span>
                      {leaderComparison.isLeader
                        ? "#1 Benchmark Leader"
                        : `#1 ${leaderComparison.leaderName} ${leaderComparison.leaderPct.toFixed(1)}%`}
                    </span>
                  </div>
                </div>
              )}
            </KpiCard>
            <KpiCard
              title="Total Signals"
              value={overview.counts.source_posts}
              badge={`${Object.keys(overview.subreddits).length} subreddits`}
              badgeTone="neutral"
              subtitle="Deduplicated Reddit threads"
              icon={<MessageSquareText className="h-4 w-4" />}
            />
            <KpiCard
              title="Question Groups"
              value={overview.counts.question_clusters}
              badge={`${overview.counts.benchmark_questions} benchmarks`}
              badgeTone="neutral"
              subtitle="Clustered buyer intent"
              icon={<Layers className="h-4 w-4" />}
            />
            <KpiCard
              title="Citations Extracted"
              value={overview.counts.citations}
              badge={`${overview.counts.citations} URLs`}
              badgeTone="ochre"
              subtitle="Grounded & inline sources"
              icon={<Link2 className="h-4 w-4" />}
            />
            <KpiCard
              title="Compliance Rate"
              value={complianceRate}
              badge={`${overview.counts.compliance_passed_drafts}/${overview.counts.content_drafts} Passed`}
              badgeTone={
                overview.counts.content_drafts > 0 &&
                overview.counts.compliance_passed_drafts ===
                  overview.counts.content_drafts
                  ? "spruce"
                  : "ochre"
              }
              subtitle="2-layer claims linter"
              icon={<ShieldCheck className="h-4 w-4 text-[var(--accent-spruce)]" />}
            />
          </>
        ) : null}
      </div>

      {/* Main Split Row */}
      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-7 apothecary-card rounded-lg p-5 lg:p-6">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                Brand Share of Voice
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Share of answers mentioning each brand across both live models
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1.5 font-mono text-[10.5px] text-[var(--text-secondary)]">
              {geminiKey && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="flex items-center gap-0.5">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: palette.spruce }}
                    />
                    <span
                      className="h-2.5 w-1.5 rounded-sm opacity-75"
                      style={{ backgroundColor: palette.compA }}
                    />
                  </span>
                  {shortModelName(geminiKey)}
                </span>
              )}
              {nemotronKey && (
                <span className="inline-flex items-center gap-1.5">
                  <span className="flex items-center gap-0.5">
                    <span
                      className="h-2.5 w-2.5 rounded-sm"
                      style={{ backgroundColor: palette.ochre }}
                    />
                    <span
                      className="h-2.5 w-1.5 rounded-sm opacity-80"
                      style={{ backgroundColor: palette.compB }}
                    />
                  </span>
                  {shortModelName(nemotronKey)}
                </span>
              )}
              <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-1.5 py-0.5 text-[9.5px] font-medium text-[var(--accent-spruce)]">
                Pilgrim highlighted
              </span>
            </div>
          </div>

          {loading && chartData.length === 0 ? (
            <Skeleton className="h-[320px] w-full rounded-md" />
          ) : chartData.length === 0 ? (
            <div className="flex h-[280px] items-center justify-center text-sm text-[var(--text-muted)]">
              No SoV answers recorded yet.
            </div>
          ) : (
            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  layout="vertical"
                  margin={{ top: 20, right: 48, left: 10, bottom: 4 }}
                  barGap={3}
                >
                  <CartesianGrid
                    stroke={palette.grid}
                    strokeDasharray="3 3"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    domain={[0, 100]}
                    tickFormatter={(v) => `${v}%`}
                    stroke={palette.axis}
                    fontSize={10.5}
                    tickLine={false}
                    axisLine={{ stroke: palette.tooltipBorder }}
                    fontFamily="var(--font-mono)"
                  />
                  <YAxis
                    type="category"
                    dataKey="brand"
                    width={124}
                    stroke={palette.label}
                    fontSize={11.5}
                    tickLine={false}
                    axisLine={false}
                  />
                  {overview && overview.pilgrim_sov_pct > 0 && (
                    <ReferenceLine
                      x={overview.pilgrim_sov_pct}
                      stroke={palette.spruce}
                      strokeDasharray="4 3"
                      strokeOpacity={0.65}
                      label={{
                        value: `Pilgrim ${overview.pilgrim_sov_pct.toFixed(1)}%`,
                        position: "top",
                        fill: palette.spruce,
                        fontSize: 10,
                        fontFamily: "var(--font-mono)",
                      }}
                    />
                  )}
                  <Tooltip
                    cursor={{ fill: palette.cursor }}
                    contentStyle={{
                      backgroundColor: palette.tooltipBg,
                      borderColor: palette.tooltipBorder,
                      borderRadius: "6px",
                      fontSize: "12px",
                      color: palette.label,
                      fontFamily: "var(--font-mono)",
                      boxShadow: isDark
                        ? "0 8px 24px rgba(0,0,0,0.42)"
                        : "0 6px 20px rgba(16,22,20,0.08)",
                    }}
                    itemStyle={{
                      color: isDark ? "#F1F6F5" : "#0E2023",
                      fontFamily: "var(--font-mono)",
                      fontSize: 12,
                    }}
                    labelStyle={{
                      color: isDark ? "#9DB3B6" : "#475B5E",
                      fontWeight: 600,
                      marginBottom: 4,
                    }}
                    formatter={(value: number, name: string) => [
                      `${value.toFixed(1)}%`,
                      name === "gemini"
                        ? shortModelName(geminiKey || "Gemini")
                        : shortModelName(nemotronKey || "Nemotron"),
                    ]}
                  />
                  {geminiKey && (
                    <Bar dataKey="gemini" name="gemini" radius={[0, 3, 3, 0]} barSize={13}>
                      {chartData.map((entry) => (
                        <Cell
                          key={`g-${entry.brand}`}
                          fill={entry.isTarget ? palette.spruce : palette.compA}
                        />
                      ))}
                      <LabelList
                        dataKey="gemini"
                        position="right"
                        formatter={(v: number) => `${v.toFixed(1)}%`}
                        style={{
                          fill: palette.barLabel,
                          fontFamily: "var(--font-mono)",
                          fontSize: 10,
                        }}
                      />
                    </Bar>
                  )}
                  {nemotronKey && (
                    <Bar dataKey="nemotron" name="nemotron" radius={[0, 3, 3, 0]} barSize={13}>
                      {chartData.map((entry) => (
                        <Cell
                          key={`n-${entry.brand}`}
                          fill={entry.isTarget ? palette.ochre : palette.compB}
                        />
                      ))}
                      <LabelList
                        dataKey="nemotron"
                        position="right"
                        formatter={(v: number) => `${v.toFixed(1)}%`}
                        style={{
                          fill: palette.barLabel,
                          fontFamily: "var(--font-mono)",
                          fontSize: 10,
                        }}
                      />
                    </Bar>
                  )}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 flex flex-col">
          <VisibilityOrrery3D
            brands={overview?.brand_sov ?? []}
            signalCount={overview?.counts.source_posts ?? 260}
            compact
            className="flex-1 flex flex-col justify-center"
          />
        </div>
      </div>

      {/* Bottom Row */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 apothecary-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
            <div>
              <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                Top Content Opportunities
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Ranked by Reddit buyer demand × Pilgrim visibility gap
              </p>
            </div>
            <Link
              href="/content"
              className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--accent-spruce)] hover:underline underline-offset-4"
            >
              Open Studio <ArrowUpRight className="h-3.5 w-3.5" />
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
                <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  <tr>
                    <th className="px-5 py-3 font-medium">Question / Topic</th>
                    <th className="px-3 py-3 font-medium text-right">Mentions</th>
                    <th className="px-3 py-3 font-medium text-right">Pilgrim SoV</th>
                    <th className="px-5 py-3 font-medium text-right">Score</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {opps.map((o) => (
                    <tr
                      key={o.cluster_id}
                      className="hover:bg-[var(--bg-subtle)] transition-colors"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-medium text-[var(--text-primary)] line-clamp-1">
                          {o.canonical_question}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {o.recommended_product || o.cluster_label}
                        </p>
                      </td>
                      <td className="px-3 py-3.5 text-right font-mono text-[var(--text-secondary)] tabular-nums">
                        {o.reddit_mentions}
                      </td>
                      <td className="px-3 py-3.5 text-right">
                        <span
                          className={
                            o.pilgrim_sov_rate === 0
                              ? "inline-flex rounded border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--accent-terracotta)] tabular-nums"
                              : "inline-flex rounded border border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-tint)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--accent-ochre)] tabular-nums"
                          }
                        >
                          {Math.round(o.pilgrim_sov_rate * 100)}%
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right font-mono font-semibold text-[var(--accent-spruce)] tabular-nums">
                        {o.opportunity_score.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                  {opps.length === 0 && (
                    <tr>
                      <td colSpan={4} className="px-5 py-8 text-center text-[var(--text-muted)]">
                        No opportunities computed yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="apothecary-card rounded-lg overflow-hidden">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] px-5 py-4">
            <div>
              <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
                Recent Runs
              </h2>
              <p className="text-xs text-[var(--text-muted)]">Latest pipeline activity</p>
            </div>
            <Link
              href="/pipeline"
              className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--accent-spruce)] hover:underline underline-offset-4"
            >
              Audit Log <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>

          {loading && runs.length === 0 ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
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
                    className="flex items-center justify-between px-5 py-3.5 hover:bg-[var(--bg-subtle)] transition-colors"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      {ok ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--accent-spruce)]" />
                      ) : running ? (
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-[var(--accent-ochre)]" />
                      ) : (
                        <AlertCircle className="h-4 w-4 shrink-0 text-[var(--accent-terracotta)]" />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-medium capitalize text-[var(--text-primary)] truncate">
                          {step} run
                        </p>
                        <p className="flex items-center gap-1 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          <Clock className="h-2.5 w-2.5" />
                          {formatDateTime(r.started_at)}
                        </p>
                      </div>
                    </div>
                    <span
                      className={
                        ok
                          ? "rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-spruce)] capitalize"
                          : running
                          ? "rounded border border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-tint)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-ochre)] capitalize"
                          : "rounded border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-2 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-terracotta)] capitalize"
                      }
                    >
                      {r.status}
                    </span>
                  </div>
                );
              })}
              {runs.length === 0 && (
                <p className="px-5 py-8 text-center text-xs text-[var(--text-muted)]">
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
