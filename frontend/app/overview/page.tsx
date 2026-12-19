"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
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
import { ChartTooltip } from "@/components/ui/chart-tooltip";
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
  readSwrCache,
  shortModelName,
  SovSummaryResponse,
} from "@/lib/api";

const VisibilityOrrery3D = dynamic(
  () => import("@/components/ui/visibility-orrery-3d"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[320px] w-full items-center justify-center bg-[var(--bg-subtle-soft)]">
        <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
          Loading 3D Monoliths…
        </span>
      </div>
    ),
  }
);

export default function OverviewCommandCenterPage() {
  const router = useRouter();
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
  const [hoveredBrand, setHoveredBrand] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    // Hydrate from sessionStorage immediately on hard reloads (0ms SWR paint)
    const swrOv = readSwrCache<OverviewResponse>("/api/overview");
    const swrSov = readSwrCache<SovSummaryResponse>("/api/sov/summary");
    const swrOpps = readSwrCache<OpportunityItem[]>("/api/opportunities?limit=5");
    const swrRuns = readSwrCache<PipelineRunItem[]>("/api/pipeline-runs?limit=5");

    if (swrOv) setOverview(swrOv);
    if (swrSov) setSov(swrSov);
    if (swrOpps) setOpps(swrOpps);
    if (swrRuns) setRuns(swrRuns);

    const hasAll = Boolean(swrOv && swrSov && swrOpps && swrRuns);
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
      if (!hasAll) {
        setError(e instanceof Error ? e.message : "Failed to load dashboard data");
      }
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
    const base = brandsList.map((b) => {
      const nemRow = nemotronKey
        ? sov.by_model[nemotronKey]?.brands.find((x) => x.brand === b.brand)
        : undefined;
      const overall = overview?.brand_sov?.find((x) => x.brand === b.brand);
      const avgSov = overall?.sov_pct ?? (b.sov_pct + (nemRow?.sov_pct ?? 0)) / (nemotronKey ? 2 : 1);
      return {
        brand: b.brand,
        isTarget: b.is_target,
        gemini: b.sov_pct,
        nemotron: nemRow?.sov_pct ?? 0,
        mentions: overall?.answers_mentioning ?? b.answers_mentioning,
        totalAnswers: overall?.total_answers ?? b.total_questions,
        avgSov,
      };
    });
    base.sort((a, b) => b.avgSov - a.avgSov);
    const pilgrimAvg = overview?.pilgrim_sov_pct ?? 0;
    return base.map((row, idx) => ({
      ...row,
      rank: idx + 1,
      deltaVsPilgrim: Number((row.avgSov - pilgrimAvg).toFixed(1)),
    }));
  }, [sov, geminiKey, nemotronKey, overview]);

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
    const runnerUp = sorted[1] ?? sorted[0];
    if (!pilgrim || !leader) return null;
    const rank = sorted.findIndex((b) => b.is_target) + 1;
    const maxVal = Math.max(leader.sov_pct, pilgrim.sov_pct, 1);
    const gap = Math.abs(leader.sov_pct - pilgrim.sov_pct);
    return {
      rank,
      pilgrimPct: pilgrim.sov_pct,
      leaderName: leader.brand,
      leaderPct: leader.sov_pct,
      runnerUpName: runnerUp.brand,
      runnerUpPct: runnerUp.sov_pct,
      isLeader: rank === 1,
      gapPct: gap,
      perTen: (pilgrim.sov_pct / 10).toFixed(1),
      pilgrimBarWidth: Math.round((pilgrim.sov_pct / maxVal) * 100),
      leaderBarWidth: Math.round((leader.sov_pct / maxVal) * 100),
    };
  }, [overview]);

  const palette = {
    grid: isDark ? "#1E3439" : "#E6E0D6",
    axis: isDark ? "#9DB3B6" : "#475B5E",
    label: isDark ? "#F1F6F5" : "#0E2023",
    cursor: isDark ? "rgba(22,39,43,0.55)" : "rgba(234,229,220,0.55)",
    border: isDark ? "#2C4A50" : "#E0DAD0",
    spruce: isDark ? "#26C6C1" : "#00767A",
    ochre: isDark ? "#E8AC54" : "#C5832B",
    compA: isDark ? "#3B5F66" : "#5C767A",
    compB: isDark ? "#8C7758" : "#C4B39A",
    barLabel: isDark ? "#F1F6F5" : "#0E2023",
  };

  return (
    <AppShell
      title="Overview"
      subtitle={
        leaderComparison
          ? leaderComparison.isLeader
            ? `Pilgrim appears in ~${leaderComparison.perTen} of 10 AI answers — #1 leader`
            : `Pilgrim appears in ~${leaderComparison.perTen} of 10 AI answers — #${leaderComparison.rank}, ${leaderComparison.gapPct.toFixed(1)}% behind ${leaderComparison.leaderName}`
          : "Live snapshot of how often AI recommends Pilgrim"
      }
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

      {/* Top Editorial Visual Verdict: 10-Tile Waffle Pictogram + Interactive Path to #1 */}
      {overview && leaderComparison && (() => {
        const pilgrimBrandRow = overview.brand_sov.find((b) => b.is_target);
        const leaderBrandRow = [...overview.brand_sov].sort((a, b) => b.sov_pct - a.sov_pct)[0];
        const answersToWin =
          pilgrimBrandRow && leaderBrandRow && !leaderComparison.isLeader
            ? Math.max(1, leaderBrandRow.answers_mentioning - pilgrimBrandRow.answers_mentioning + 1)
            : 0;
        const pctOutOf10 = leaderComparison.pilgrimPct / 10;
        const fullTiles = Math.floor(pctOutOf10);
        const partialFrac = Math.max(0, Math.min(1, pctOutOf10 - fullTiles));

        return (
          <section className="grid border-b border-[var(--border-hairline)] pb-8 gap-8 lg:grid-cols-12 lg:gap-0 lg:divide-x divide-[var(--border-hairline)] items-center">
            {/* Left: "If 10 Customers Ask AI Today..." 2×5 Waffle Pictogram */}
            <div className="lg:col-span-6 lg:pr-8 space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-mono text-[10px] font-medium uppercase tracking-[0.11em] text-[var(--accent-spruce)]">
                  If 10 Customers Ask AI Today…
                </p>
                <span className="font-mono text-[10.5px] text-[var(--text-muted)] tabular-nums">
                  {overview.counts.model_answers} live answers sampled
                </span>
              </div>

              <div className="grid grid-cols-5 gap-2.5 max-w-[440px]">
                {Array.from({ length: 10 }).map((_, idx) => {
                  const isFull = idx < fullTiles;
                  const isPartial = idx === fullTiles && partialFrac >= 0.08;
                  const fillPct = isFull ? 100 : isPartial ? Math.round(partialFrac * 100) : 0;
                  const clipId = `waffle-tile-${idx}`;
                  return (
                    <Link
                      key={idx}
                      href="/sov"
                      title={
                        isFull
                          ? `Answer ${idx + 1}: Pilgrim recommended`
                          : isPartial
                          ? `Answer ${idx + 1}: ~${fillPct}% chance Pilgrim appears`
                          : `Answer ${idx + 1}: Competitors recommended`
                      }
                      className="group relative aspect-[4/3] transition-transform duration-200 hover:-translate-y-1"
                    >
                      <svg viewBox="0 0 64 48" className="h-full w-full" aria-hidden="true">
                        <defs>
                          <clipPath id={clipId}>
                            <rect x="0" y="0" width={`${(64 * fillPct) / 100}`} height="48" />
                          </clipPath>
                        </defs>
                        {/* Base competitor card */}
                        <rect
                          x="1"
                          y="1"
                          width="62"
                          height="46"
                          rx="7"
                          fill={isDark ? "#16272B" : "#EAE5DC"}
                          stroke={isDark ? "#2C4A50" : "#D6CEC0"}
                          strokeWidth="1.5"
                        />
                        {/* Placeholder AI lines */}
                        <rect x="10" y="14" width="28" height="4" rx="2" fill={isDark ? "#2C4A50" : "#C9C1B4"} />
                        <rect x="10" y="23" width="44" height="3.5" rx="1.75" fill={isDark ? "#1E3439" : "#D9D2C6"} />
                        <rect x="10" y="31" width="32" height="3.5" rx="1.75" fill={isDark ? "#1E3439" : "#D9D2C6"} />

                        {/* Pilgrim Teal Filled Overlay (full or proportional partial) */}
                        {fillPct > 0 && (
                          <g clipPath={`url(#${clipId})`}>
                            <rect
                              x="1"
                              y="1"
                              width="62"
                              height="46"
                              rx="7"
                              fill={palette.spruce}
                            />
                            <rect x="10" y="14" width="26" height="4" rx="2" fill="#FFFFFF" opacity="0.92" />
                            <rect x="10" y="23" width="44" height="3.5" rx="1.75" fill="#FFFFFF" opacity="0.65" />
                            <rect x="10" y="31" width="30" height="3.5" rx="1.75" fill="#FFFFFF" opacity="0.5" />
                            <circle cx="50" cy="15" r="4" fill={isDark ? "#081113" : "#FFFFFF"} opacity="0.9" />
                          </g>
                        )}
                      </svg>
                    </Link>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-display text-[23px] leading-snug tracking-[-0.02em] text-[var(--text-primary)]">
                  Pilgrim shows up in{" "}
                  <span className="font-mono font-semibold text-[var(--accent-spruce)]">
                    ~{leaderComparison.perTen}
                  </span>{" "}
                  of 10 AI answers
                </p>
                <div className="flex items-center gap-3 font-mono text-[10px] text-[var(--text-muted)]">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-[var(--accent-spruce)]" />
                    Pilgrim
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-sm bg-[var(--bg-subtle)] border border-[var(--border-hairline)]" />
                    Other brands
                  </span>
                </div>
              </div>
            </div>

            {/* Right: Interactive "Path to #1" Gap Visualizer */}
            <div className="lg:col-span-6 lg:pl-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="font-mono text-[10px] font-medium uppercase tracking-[0.11em] text-[var(--text-muted)]">
                    Path to #1 Spot
                  </p>
                  <p className="mt-1 font-display text-[22px] leading-snug tracking-[-0.02em] text-[var(--text-primary)]">
                    {leaderComparison.isLeader ? (
                      <>Pilgrim holds the #1 recommendation spot.</>
                    ) : (
                      <>
                        Win{" "}
                        <span className="font-mono font-semibold text-[var(--accent-terracotta)]">
                          +{answersToWin}
                        </span>{" "}
                        more AI answers to take #1
                      </>
                    )}
                  </p>
                </div>
                <Link
                  href="/content"
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-3.5 py-2 text-xs font-medium text-[var(--btn-primary-text)] hover:opacity-90 transition-opacity shrink-0"
                >
                  Fix Top Gaps <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="space-y-4">
                <Link
                  href={`/sov?brand=${encodeURIComponent(leaderComparison.leaderName)}`}
                  className="block group"
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="inline-flex items-center gap-2 font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-spruce)] transition-colors">
                      <span className="rounded bg-[var(--accent-ochre-tint)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--accent-ochre)]">
                        #1
                      </span>
                      {leaderComparison.leaderName}
                    </span>
                    <span className="font-mono text-[12px] font-semibold text-[var(--text-primary)] tabular-nums">
                      {leaderComparison.leaderPct.toFixed(1)}%
                      <span className="ml-1.5 font-normal text-[10.5px] text-[var(--text-muted)]">
                        ({leaderBrandRow?.answers_mentioning ?? 0}/{leaderBrandRow?.total_answers ?? 0})
                      </span>
                    </span>
                  </div>
                  <div className="h-4 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${leaderComparison.leaderBarWidth}%`,
                        backgroundColor: leaderComparison.isLeader
                          ? palette.spruce
                          : palette.ochre,
                      }}
                    />
                  </div>
                </Link>

                <Link
                  href={`/sov?brand=${encodeURIComponent(
                    leaderComparison.isLeader ? leaderComparison.runnerUpName : "Pilgrim"
                  )}`}
                  className="block group"
                >
                  <div className="flex items-center justify-between text-xs mb-1.5">
                    <span className="inline-flex items-center gap-2 font-semibold text-[var(--accent-spruce)]">
                      <span className="rounded bg-[var(--accent-spruce-tint)] px-1.5 py-0.5 font-mono text-[9.5px] font-semibold text-[var(--accent-spruce)]">
                        #{leaderComparison.isLeader ? 2 : leaderComparison.rank}
                      </span>
                      {leaderComparison.isLeader ? leaderComparison.runnerUpName : "Pilgrim"}
                    </span>
                    <span className="font-mono text-[12px] font-semibold text-[var(--accent-spruce)] tabular-nums">
                      {(leaderComparison.isLeader
                        ? leaderComparison.runnerUpPct
                        : leaderComparison.pilgrimPct
                      ).toFixed(1)}%
                      {!leaderComparison.isLeader && pilgrimBrandRow && (
                        <span className="ml-1.5 font-normal text-[10.5px] text-[var(--text-muted)]">
                          ({pilgrimBrandRow.answers_mentioning}/{pilgrimBrandRow.total_answers})
                        </span>
                      )}
                    </span>
                  </div>
                  <div className="relative h-4 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    {!leaderComparison.isLeader && (
                      <div
                        className="absolute inset-y-0 left-0 rounded-full border-r-2 border-dashed border-[var(--accent-terracotta)]"
                        style={{ width: `${leaderComparison.leaderBarWidth}%` }}
                      />
                    )}
                    <div
                      className="relative h-full rounded-full transition-all duration-500"
                      style={{
                        width: `${
                          leaderComparison.isLeader
                            ? Math.round(
                                (leaderComparison.runnerUpPct /
                                  Math.max(leaderComparison.leaderPct, 1)) *
                                  100
                              )
                            : leaderComparison.pilgrimBarWidth
                        }%`,
                        backgroundColor: leaderComparison.isLeader
                          ? palette.compA
                          : palette.spruce,
                      }}
                    />
                  </div>
                </Link>
              </div>
            </div>
          </section>
        );
      })()}

      {/* Open Full-Width Hairline KPI Band (zero floating card boxes) */}
      <section className="grid grid-cols-2 border-y border-[var(--border-hairline)] sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 lg:divide-x divide-[var(--border-hairline)]">
        {loading && !overview ? (
          Array.from({ length: 5 }).map((_, i) => (
            <div
              key={i}
              className={`px-4 py-5 space-y-3 ${i === 0 ? "lg:col-span-2 lg:px-6 bg-[var(--bg-subtle-soft)]" : ""}`}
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
              href="/sov"
              hero
            >
              {leaderComparison && (
                <div className="mt-3 space-y-1.5">
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-[var(--border-hairline)]">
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
                    <span>Pilgrim {leaderComparison.pilgrimPct.toFixed(1)}%</span>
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
              href="/questions"
            />
            <KpiCard
              title="Question Groups"
              value={overview.counts.question_clusters}
              badge={`${overview.counts.benchmark_questions} benchmarks`}
              badgeTone="neutral"
              subtitle="Clustered buyer intent"
              icon={<Layers className="h-4 w-4" />}
              href="/questions"
            />
            <KpiCard
              title="Citations Extracted"
              value={overview.counts.citations}
              badge={`${overview.counts.citations} URLs`}
              badgeTone="ochre"
              subtitle="Grounded & inline sources"
              icon={<Link2 className="h-4 w-4" />}
              href="/citations"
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
              href="/content"
            />
          </>
        ) : null}
      </section>

      {/* Open Editorial Split Row: Brand Share of Voice + Flush 3D Monoliths */}
      <section className="grid border-b border-[var(--border-hairline)] pb-8 gap-8 lg:grid-cols-12 lg:gap-0 lg:divide-x divide-[var(--border-hairline)]">
        <div className="lg:col-span-7 lg:pr-8">
          <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                Brand Share of Voice
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Click any brand bar to audit its scoreboard, rank &amp; sentiment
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
            <Skeleton className="h-[320px] w-full" />
          ) : chartData.length === 0 ? (
            <div className="flex h-[280px] items-center justify-center text-sm text-[var(--text-muted)]">
              No SoV answers recorded yet.
            </div>
          ) : (
            <>
              {/* Mobile (< md): Crisp Native Stacked Brand SoV Bar List */}
              <div className="md:hidden divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                {chartData.map((entry) => (
                  <Link
                    key={`mob-${entry.brand}`}
                    href={`/sov?brand=${encodeURIComponent(entry.brand)}`}
                    className={`block py-3.5 px-2 transition-colors ${
                      entry.isTarget ? "bg-[var(--accent-spruce-tint)]" : ""
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs mb-2">
                      <span
                        className={`font-semibold truncate ${
                          entry.isTarget
                            ? "text-[var(--accent-spruce)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        #{entry.rank} {entry.brand}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-secondary)] tabular-nums shrink-0">
                        {entry.avgSov.toFixed(1)}% avg
                      </span>
                    </div>
                    <div className="space-y-1.5">
                      {geminiKey && (
                        <div className="flex items-center gap-2">
                          <span className="w-8 font-mono text-[9.5px] text-[var(--text-muted)]">G</span>
                          <div className="h-2 flex-1 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, entry.gemini)}%`,
                                backgroundColor: entry.isTarget ? palette.spruce : palette.compA,
                              }}
                            />
                          </div>
                          <span className="w-10 text-right font-mono text-[10px] tabular-nums text-[var(--text-secondary)]">
                            {entry.gemini.toFixed(0)}%
                          </span>
                        </div>
                      )}
                      {nemotronKey && (
                        <div className="flex items-center gap-2">
                          <span className="w-8 font-mono text-[9.5px] text-[var(--text-muted)]">N</span>
                          <div className="h-2 flex-1 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.min(100, entry.nemotron)}%`,
                                backgroundColor: entry.isTarget ? palette.ochre : palette.compB,
                              }}
                            />
                          </div>
                          <span className="w-10 text-right font-mono text-[10px] tabular-nums text-[var(--text-secondary)]">
                            {entry.nemotron.toFixed(0)}%
                          </span>
                        </div>
                      )}
                    </div>
                  </Link>
                ))}
              </div>

              {/* Desktop (md+): Recharts Grouped Horizontal Bar Chart */}
              <div className="hidden md:block h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={chartData}
                  layout="vertical"
                  margin={{ top: 20, right: 48, left: 10, bottom: 4 }}
                  barGap={3}
                  onMouseMove={(state) => {
                    const label = state?.activeLabel;
                    setHoveredBrand(typeof label === "string" ? label : null);
                  }}
                  onMouseLeave={() => setHoveredBrand(null)}
                  onClick={(state) => {
                    const brand = state?.activeLabel;
                    if (typeof brand === "string") {
                      router.push(`/sov?brand=${encodeURIComponent(brand)}`);
                    }
                  }}
                  style={{ cursor: "pointer" }}
                >
                  <defs>
                    <linearGradient id="ovPilgrimGemini" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={palette.spruce} stopOpacity={0.78} />
                      <stop offset="100%" stopColor={palette.spruce} stopOpacity={1} />
                    </linearGradient>
                    <linearGradient id="ovPilgrimNemotron" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={palette.ochre} stopOpacity={0.78} />
                      <stop offset="100%" stopColor={palette.ochre} stopOpacity={1} />
                    </linearGradient>
                    <linearGradient id="ovCompA" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={palette.compA} stopOpacity={0.72} />
                      <stop offset="100%" stopColor={palette.compA} stopOpacity={0.96} />
                    </linearGradient>
                    <linearGradient id="ovCompB" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={palette.compB} stopOpacity={0.68} />
                      <stop offset="100%" stopColor={palette.compB} stopOpacity={0.94} />
                    </linearGradient>
                  </defs>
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
                    axisLine={{ stroke: palette.border }}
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
                      strokeOpacity={0.7}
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
                    content={
                      <ChartTooltip
                        valueFormatter={(v) => `${v.toFixed(1)}%`}
                        labelFormatter={(label, payload) => {
                          const row = payload[0]?.payload;
                          const rank = row?.rank ? `#${row.rank} ` : "";
                          return `${rank}${String(label || "")}`;
                        }}
                        metaFormatter={(p) => {
                          const mentions = Number(p.mentions ?? 0);
                          const total = Number(p.totalAnswers ?? 0);
                          const delta = Number(p.deltaVsPilgrim ?? 0);
                          const deltaStr =
                            p.isTarget
                              ? "Target benchmark"
                              : `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}pp vs Pilgrim`;
                          return `${mentions}/${total} answers · ${deltaStr}`;
                        }}
                      />
                    }
                  />
                  {geminiKey && (
                    <Bar
                      dataKey="gemini"
                      name={shortModelName(geminiKey)}
                      radius={[0, 6, 6, 0]}
                      barSize={13}
                    >
                      {chartData.map((entry) => {
                        const dimmed = hoveredBrand !== null && hoveredBrand !== entry.brand;
                        return (
                          <Cell
                            key={`g-${entry.brand}`}
                            fill={entry.isTarget ? "url(#ovPilgrimGemini)" : "url(#ovCompA)"}
                            fillOpacity={dimmed ? 0.3 : 1}
                          />
                        );
                      })}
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
                    <Bar
                      dataKey="nemotron"
                      name={shortModelName(nemotronKey)}
                      radius={[0, 6, 6, 0]}
                      barSize={13}
                    >
                      {chartData.map((entry) => {
                        const dimmed = hoveredBrand !== null && hoveredBrand !== entry.brand;
                        return (
                          <Cell
                            key={`n-${entry.brand}`}
                            fill={entry.isTarget ? "url(#ovPilgrimNemotron)" : "url(#ovCompB)"}
                            fillOpacity={dimmed ? 0.3 : 1}
                          />
                        );
                      })}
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
            </>
          )}
        </div>

        <div className="lg:col-span-5 lg:pl-8 flex flex-col">
          <VisibilityOrrery3D
            brands={overview?.brand_sov ?? []}
            signalCount={overview?.counts.source_posts ?? 260}
            compact
            className="flex-1 flex flex-col justify-center"
          />
        </div>
      </section>

      {/* Open Editorial Bottom Row: Opportunities + Recent Pipeline Runs */}
      <section className="grid gap-10 lg:grid-cols-3 lg:gap-0 lg:divide-x divide-[var(--border-hairline)]">
        <div className="lg:col-span-2 lg:pr-8">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
            <div>
              <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                Top Content Opportunities
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Ranked by Reddit buyer demand × Pilgrim visibility gap — click to open draft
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
            <div className="py-5 space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full" />
              ))}
            </div>
          ) : (
            <div className="divide-y divide-[var(--border-hairline)]">
              {opps.map((o) => {
                const maxScore = Math.max(...opps.map((x) => x.opportunity_score), 1);
                const ratio = o.opportunity_score / maxScore;
                const level = ratio >= 0.78 ? 3 : ratio >= 0.48 ? 2 : 1;
                const label = level === 3 ? "High" : level === 2 ? "Med" : "Low";
                const barColor =
                  level === 3
                    ? "bg-[var(--accent-terracotta)]"
                    : level === 2
                    ? "bg-[var(--accent-ochre)]"
                    : "bg-[var(--accent-spruce)]";
                return (
                  <Link
                    key={o.cluster_id}
                    href={`/content?cluster=${encodeURIComponent(o.cluster_id)}`}
                    className="group flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4 px-2 -mx-2 hover:bg-[var(--bg-subtle-soft)] transition-colors"
                  >
                    <div className="flex items-center gap-4 min-w-0">
                      {/* 3-Bar Visual Priority Meter */}
                      <div className="flex items-center gap-2 shrink-0 w-20" title={`${label} priority`}>
                        <div className="flex items-end gap-0.5 h-4">
                          {[1, 2, 3].map((step) => (
                            <span
                              key={step}
                              className={`w-1.5 rounded-sm ${
                                step <= level ? barColor : "bg-[var(--border-hairline)]"
                              }`}
                              style={{ height: `${step * 4 + 4}px` }}
                            />
                          ))}
                        </div>
                        <span className="font-mono text-[10px] font-medium uppercase tracking-[0.06em] text-[var(--text-secondary)]">
                          {label}
                        </span>
                      </div>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-[var(--text-primary)] line-clamp-1 group-hover:text-[var(--accent-spruce)] transition-colors">
                          {o.canonical_question}
                        </p>
                        <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                          {o.reddit_mentions} shoppers asked · Pilgrim appears in{" "}
                          {Math.round(o.pilgrim_sov_rate * 100)}% of answers
                        </p>
                      </div>
                    </div>
                    <span className="inline-flex items-center gap-1 shrink-0 font-mono text-[11px] font-medium text-[var(--accent-spruce)] group-hover:underline underline-offset-4">
                      Open Guide <ArrowUpRight className="h-3.5 w-3.5" />
                    </span>
                  </Link>
                );
              })}
              {opps.length === 0 && (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No opportunities computed yet.
                </p>
              )}
            </div>
          )}
        </div>

        <div className="lg:pl-8">
          <div className="flex items-center justify-between border-b border-[var(--border-hairline)] pb-4">
            <div>
              <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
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
            <div className="py-5 space-y-3">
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
                  <Link
                    key={r.id}
                    href="/pipeline"
                    className="group flex items-center justify-between py-3.5 px-2 -mx-2 hover:bg-[var(--bg-subtle-soft)] transition-colors"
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
                        <p className="text-xs font-medium capitalize text-[var(--text-primary)] group-hover:text-[var(--accent-spruce)] transition-colors truncate">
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
                  </Link>
                );
              })}
              {runs.length === 0 && (
                <p className="py-8 text-center text-xs text-[var(--text-muted)]">
                  No pipeline runs recorded yet.
                </p>
              )}
            </div>
          )}
        </div>
      </section>
    </AppShell>
  );
}
