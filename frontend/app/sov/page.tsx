"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  AreaChart,
  Area,
  Legend,
  Cell,
  LabelList,
  ReferenceLine,
} from "recharts";
import { AppShell } from "@/components/dashboard/app-shell";
import { ChartTooltip } from "@/components/ui/chart-tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { useTheme } from "@/components/ui/theme-provider";
import {
  api,
  peekApiCache,
  readSwrCache,
  shortModelName,
  SovSummaryResponse,
} from "@/lib/api";

function ShareOfVoiceInner() {
  const searchParams = useSearchParams();
  const focusBrandParam = searchParams.get("brand");
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const BRAND_COLORS: Record<string, string> = React.useMemo(
    () => ({
      Pilgrim: isDark ? "#26C6C1" : "#00767A",
      Minimalist: isDark ? "#E8AC54" : "#C5832B",
      Mamaearth: isDark ? "#E87A68" : "#CE5A48",
      "The Derma Co": isDark ? "#3B5F66" : "#5C767A",
      Plum: isDark ? "#8C7758" : "#C4B39A",
      "WOW Skin Science": isDark ? "#5A8A91" : "#8FA3A6",
    }),
    [isDark]
  );

  const cachedSov = peekApiCache<SovSummaryResponse>("/api/sov/summary");
  const [sov, setSov] = React.useState<SovSummaryResponse | null>(cachedSov);
  const [selectedModel, setSelectedModel] = React.useState<string>("all");
  const [focusedBrand, setFocusedBrand] = React.useState<string | null>(focusBrandParam);
  const [hoveredBrand, setHoveredBrand] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(!cachedSov);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    setFocusedBrand(focusBrandParam);
  }, [focusBrandParam]);

  const loadData = React.useCallback(async () => {
    const swr = readSwrCache<SovSummaryResponse>("/api/sov/summary");
    if (swr) setSov(swr);
    if (!swr) setLoading(true);
    setError(null);
    try {
      const data = await api.sovSummary();
      setSov(data);
    } catch (e) {
      if (!swr) {
        setError(e instanceof Error ? e.message : "Failed to load Share of Voice");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const models = sov?.models || [];
  const activeModels =
    selectedModel === "all" ? models : models.filter((m) => m === selectedModel);

  const barData = React.useMemo(() => {
    if (!sov || models.length === 0) return [];
    const baseBrands = sov.by_model[models[0]]?.brands || [];
    return baseBrands.map((b) => {
      const row: Record<string, string | number | boolean> = {
        brand: b.brand,
        isTarget: b.is_target,
      };
      let totalMentions = 0;
      let totalQ = 0;
      for (const m of activeModels) {
        const found = sov.by_model[m]?.brands.find((x) => x.brand === b.brand);
        row[m] = found?.sov_pct ?? 0;
        if (found) {
          totalMentions += found.answers_mentioning;
          totalQ += found.total_questions;
        }
      }
      row.avgSov = totalQ > 0 ? (totalMentions / totalQ) * 100 : 0;
      row.mentions = totalMentions;
      row.totalQ = totalQ;
      return row;
    }).sort((a, b) => Number(b.avgSov) - Number(a.avgSov));
  }, [sov, models, activeModels]);

  const pilgrimBenchmark = React.useMemo(() => {
    const p = barData.find((r) => r.brand === "Pilgrim");
    return p ? Number(p.avgSov) : 0;
  }, [barData]);

  const trendData = React.useMemo(() => {
    if (!sov?.history?.length) return [];
    const runsMap = new Map<string, Record<string, string | number>>();
    for (const h of sov.history) {
      if (selectedModel !== "all" && h.model !== selectedModel) continue;
      const label = `${h.run_date || "Run"} (${h.run_id.slice(0, 5)}, ${
        shortModelName(h.model).split(" ")[0]
      })`;
      if (!runsMap.has(label)) {
        runsMap.set(label, { label });
      }
      const row = runsMap.get(label)!;
      const pct =
        h.total_questions > 0
          ? Number(((h.answers_mentioning / h.total_questions) * 100).toFixed(1))
          : 0;
      row[h.brand] = pct;
    }
    return Array.from(runsMap.values()).reverse();
  }, [sov, selectedModel]);

  const scoreboard = React.useMemo(() => {
    if (!sov || activeModels.length === 0) return [];
    const baseBrands = sov.by_model[activeModels[0]]?.brands || [];
    return baseBrands
      .map((b) => {
        let mentions = 0;
        let totalQ = 0;
        let rankSum = 0;
        let rankCount = 0;
        let pos = 0;
        let neu = 0;
        let neg = 0;
        const perModel: Record<string, number> = {};
        for (const m of activeModels) {
          const entry = sov.by_model[m]?.brands.find((x) => x.brand === b.brand);
          if (!entry) continue;
          perModel[m] = entry.sov_pct;
          mentions += entry.answers_mentioning;
          totalQ += entry.total_questions;
          if (entry.avg_rank !== null) {
            rankSum += entry.avg_rank * entry.answers_mentioning;
            rankCount += entry.answers_mentioning;
          }
          pos += entry.sentiments.positive || 0;
          neu += entry.sentiments.neutral || 0;
          neg += entry.sentiments.negative || 0;
        }
        return {
          brand: b.brand,
          isTarget: b.is_target,
          mentions,
          totalQ,
          sovPct: totalQ > 0 ? (mentions / totalQ) * 100 : 0,
          avgRank: rankCount > 0 ? rankSum / rankCount : null,
          perModel,
          pos,
          neu,
          neg,
        };
      })
      .sort((a, b) => b.sovPct - a.sovPct);
  }, [sov, activeModels]);

  const activeHighlight = hoveredBrand ?? focusedBrand;
  const gridStroke = isDark ? "#1E3439" : "#E6E0D6";
  const axisStroke = isDark ? "#9DB3B6" : "#475B5E";
  const labelStroke = isDark ? "#F1F6F5" : "#0E2023";
  const spruce = isDark ? "#26C6C1" : "#00767A";
  const ochre = isDark ? "#E8AC54" : "#C5832B";

  return (
    <AppShell
      title="Share of Voice"
      subtitle="Multi-model brand visibility across 25 fixed buyer questions at temperature 0"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Mobile (< md): Clean Stacked Ranked Brand Cards (replaces squished podium & dumbbell) */}
      {scoreboard.length > 0 && (
        <section className="md:hidden border-b border-[var(--border-hairline)] pb-6 space-y-3">
          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
            Brand Rankings &amp; Model Split
          </p>
          <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {scoreboard.map((row, idx) => {
              const gemKey = models.find((m) => m.includes("gemini")) || models[0];
              const nemKey = models.find((m) => m.includes("nemotron")) || models[1];
              const gemPct = gemKey ? row.perModel[gemKey] ?? 0 : 0;
              const nemPct = nemKey ? row.perModel[nemKey] ?? 0 : 0;
              const spread = Math.abs(gemPct - nemPct);
              const isSelected = focusedBrand === row.brand;
              return (
                <button
                  key={`mob-card-${row.brand}`}
                  type="button"
                  onClick={() =>
                    setFocusedBrand((prev) => (prev === row.brand ? null : row.brand))
                  }
                  className={`w-full py-4 px-2 text-left transition-colors ${
                    isSelected || row.isTarget ? "bg-[var(--accent-spruce-tint)]" : ""
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                          row.isTarget
                            ? "bg-[var(--accent-spruce)] text-[var(--btn-primary-text)]"
                            : "bg-[var(--bg-subtle)] text-[var(--text-secondary)]"
                        }`}
                      >
                        #{idx + 1}
                      </span>
                      <span className="text-[14px] font-semibold text-[var(--text-primary)] truncate">
                        {row.brand}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {models.length >= 2 && (
                        <span className="rounded border border-[var(--border-hairline)] px-1.5 py-0.5 font-mono text-[9.5px] text-[var(--text-muted)] tabular-nums">
                          {spread.toFixed(0)}pp gap
                        </span>
                      )}
                      <span className="font-mono text-[13px] font-semibold text-[var(--text-primary)] tabular-nums">
                        {row.sovPct.toFixed(1)}%
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {gemKey && (
                      <div className="flex items-center gap-2">
                        <span className="w-12 font-mono text-[9.5px] text-[var(--accent-spruce)]">
                          Gemini
                        </span>
                        <div className="h-2 flex-1 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent-spruce)]"
                            style={{ width: `${Math.min(100, gemPct)}%` }}
                          />
                        </div>
                        <span className="w-9 text-right font-mono text-[10px] tabular-nums text-[var(--text-secondary)]">
                          {gemPct.toFixed(0)}%
                        </span>
                      </div>
                    )}
                    {nemKey && (
                      <div className="flex items-center gap-2">
                        <span className="w-12 font-mono text-[9.5px] text-[var(--accent-ochre)]">
                          Nemotron
                        </span>
                        <div className="h-2 flex-1 rounded-full bg-[var(--bg-subtle)] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[var(--accent-ochre)]"
                            style={{ width: `${Math.min(100, nemPct)}%` }}
                          />
                        </div>
                        <span className="w-9 text-right font-mono text-[10px] tabular-nums text-[var(--text-secondary)]">
                          {nemPct.toFixed(0)}%
                        </span>
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Desktop (md+): Visual Podium Infographic (#2 Left · #1 Center Tallest · #3 Right) */}
      {scoreboard.length >= 3 && (
        <section className="hidden md:block border-b border-[var(--border-hairline)] pb-8">
          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)] mb-5">
            Top 3 Brand Podium · Live Share of Voice
          </p>
          <div className="mx-auto grid max-w-3xl grid-cols-3 items-end gap-2 sm:gap-5 pt-4">
            {[
              { item: scoreboard[1], rank: 2, heightClass: "h-[104px] sm:h-[128px]" },
              { item: scoreboard[0], rank: 1, heightClass: "h-[144px] sm:h-[176px]" },
              { item: scoreboard[2], rank: 3, heightClass: "h-[82px] sm:h-[100px]" },
            ].map(({ item, rank, heightClass }) => {
              const isPilgrim = item.brand === "Pilgrim";
              const isSelected = focusedBrand === item.brand;
              return (
                <button
                  key={item.brand}
                  type="button"
                  onClick={() =>
                    setFocusedBrand((prev) => (prev === item.brand ? null : item.brand))
                  }
                  className="group flex flex-col items-center text-center min-w-0 px-0.5 focus:outline-none"
                >
                  <span
                    className={`mb-2 font-mono text-[10px] sm:text-[11px] font-semibold tabular-nums rounded-full border px-2 sm:px-2.5 py-0.5 ${
                      isPilgrim
                        ? "border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                    }`}
                  >
                    {item.sovPct.toFixed(1)}%
                  </span>
                  <span
                    className={`mb-2 text-[11px] sm:text-[14px] font-semibold truncate max-w-full ${
                      isPilgrim
                        ? "text-[var(--accent-spruce)]"
                        : "text-[var(--text-primary)] group-hover:text-[var(--accent-spruce)]"
                    }`}
                  >
                    {item.brand}
                  </span>
                  <div
                    className={`w-full rounded-t-md border-t-2 transition-all flex flex-col items-center justify-between py-3 ${heightClass} ${
                      isPilgrim
                        ? "border-t-[var(--accent-spruce)] bg-[var(--accent-spruce-tint)]"
                        : rank === 1
                        ? "border-t-[var(--accent-ochre)] bg-[var(--bg-subtle)]"
                        : "border-t-[var(--border-hover)] bg-[var(--bg-subtle-soft)]"
                    } ${isSelected ? "ring-1 ring-[var(--accent-spruce)]" : ""}`}
                  >
                    <span
                      className={`font-display text-[28px] sm:text-[34px] font-medium leading-none ${
                        isPilgrim
                          ? "text-[var(--accent-spruce)]"
                          : rank === 1
                          ? "text-[var(--accent-ochre)]"
                          : "text-[var(--text-muted)]"
                      }`}
                    >
                      #{rank}
                    </span>
                    <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                      {item.mentions}/{item.totalQ} answers
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Custom SVG "AI Brain Split" Dumbbell Gap Chart */}
      {scoreboard.length > 0 && models.length >= 2 && (() => {
        const gemKey = models.find((m) => m.includes("gemini")) || models[0];
        const nemKey = models.find((m) => m.includes("nemotron")) || models[1];
        const rows = scoreboard.map((row) => {
          const g = row.perModel[gemKey] ?? 0;
          const n = row.perModel[nemKey] ?? 0;
          return {
            brand: row.brand,
            isTarget: row.isTarget,
            g,
            n,
            spread: Math.abs(g - n),
          };
        });
        const svgH = rows.length * 42 + 44;
        const padLeft = 136;
        const padRight = 92;
        const trackW = 720 - padLeft - padRight;
        const toX = (pct: number) => padLeft + (Math.max(0, Math.min(100, pct)) / 100) * trackW;

        return (
          <section className="hidden md:block border-b border-[var(--border-hairline)] pb-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  AI Brain Split · Model Blindspot Map
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Wide bridge = one AI recommends a brand while the other overlooks it · click any row to focus
                </p>
              </div>
              <div className="flex items-center gap-4 font-mono text-[10.5px] text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-spruce)]" />
                  {shortModelName(gemKey)}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent-ochre)]" />
                  {shortModelName(nemKey)}
                </span>
              </div>
            </div>

            <div className="w-full overflow-x-auto">
              <svg
                viewBox={`0 0 720 ${svgH}`}
                className="w-full min-w-[540px] h-auto"
                role="img"
                aria-label="Dumbbell gap chart comparing Gemini and Nemotron brand visibility"
              >
                {/* Vertical percentage gridlines */}
                {[0, 25, 50, 75, 100].map((tick) => {
                  const tx = toX(tick);
                  return (
                    <g key={tick}>
                      <line
                        x1={tx}
                        y1={14}
                        x2={tx}
                        y2={svgH - 22}
                        stroke={gridStroke}
                        strokeDasharray="3 3"
                      />
                      <text
                        x={tx}
                        y={svgH - 6}
                        textAnchor="middle"
                        fill={axisStroke}
                        fontSize="10"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        {tick}%
                      </text>
                    </g>
                  );
                })}

                {rows.map((r, i) => {
                  const y = 34 + i * 42;
                  const gx = toX(r.g);
                  const nx = toX(r.n);
                  const dimmed = activeHighlight !== null && activeHighlight !== r.brand;
                  const wideGap = r.spread >= 18;
                  return (
                    <g
                      key={r.brand}
                      onMouseEnter={() => setHoveredBrand(r.brand)}
                      onMouseLeave={() => setHoveredBrand(null)}
                      onClick={() =>
                        setFocusedBrand((prev) => (prev === r.brand ? null : r.brand))
                      }
                      style={{
                        cursor: "pointer",
                        opacity: dimmed ? 0.28 : 1,
                        transition: "opacity 180ms ease",
                      }}
                    >
                      {/* Full base track */}
                      <line
                        x1={padLeft}
                        y1={y}
                        x2={padLeft + trackW}
                        y2={y}
                        stroke={gridStroke}
                        strokeWidth="2"
                        strokeLinecap="round"
                      />
                      {/* Highlighted spread bridge */}
                      <line
                        x1={Math.min(gx, nx)}
                        y1={y}
                        x2={Math.max(gx, nx)}
                        y2={y}
                        stroke={
                          r.isTarget
                            ? spruce
                            : wideGap
                            ? isDark
                              ? "#E87A68"
                              : "#CE5A48"
                            : axisStroke
                        }
                        strokeWidth={r.isTarget ? 4.5 : 3.5}
                        strokeOpacity={0.75}
                        strokeLinecap="round"
                      />
                      {/* Brand label */}
                      <text
                        x={padLeft - 12}
                        y={y + 4}
                        textAnchor="end"
                        fill={r.isTarget ? spruce : labelStroke}
                        fontSize="12"
                        fontWeight={r.isTarget ? "700" : "500"}
                        style={{ fontFamily: "var(--font-sans)" }}
                      >
                        {r.brand}
                      </text>
                      {/* Gemini node */}
                      <circle
                        cx={gx}
                        cy={y}
                        r={r.isTarget ? 7.5 : 6}
                        fill={spruce}
                        stroke={isDark ? "#081113" : "#FFFFFF"}
                        strokeWidth="2"
                      />
                      {/* Nemotron node */}
                      <circle
                        cx={nx}
                        cy={y}
                        r={r.isTarget ? 7.5 : 6}
                        fill={ochre}
                        stroke={isDark ? "#081113" : "#FFFFFF"}
                        strokeWidth="2"
                      />
                      {/* Spread badge on right */}
                      <text
                        x={padLeft + trackW + 14}
                        y={y + 4}
                        fill={
                          wideGap
                            ? isDark
                              ? "#E87A68"
                              : "#CE5A48"
                            : axisStroke
                        }
                        fontSize="10.5"
                        fontWeight={wideGap ? "600" : "500"}
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        {r.spread.toFixed(0)}pp gap
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
          </section>
        );
      })()}

      {/* Open Hairline Filter Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div className="inline-flex flex-wrap items-center gap-1 bg-[var(--bg-subtle-soft)] p-1 rounded-md">
          <button
            onClick={() => setSelectedModel("all")}
            className={`rounded px-3 py-1.5 font-mono text-[11px] font-medium transition-colors ${
              selectedModel === "all"
                ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            All Models ({sov?.total_answers ?? 0})
          </button>
          {models.map((m) => (
            <button
              key={m}
              onClick={() => setSelectedModel(m)}
              className={`rounded px-3 py-1.5 font-mono text-[11px] font-medium transition-colors ${
                selectedModel === m
                  ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              {shortModelName(m)} ({sov?.by_model[m]?.total_answers ?? 0})
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          {focusedBrand && (
            <button
              type="button"
              onClick={() => setFocusedBrand(null)}
              className="rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-1 font-mono text-[10.5px] text-[var(--accent-spruce)] hover:opacity-85 transition-opacity"
            >
              Focus: {focusedBrand} ×
            </button>
          )}
          <span className="font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
            Temp 0.0 · Neutral Indian Shopper Prompt
          </span>
        </div>
      </div>

      {/* Open Split Charts */}
      <section className="grid gap-8 border-b border-[var(--border-hairline)] pb-8 lg:grid-cols-2 lg:gap-0 lg:divide-x divide-[var(--border-hairline)]">
        <div className="lg:pr-8">
          <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
            Brand SoV % Comparison
          </h2>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            Hover to isolate a brand or click to pin it across the scoreboard
          </p>
          {loading && barData.length === 0 ? (
            <Skeleton className="h-[320px] w-full" />
          ) : (
            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={barData}
                  layout="vertical"
                  margin={{ top: 18, right: 48, left: 6, bottom: 4 }}
                  barGap={3}
                  onMouseMove={(state) => {
                    const label = state?.activeLabel;
                    setHoveredBrand(typeof label === "string" ? label : null);
                  }}
                  onMouseLeave={() => setHoveredBrand(null)}
                  onClick={(state) => {
                    const brand = state?.activeLabel;
                    if (typeof brand === "string") {
                      setFocusedBrand((prev) => (prev === brand ? null : brand));
                    }
                  }}
                  style={{ cursor: "pointer" }}
                >
                  <defs>
                    <linearGradient id="sovBar0Target" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={spruce} stopOpacity={0.78} />
                      <stop offset="100%" stopColor={spruce} stopOpacity={1} />
                    </linearGradient>
                    <linearGradient id="sovBar1Target" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor={ochre} stopOpacity={0.78} />
                      <stop offset="100%" stopColor={ochre} stopOpacity={1} />
                    </linearGradient>
                    <linearGradient id="sovBar0Comp" x1="0" y1="0" x2="1" y2="0">
                      <stop
                        offset="0%"
                        stopColor={isDark ? "#3B5F66" : "#5C767A"}
                        stopOpacity={0.72}
                      />
                      <stop
                        offset="100%"
                        stopColor={isDark ? "#3B5F66" : "#5C767A"}
                        stopOpacity={0.96}
                      />
                    </linearGradient>
                    <linearGradient id="sovBar1Comp" x1="0" y1="0" x2="1" y2="0">
                      <stop
                        offset="0%"
                        stopColor={isDark ? "#8C7758" : "#C4B39A"}
                        stopOpacity={0.7}
                      />
                      <stop
                        offset="100%"
                        stopColor={isDark ? "#8C7758" : "#C4B39A"}
                        stopOpacity={0.95}
                      />
                    </linearGradient>
                  </defs>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" horizontal={false} />
                  <XAxis
                    type="number"
                    stroke={axisStroke}
                    fontSize={10.5}
                    tickFormatter={(v) => `${v}%`}
                    domain={[0, 100]}
                    axisLine={{ stroke: gridStroke }}
                    tickLine={false}
                    fontFamily="var(--font-mono)"
                  />
                  <YAxis
                    type="category"
                    dataKey="brand"
                    width={118}
                    stroke={labelStroke}
                    fontSize={11.5}
                    tickLine={false}
                    axisLine={false}
                  />
                  {pilgrimBenchmark > 0 && (
                    <ReferenceLine
                      x={pilgrimBenchmark}
                      stroke={spruce}
                      strokeDasharray="4 3"
                      strokeOpacity={0.7}
                      label={{
                        value: `Pilgrim ${pilgrimBenchmark.toFixed(1)}%`,
                        position: "top",
                        fill: spruce,
                        fontSize: 10,
                        fontFamily: "var(--font-mono)",
                      }}
                    />
                  )}
                  <Tooltip
                    cursor={{
                      fill: isDark ? "rgba(22,39,43,0.55)" : "rgba(234,229,220,0.55)",
                    }}
                    content={
                      <ChartTooltip
                        valueFormatter={(v) => `${v.toFixed(1)}%`}
                        metaFormatter={(p) =>
                          `${Number(p.mentions ?? 0)}/${Number(p.totalQ ?? 0)} mentions`
                        }
                      />
                    }
                  />
                  <Legend formatter={(v) => shortModelName(v)} wrapperStyle={{ fontSize: 11 }} />
                  {activeModels.map((m, i) => (
                    <Bar
                      key={m}
                      dataKey={m}
                      name={shortModelName(m)}
                      radius={[0, 6, 6, 0]}
                      barSize={activeModels.length === 1 ? 20 : 12}
                    >
                      {barData.map((entry) => {
                        const brandName = String(entry.brand);
                        const isTarget = brandName === "Pilgrim";
                        const dimmed =
                          activeHighlight !== null && activeHighlight !== brandName;
                        const fillId = isTarget
                          ? i === 0
                            ? "url(#sovBar0Target)"
                            : "url(#sovBar1Target)"
                          : i === 0
                          ? "url(#sovBar0Comp)"
                          : "url(#sovBar1Comp)";
                        return (
                          <Cell
                            key={`${m}-${brandName}`}
                            fill={fillId}
                            fillOpacity={dimmed ? 0.28 : 1}
                          />
                        );
                      })}
                      <LabelList
                        dataKey={m}
                        position="right"
                        formatter={(v: number) => `${v.toFixed(1)}%`}
                        style={{
                          fill: labelStroke,
                          fontFamily: "var(--font-mono)",
                          fontSize: 10,
                        }}
                      />
                    </Bar>
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:pl-8">
          <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
            Run-over-Run SoV Trend
          </h2>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            Smoothed area history across pipeline runs &amp; stability replicates
          </p>
          {loading && trendData.length === 0 ? (
            <Skeleton className="h-[320px] w-full" />
          ) : (
            <div className="h-[320px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trendData} margin={{ top: 10, right: 16, left: -12, bottom: 20 }}>
                  <defs>
                    {Object.entries(BRAND_COLORS).map(([brand, col]) => {
                      const safeId = `trendGrad-${brand.replace(/\s+/g, "-")}`;
                      return (
                        <linearGradient key={safeId} id={safeId} x1="0" y1="0" x2="0" y2="1">
                          <stop
                            offset="0%"
                            stopColor={col}
                            stopOpacity={brand === "Pilgrim" ? 0.28 : 0.1}
                          />
                          <stop offset="100%" stopColor={col} stopOpacity={0} />
                        </linearGradient>
                      );
                    })}
                  </defs>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke={labelStroke}
                    fontSize={10}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                    interval={0}
                    angle={-12}
                    textAnchor="end"
                    height={50}
                    fontFamily="var(--font-mono)"
                  />
                  <YAxis
                    stroke={axisStroke}
                    fontSize={10.5}
                    tickFormatter={(v) => `${v}%`}
                    domain={[0, 100]}
                    axisLine={false}
                    tickLine={false}
                    fontFamily="var(--font-mono)"
                  />
                  <Tooltip
                    content={<ChartTooltip valueFormatter={(v) => `${v.toFixed(1)}%`} />}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {Object.keys(BRAND_COLORS).map((brand) => {
                    const safeId = `trendGrad-${brand.replace(/\s+/g, "-")}`;
                    const dimmed = activeHighlight !== null && activeHighlight !== brand;
                    return (
                      <Area
                        key={brand}
                        type="monotone"
                        dataKey={brand}
                        stroke={BRAND_COLORS[brand]}
                        strokeWidth={brand === "Pilgrim" ? 2.5 : 1.5}
                        strokeOpacity={dimmed ? 0.25 : 1}
                        fill={`url(#${safeId})`}
                        fillOpacity={dimmed ? 0.15 : 1}
                        dot={{ r: brand === "Pilgrim" ? 3.5 : 2, strokeWidth: 0 }}
                        activeDot={{ r: 5 }}
                      />
                    );
                  })}
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Open Hairline Scoreboard Table */}
      <section>
        <div className="border-b border-[var(--border-hairline)] pb-4">
          <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
            6-Brand Scoreboard
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Mentions, Share of Voice %, average mention rank, and sentiment polarity — click any row to focus
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-hairline)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
              <tr>
                <th className="py-3 pr-4 font-medium">Brand</th>
                <th className="px-3 py-3 font-medium">Model Split (Gemini vs Nemotron)</th>
                <th className="px-3 py-3 font-medium text-right">SoV %</th>
                <th className="px-3 py-3 font-medium text-right">Avg Rank</th>
                <th className="py-3 pl-4 font-medium text-right">Sentiment</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {scoreboard.map((row) => {
                const isFocused = focusedBrand === row.brand;
                const gemKey = models.find((m) => m.includes("gemini")) || models[0];
                const nemKey = models.find((m) => m.includes("nemotron")) || models[1];
                const gemPct = gemKey ? row.perModel[gemKey] ?? 0 : 0;
                const nemPct = nemKey ? row.perModel[nemKey] ?? 0 : 0;
                return (
                  <tr
                    key={row.brand}
                    onClick={() =>
                      setFocusedBrand((prev) => (prev === row.brand ? null : row.brand))
                    }
                    className={`cursor-pointer transition-colors ${
                      isFocused || row.isTarget
                        ? "bg-[var(--accent-spruce-tint)]"
                        : "hover:bg-[var(--bg-subtle-soft)]"
                    }`}
                  >
                    <td className="py-3.5 pr-4">
                      <div className="flex items-center gap-2.5">
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{
                            backgroundColor:
                              BRAND_COLORS[row.brand] || (isDark ? "#3B5F66" : "#5C767A"),
                          }}
                        />
                        <span className="font-semibold text-[var(--text-primary)]">
                          {row.brand}
                        </span>
                        {row.isTarget && (
                          <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.06em] text-[var(--accent-spruce)]">
                            Target
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 min-w-[210px]">
                      <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px] tabular-nums">
                        {gemKey && selectedModel !== nemKey && (
                          <span className="inline-flex items-center gap-1.5 rounded bg-[var(--accent-spruce-tint)] px-2 py-0.5 text-[var(--accent-spruce)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-spruce)]" />
                            G {gemPct.toFixed(0)}%
                          </span>
                        )}
                        {nemKey && selectedModel !== gemKey && (
                          <span className="inline-flex items-center gap-1.5 rounded bg-[var(--accent-ochre-tint)] px-2 py-0.5 text-[var(--accent-ochre)]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-ochre)]" />
                            N {nemPct.toFixed(0)}%
                          </span>
                        )}
                      </div>
                      {selectedModel === "all" && (
                        <div className="mt-1.5 flex h-1.5 w-40 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                          <div
                            className="h-full bg-[var(--accent-spruce)]"
                            style={{
                              width: `${
                                gemPct + nemPct > 0
                                  ? Math.round((gemPct / (gemPct + nemPct)) * 100)
                                  : 50
                              }%`,
                            }}
                          />
                          <div
                            className="h-full bg-[var(--accent-ochre)]"
                            style={{
                              width: `${
                                gemPct + nemPct > 0
                                  ? Math.round((nemPct / (gemPct + nemPct)) * 100)
                                  : 50
                              }%`,
                            }}
                          />
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {row.sovPct.toFixed(1)}%
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-[var(--text-secondary)] tabular-nums">
                      {row.avgRank !== null ? `#${row.avgRank.toFixed(2)}` : "—"}
                    </td>
                    <td className="py-3.5 pl-4 text-right">
                      <div className="inline-flex items-center gap-1.5 font-mono text-[10.5px] tabular-nums">
                        <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 text-[var(--accent-spruce)]">
                          +{row.pos}
                        </span>
                        <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle-soft)] px-2 py-0.5 text-[var(--text-secondary)]">
                          ~{row.neu}
                        </span>
                        <span className="rounded border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-2 py-0.5 text-[var(--accent-terracotta)]">
                          −{row.neg}
                        </span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </AppShell>
  );
}

export default function ShareOfVoicePage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen bg-[var(--bg-canvas)] p-8">
          <Skeleton className="h-10 w-64 mb-6" />
          <Skeleton className="h-[320px] w-full" />
        </div>
      }
    >
      <ShareOfVoiceInner />
    </React.Suspense>
  );
}
