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
} from "recharts";
import { AppShell } from "@/components/dashboard/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { api, peekApiCache, shortModelName, SovSummaryResponse } from "@/lib/api";

const BRAND_COLORS: Record<string, string> = {
  Pilgrim: "#8B5CF6",
  Minimalist: "#10B981",
  Mamaearth: "#F59E0B",
  "The Derma Co": "#38BDF8",
  Plum: "#F43F5E",
  "WOW Skin Science": "#A1A1AA",
};

export default function ShareOfVoicePage() {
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

  // Grouped bar chart data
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

  // Run-over-run trend data (real history grouped by run label)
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

  // Aggregated 6-brand scoreboard for selected filter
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

  return (
    <AppShell
      title="Share of Voice"
      subtitle="Multi-model brand visibility benchmarking across 25 fixed buyer questions at temperature=0"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Model Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#27272A] bg-[#111114] p-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setSelectedModel("all")}
            className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
              selectedModel === "all"
                ? "border-violet-500/50 bg-violet-600/20 text-violet-200"
                : "border-[#27272A] bg-[#09090B] text-zinc-400 hover:text-zinc-200"
            }`}
          >
            All Models ({sov?.total_answers ?? 0} answers)
          </button>
          {models.map((m) => (
            <button
              key={m}
              onClick={() => setSelectedModel(m)}
              className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors ${
                selectedModel === m
                  ? "border-violet-500/50 bg-violet-600/20 text-violet-200"
                  : "border-[#27272A] bg-[#09090B] text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {shortModelName(m)} ({sov?.by_model[m]?.total_answers ?? 0})
            </button>
          ))}
        </div>
        <span className="text-[11px] font-mono text-zinc-500 px-2">
          temp = 0.0 • neutral Indian shopper prompt
        </span>
      </div>

      {/* Charts Grid */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-[#27272A] bg-[#111114] p-5">
          <h2 className="text-sm font-semibold text-zinc-100">
            Brand SoV % Comparison
          </h2>
          <p className="text-xs text-zinc-400 mb-4">
            Percentage of answers mentioning each brand
          </p>
          {loading && barData.length === 0 ? (
            <Skeleton className="h-[300px] w-full" />
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={barData} margin={{ top: 8, right: 12, left: -12, bottom: 20 }}>
                  <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="brand"
                    stroke="#A1A1AA"
                    fontSize={11}
                    tickLine={false}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                    height={50}
                  />
                  <YAxis
                    stroke="#71717A"
                    fontSize={11}
                    tickFormatter={(v) => `${v}%`}
                    domain={[0, 100]}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090B",
                      borderColor: "#27272A",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                    formatter={(val: number, name: string) => [
                      `${val.toFixed(1)}%`,
                      shortModelName(name),
                    ]}
                  />
                  <Legend formatter={(v) => shortModelName(v)} wrapperStyle={{ fontSize: 11 }} />
                  {activeModels.map((m, i) => (
                    <Bar
                      key={m}
                      dataKey={m}
                      fill={i === 0 ? "#7C3AED" : "#10B981"}
                      radius={[4, 4, 0, 0]}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#27272A] bg-[#111114] p-5">
          <h2 className="text-sm font-semibold text-zinc-100">
            Run-over-Run SoV Trend
          </h2>
          <p className="text-xs text-zinc-400 mb-4">
            Live history per pipeline run &amp; model (includes replicate checks)
          </p>
          {loading && trendData.length === 0 ? (
            <Skeleton className="h-[300px] w-full" />
          ) : (
            <div className="h-[300px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={trendData} margin={{ top: 8, right: 16, left: -12, bottom: 20 }}>
                  <CartesianGrid stroke="#27272A" strokeDasharray="3 3" vertical={false} />
                  <XAxis
                    dataKey="label"
                    stroke="#A1A1AA"
                    fontSize={10}
                    tickLine={false}
                    interval={0}
                    angle={-12}
                    textAnchor="end"
                    height={50}
                  />
                  <YAxis
                    stroke="#71717A"
                    fontSize={11}
                    tickFormatter={(v) => `${v}%`}
                    domain={[0, 100]}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090B",
                      borderColor: "#27272A",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                    formatter={(val: number) => `${val.toFixed(1)}%`}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  {Object.keys(BRAND_COLORS).map((brand) => (
                    <Line
                      key={brand}
                      type="monotone"
                      dataKey={brand}
                      stroke={BRAND_COLORS[brand]}
                      strokeWidth={brand === "Pilgrim" ? 2.5 : 1.5}
                      dot={{ r: 3.5 }}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Full 6-Brand Scoreboard */}
      <div className="rounded-xl border border-[#27272A] bg-[#111114] overflow-hidden">
        <div className="border-b border-[#27272A] px-5 py-4">
          <h2 className="text-sm font-semibold text-zinc-100">
            6-Brand Competitive Scoreboard
          </h2>
          <p className="text-xs text-zinc-400">
            Mentions, Share of Voice %, average mention rank (1 = mentioned first), and sentiment split
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[#27272A] bg-zinc-900/60 text-[11px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-5 py-3 font-medium">Brand</th>
                <th className="px-3 py-3 font-medium text-right">Mentions</th>
                <th className="px-3 py-3 font-medium text-right">SoV %</th>
                <th className="px-3 py-3 font-medium text-right">Avg Rank</th>
                <th className="px-5 py-3 font-medium">Sentiment Split</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#27272A]">
              {scoreboard.map((row) => (
                <tr
                  key={row.brand}
                  className={
                    row.isTarget
                      ? "bg-violet-600/10 hover:bg-violet-600/15 transition-colors"
                      : "hover:bg-zinc-900/40 transition-colors"
                  }
                >
                  <td className="px-5 py-3.5">
                    <div className="flex items-center gap-2">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: BRAND_COLORS[row.brand] || "#71717A" }}
                      />
                      <span className="font-semibold text-zinc-100">{row.brand}</span>
                      {row.isTarget && (
                        <span className="rounded-full border border-violet-500/40 bg-violet-500/20 px-2 py-0.5 text-[10px] font-medium text-violet-200">
                          Target
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono text-zinc-300">
                    {row.mentions} / {row.totalQ}
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono font-bold text-zinc-100">
                    {row.sovPct.toFixed(1)}%
                  </td>
                  <td className="px-3 py-3.5 text-right font-mono text-zinc-300">
                    {row.avgRank !== null ? `#${row.avgRank.toFixed(2)}` : "—"}
                  </td>
                  <td className="px-5 py-3.5">
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                      <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-emerald-300">
                        +{row.pos} Pos
                      </span>
                      <span className="rounded-md border border-[#27272A] bg-zinc-900 px-2 py-0.5 text-zinc-300">
                        {row.neu} Neu
                      </span>
                      <span className="rounded-md border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-rose-300">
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

