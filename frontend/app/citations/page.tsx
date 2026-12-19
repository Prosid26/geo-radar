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
  Cell,
} from "recharts";
import {
  ExternalLink,
  Search,
  ChevronDown,
  ChevronUp,
  Link2,
} from "lucide-react";
import { AppShell } from "@/components/dashboard/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { useTheme } from "@/components/ui/theme-provider";
import {
  api,
  classifyDomain,
  peekApiCache,
  shortModelName,
  SovAnswerItem,
  SovCitationsResponse,
} from "@/lib/api";

const BRAND_FILTER_LIST = [
  "Pilgrim",
  "Minimalist",
  "Mamaearth",
  "The Derma Co",
  "Plum",
  "WOW Skin Science",
];

export default function CitationsPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const CATEGORY_COLORS: Record<string, string> = React.useMemo(
    () => ({
      "Medical & Dermatology": isDark ? "#26C6C1" : "#00767A",
      "Scientific / PubMed": isDark ? "#E8AC54" : "#C5832B",
      "Brands, Retail & Ingredients": isDark ? "#E87A68" : "#CE5A48",
      "Community (Reddit)": isDark ? "#3B5F66" : "#5C767A",
      "Other Web Sources": isDark ? "#8C7758" : "#C4B39A",
    }),
    [isDark]
  );

  const cachedCit = peekApiCache<SovCitationsResponse>("/api/sov/citations?limit=300");
  const cachedAns = peekApiCache<SovAnswerItem[]>("/api/sov/answers?limit=150");
  const [citationsData, setCitationsData] =
    React.useState<SovCitationsResponse | null>(cachedCit);
  const [answers, setAnswers] = React.useState<SovAnswerItem[]>(cachedAns ?? []);
  const [loading, setLoading] = React.useState(!(cachedCit && cachedAns));
  const [error, setError] = React.useState<string | null>(null);

  const [questionFilter, setQuestionFilter] = React.useState("");
  const [modelFilter, setModelFilter] = React.useState("all");
  const [brandFilter, setBrandFilter] = React.useState("all");
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    const hasAll = Boolean(
      peekApiCache("/api/sov/citations?limit=300") &&
        peekApiCache("/api/sov/answers?limit=150")
    );
    if (!hasAll) setLoading(true);
    setError(null);
    try {
      const [cit, ans] = await Promise.all([
        api.sovCitations(300),
        api.sovAnswers({ limit: 150 }),
      ]);
      setCitationsData(cit);
      setAnswers(ans);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load citations & answers");
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const categoryBreakdown = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of citationsData?.citations || []) {
      const cat = classifyDomain(c.domain);
      counts.set(cat, (counts.get(cat) || 0) + 1);
    }
    return Array.from(counts.entries())
      .map(([category, count]) => ({ category, count }))
      .sort((a, b) => b.count - a.count);
  }, [citationsData]);

  const models = React.useMemo(
    () => Array.from(new Set(answers.map((a) => a.model))).sort(),
    [answers]
  );

  const filteredAnswers = React.useMemo(() => {
    const q = questionFilter.trim().toLowerCase();
    return answers.filter((a) => {
      if (modelFilter !== "all" && a.model !== modelFilter) return false;
      if (brandFilter !== "all" && !a.mentions.some((m) => m.brand === brandFilter)) {
        return false;
      }
      if (q && !a.question.toLowerCase().includes(q) && !a.answer_text.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [answers, questionFilter, modelFilter, brandFilter]);

  return (
    <AppShell
      title="Citations & Answers"
      subtitle="Audit every domain cited by models and inspect full responses with brand & URL extraction"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 apothecary-card rounded-lg p-5 lg:p-6">
          <div className="mb-4">
            <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Top Cited Domains
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                {citationsData?.total ?? 0}
              </span>{" "}
              unique citation records extracted
            </p>
          </div>

          {loading && !citationsData ? (
            <Skeleton className="h-[260px] w-full" />
          ) : (citationsData?.top_domains?.length ?? 0) === 0 ? (
            <div className="flex h-[220px] items-center justify-center text-xs text-[var(--text-muted)]">
              No citations extracted yet.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={citationsData!.top_domains.slice(0, 10)}
                  layout="vertical"
                  margin={{ top: 4, right: 20, left: 20, bottom: 4 }}
                >
                  <CartesianGrid
                    stroke={isDark ? "#1E3439" : "#E6E0D6"}
                    strokeDasharray="3 3"
                    horizontal={false}
                  />
                  <XAxis
                    type="number"
                    stroke={isDark ? "#9DB3B6" : "#475B5E"}
                    fontSize={10.5}
                    allowDecimals={false}
                    axisLine={{ stroke: isDark ? "#1E3439" : "#E0DAD0" }}
                    tickLine={false}
                    fontFamily="var(--font-mono)"
                  />
                  <YAxis
                    type="category"
                    dataKey="domain"
                    width={160}
                    stroke={isDark ? "#F1F6F5" : "#0E2023"}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    fontFamily="var(--font-mono)"
                  />
                  <Tooltip
                    cursor={{ fill: isDark ? "rgba(22,39,43,0.75)" : "rgba(234,229,220,0.65)" }}
                    contentStyle={{
                      backgroundColor: isDark ? "#0B1618" : "#FFFFFF",
                      borderColor: isDark ? "#2C4A50" : "#E0DAD0",
                      borderRadius: "6px",
                      fontSize: "12px",
                      color: isDark ? "#F1F6F5" : "#0E2023",
                      fontFamily: "var(--font-mono)",
                      boxShadow: isDark
                        ? "0 8px 24px rgba(0,0,0,0.48)"
                        : "0 6px 20px rgba(14,32,35,0.08)",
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
                  />
                  <Bar dataKey="count" radius={[0, 3, 3, 0]} barSize={14}>
                    {citationsData!.top_domains.slice(0, 10).map((entry) => (
                      <Cell
                        key={entry.domain}
                        fill={
                          CATEGORY_COLORS[classifyDomain(entry.domain)] ||
                          (isDark ? "#26C6C1" : "#00767A")
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="apothecary-card rounded-lg p-5 lg:p-6">
          <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
            Authority Breakdown
          </h2>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            Source mix of referenced domains
          </p>

          {loading && !citationsData ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <div className="space-y-3">
              {categoryBreakdown.map((item) => {
                const total = citationsData?.total || 1;
                const pct = Math.round((item.count / total) * 100);
                const color = CATEGORY_COLORS[item.category] || (isDark ? "#26C6C1" : "#00767A");
                return (
                  <div
                    key={item.category}
                    className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[var(--text-primary)]">
                        {item.category}
                      </span>
                      <span className="font-mono text-[var(--text-secondary)] tabular-nums">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-sm bg-[var(--border-hairline)]">
                      <div
                        className="h-full rounded-sm"
                        style={{ width: `${pct}%`, backgroundColor: color }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <div className="apothecary-card rounded-lg overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[var(--border-hairline)] p-5">
          <div>
            <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              AI Answer Inspector
            </h2>
            <p className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {filteredAnswers.length} / {answers.length} stored responses
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={questionFilter}
                onChange={(e) => setQuestionFilter(e.target.value)}
                placeholder="Search question or answer…"
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-spruce)] focus:bg-[var(--bg-surface)] focus:outline-none w-52"
              />
            </div>

            <select
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-spruce)] focus:outline-none"
            >
              <option value="all">All Models</option>
              {models.map((m) => (
                <option key={m} value={m}>
                  {shortModelName(m)}
                </option>
              ))}
            </select>

            <select
              value={brandFilter}
              onChange={(e) => setBrandFilter(e.target.value)}
              className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs text-[var(--text-primary)] focus:border-[var(--accent-spruce)] focus:outline-none"
            >
              <option value="all">All Brands</option>
              {BRAND_FILTER_LIST.map((b) => (
                <option key={b} value={b}>
                  Mentions {b}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="divide-y divide-[var(--border-hairline)]">
          {loading && answers.length === 0 ? (
            <div className="p-5 space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : (
            filteredAnswers.map((ans) => {
              const isOpen = expandedId === ans.id;
              return (
                <div key={ans.id} className="hover:bg-[var(--bg-subtle-soft)] transition-colors">
                  <button
                    onClick={() => setExpandedId(isOpen ? null : ans.id)}
                    className="w-full px-5 py-4 text-left"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                          <span
                            className={
                              ans.model.includes("gemini")
                                ? "rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 text-[var(--accent-spruce)]"
                                : "rounded border border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-tint)] px-2 py-0.5 text-[var(--accent-ochre)]"
                            }
                          >
                            {shortModelName(ans.model)}
                          </span>
                          {ans.replicate > 1 && (
                            <span className="rounded border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-1.5 py-0.5 text-[var(--accent-terracotta)]">
                              REP #{ans.replicate}
                            </span>
                          )}
                          {ans.category && (
                            <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[var(--text-secondary)] uppercase">
                              {ans.category.replace("_", " ")}
                            </span>
                          )}
                          {ans.citations.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[var(--text-secondary)] tabular-nums">
                              <Link2 className="h-2.5 w-2.5" />
                              {ans.citations.length} cited
                            </span>
                          )}
                        </div>

                        <p className="mt-2 text-[13px] font-semibold text-[var(--text-primary)]">
                          {ans.question}
                        </p>

                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {ans.mentions.length > 0 ? (
                            [...ans.mentions]
                              .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
                              .map((m) => (
                                <span
                                  key={m.brand}
                                  className={
                                    m.brand === "Pilgrim"
                                      ? "rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 font-mono text-[10px] font-semibold text-[var(--accent-spruce)]"
                                      : "rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                                  }
                                >
                                  {m.rank ? `#${m.rank} ` : ""}
                                  {m.brand}
                                  {m.sentiment ? ` · ${m.sentiment}` : ""}
                                </span>
                              ))
                          ) : (
                            <span className="text-[10.5px] text-[var(--text-muted)] italic">
                              No tracked brands mentioned
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 text-[var(--text-muted)] mt-1">
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4 text-[var(--accent-spruce)]" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </div>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-5 py-4 space-y-4">
                      <div className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-4 text-[13px] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                        {ans.answer_text}
                      </div>

                      {ans.citations.length > 0 && (
                        <div>
                          <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)] mb-2">
                            Extracted Citations
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {ans.citations.map((c) => (
                              <a
                                key={c.url}
                                href={c.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--accent-spruce)] hover:border-[var(--accent-spruce)] transition-colors"
                              >
                                <ExternalLink className="h-3 w-3 shrink-0" />
                                <span className="truncate max-w-[260px]">
                                  {c.domain || c.url}
                                </span>
                              </a>
                            ))}
                          </div>
                        </div>
                      )}

                      {Boolean(ans.metadata?.grounding_fallback_reason) && (
                        <p className="font-mono text-[10px] text-[var(--accent-ochre)]">
                          Note: Google Search Grounding hit{" "}
                          {String(ans.metadata.grounding_fallback_reason)} — inline citations
                          extracted from model output.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
          {!loading && filteredAnswers.length === 0 && (
            <p className="px-5 py-10 text-center text-xs text-[var(--text-muted)]">
              No answers match your filters.
            </p>
          )}
        </div>
      </div>
    </AppShell>
  );
}
