"use client";

import * as React from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  LineChart,
  Line,
  Legend,
  Cell,
} from "recharts";
import { AppShell } from "@/components/dashboard/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { useTheme } from "@/components/ui/theme-provider";
import { api, peekApiCache, shortModelName, SovSummaryResponse } from "@/lib/api";

export default function ShareOfVoicePage() {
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
  const [loading, setLoading] = React.useState(!cachedSov);
  const [error, setError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    if (!peekApiCache("/api/sov/summary")) setLoading(true);
    setError(null);
    try {
      const data = await api.sovSummary();
      setSov(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load Share of Voice");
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
      for (const m of activeModels) {
        const found = sov.by_model[m]?.brands.find((x) => x.brand === b.brand);
        row[m] = found?.sov_pct ?? 0;
      }
      return row;
    });
  }, [sov, models, activeModels]);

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
        for (const m of activeModels) {
          const entry = sov.by_model[m]?.brands.find((x) => x.brand === b.brand);
          if (!entry) continue;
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
          pos,
          neu,
          neg,
        };
      })
      .sort((a, b) => b.sovPct - a.sovPct);
  }, [sov, activeModels]);

  const gridStroke = isDark ? "#1E3439" : "#E6E0D6";
  const axisStroke = isDark ? "#9DB3B6" : "#475B5E";
  const labelStroke = isDark ? "#F1F6F5" : "#0E2023";
  const tooltipStyle = {
    backgroundColor: isDark ? "#0B1618" : "#FFFFFF",
    borderColor: isDark ? "#2C4A50" : "#E0DAD0",
    borderRadius: "6px",
    fontSize: "12px",
    color: isDark ? "#F1F6F5" : "#0E2023",
    fontFamily: "var(--font-mono)",
    boxShadow: isDark
      ? "0 8px 24px rgba(0,0,0,0.48)"
      : "0 6px 20px rgba(14,32,35,0.08)",
  };
  const tooltipItemStyle = {
    color: isDark ? "#F1F6F5" : "#0E2023",
    fontFamily: "var(--font-mono)",
    fontSize: 12,
  };
  const tooltipLabelStyle = {
    color: isDark ? "#9DB3B6" : "#475B5E",
    fontWeight: 600,
    marginBottom: 4,
  };

  return (
    <AppShell
      title="Share of Voice"
      subtitle="Multi-model brand visibility across 25 fixed buyer questions at temperature 0"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      <div className="apothecary-card flex flex-wrap items-center justify-between gap-3 rounded-lg p-2.5">
        <div className="inline-flex flex-wrap items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-1">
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
        <span className="px-2 font-mono text-[10.5px] uppercase tracking-[0.06em] text-[var(--text-muted)]">
          Temp 0.0 · Neutral Indian Shopper Prompt
        </span>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <div className="apothecary-card rounded-lg p-5 lg:p-6">
          <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
            Brand SoV % Comparison
          </h2>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            Percentage of live answers mentioning each tracked brand
          </p>
          {loading && barData.length === 0 ? (
            <Skeleton className="h-[300px] w-full" />
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 8, right: 12, left: -12, bottom: 20 }}>
                  <CartesianGrid stroke={gridStroke} strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="brand"
                    stroke={labelStroke}
                    fontSize={11}
                    tickLine={false}
                    axisLine={{ stroke: gridStroke }}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={50}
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
                    contentStyle={tooltipStyle}
                    itemStyle={tooltipItemStyle}
                    labelStyle={tooltipLabelStyle}
                    cursor={{ fill: isDark ? "rgba(22,39,43,0.75)" : "rgba(234,229,220,0.65)" }}
                    formatter={(val: number, name: string) => [
                      `${val.toFixed(1)}%`,
                      shortModelName(name),
                    ]}
                  />
                  <Legend formatter={(v) => shortModelName(v)} wrapperStyle={{ fontSize: 11 }} />
                  {activeModels.map((m, i) => {
                    const targetFill =
                      i === 0
                        ? isDark
                          ? "#26C6C1"
                          : "#00767A"
                        : isDark
                        ? "#E8AC54"
                        : "#C5832B";
                    const compFill =
                      i === 0
                        ? isDark
                          ? "#3B5F66"
                          : "#5C767A"
                        : isDark
                        ? "#8C7758"
                        : "#C4B39A";
                    return (
                      <Bar key={m} dataKey={m} fill={targetFill} radius={[3, 3, 0, 0]}>
                        {barData.map((entry) => (
                          <Cell
                            key={`${m}-${String(entry.brand)}`}
                            fill={entry.brand === "Pilgrim" ? targetFill : compFill}
                          />
                        ))}
                      </Bar>
                    );
                  })}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="apothecary-card rounded-lg p-5 lg:p-6">
          <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
            Run-over-Run SoV Trend
          </h2>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            Live history across pipeline runs &amp; stability replicates
          </p>
          {loading && trendData.length === 0 ? (
            <Skeleton className="h-[300px] w-full" />
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 8, right: 16, left: -12, bottom: 20 }}>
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
                    contentStyle={tooltipStyle}
                    itemStyle={tooltipItemStyle}
                    labelStyle={tooltipLabelStyle}
                    formatter={(val: number) => `${val.toFixed(1)}%`}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {Object.keys(BRAND_COLORS).map((brand) => (
                    <Line
                      key={brand}
                      type="monotone"
                      dataKey={brand}
                      stroke={BRAND_COLORS[brand]}
                      strokeWidth={brand === "Pilgrim" ? 2.6 : 1.5}
                      dot={{ r: brand === "Pilgrim" ? 4 : 3 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      <div className="apothecary-card rounded-lg overflow-hidden">
        <div className="border-b border-[var(--border-hairline)] px-5 py-4">
          <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
            6-Brand Competitive Scoreboard
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Mentions, Share of Voice %, average mention rank (1 = mentioned first), and sentiment split
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
              <tr>
                <th className="px-5 py-3 font-medium">Brand</th>
                <th className="px-3 py-3 font-medium text-right">Mentions</th>
                <th className="px-3 py-3 font-medium text-right">SoV %</th>
                <th className="px-3 py-3 font-medium text-right">Avg Rank</th>
                <th className="px-5 py-3 font-medium">Sentiment Split</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-hairline)]">
              {scoreboard.map((row) => (
                <tr
                  key={row.brand}
                  className={
                    row.isTarget
                      ? "bg-[var(--accent-spruce-tint)] hover:opacity-95 transition-opacity"
                      : "hover:bg-[var(--bg-subtle)] transition-colors"
                  }
                >
                  <td className="px-5 py-3.5">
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
                  <td className="px-3 py-3.5 text-right font-mono text-[var(--text-secondary)] tabular-nums">
                    {row.mentions} / {row.totalQ}
                  </td>
                  <td
                    className={`px-3 py-3.5 text-right font-mono font-semibold tabular-nums ${
                      row.isTarget
                        ? "text-[var(--accent-spruce)]"
                        : "text-[var(--text-primary)]"
                    }`}
                  >
                    {row.sovPct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono text-[var(--text-secondary)] tabular-nums">
                    {row.avgRank !== null ? `#${row.avgRank.toFixed(2)}` : "—"}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px] tabular-nums">
                      <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 text-[var(--accent-spruce)]">
                        +{row.pos} Pos
                      </span>
                      <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)]">
                        {row.neu} Neu
                      </span>
                      <span className="rounded border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-2 py-0.5 text-[var(--accent-terracotta)]">
                        -{row.neg} Neg
                      </span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </AppShell>
  );
}
