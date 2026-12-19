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
import {
  api,
  classifyDomain,
  peekApiCache,
  shortModelName,
  SovAnswerItem,
  SovCitationsResponse,
} from "@/lib/api";

const CATEGORY_COLORS: Record<string, string> = {
  "Medical & Dermatology": "#7C3AED",
  "Scientific / PubMed": "#10B981",
  "Brands, Retail & Ingredients": "#F59E0B",
  "Community (Reddit)": "#38BDF8",
  "Other Web Sources": "#71717A",
};

const BRAND_FILTER_LIST = [
  "Pilgrim",
  "Minimalist",
  "Mamaearth",
  "The Derma Co",
  "Plum",
  "WOW Skin Science",
];

export default function CitationsPage() {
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
      if (
        brandFilter !== "all" &&
        !a.mentions.some((m) => m.brand === brandFilter)
      ) {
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
      subtitle="Audit every domain cited by AI models and inspect raw responses with brand & URL extraction"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Top Row: Domain Bar Chart + Category Breakdown */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2 rounded-xl border border-[#27272A] bg-[#111114] p-5">
          <div className="mb-4 flex items-center justify-between">
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Top Cited Domains
              </h2>
              <p className="text-xs text-zinc-400">
                {citationsData?.total ?? 0} total unique citation rows extracted
              </p>
            </div>
          </div>

          {loading && !citationsData ? (
            <Skeleton className="h-[260px] w-full" />
          ) : (citationsData?.top_domains?.length ?? 0) === 0 ? (
            <div className="flex h-[220px] items-center justify-center text-xs text-zinc-500">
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
                  <CartesianGrid stroke="#27272A" strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" stroke="#71717A" fontSize={11} allowDecimals={false} />
                  <YAxis
                    type="category"
                    dataKey="domain"
                    width={150}
                    stroke="#A1A1AA"
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#09090B",
                      borderColor: "#27272A",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                  />
                  <Bar dataKey="count" radius={[0, 4, 4, 0]} barSize={16}>
                    {citationsData!.top_domains.slice(0, 10).map((entry) => (
                      <Cell
                        key={entry.domain}
                        fill={CATEGORY_COLORS[classifyDomain(entry.domain)] || "#7C3AED"}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="rounded-xl border border-[#27272A] bg-[#111114] p-5">
          <h2 className="text-sm font-semibold text-zinc-100">
            Domain Category Breakdown
          </h2>
          <p className="text-xs text-zinc-400 mb-4">
            Authority mix of cited sources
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
                const color = CATEGORY_COLORS[item.category] || "#71717A";
                return (
                  <div
                    key={item.category}
                    className="rounded-lg border border-[#27272A] bg-[#09090B] p-3"
                  >
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-zinc-200">{item.category}</span>
                      <span className="font-mono text-zinc-400">
                        {item.count} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                      <div
                        className="h-full rounded-full"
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

      {/* Filterable Answer Inspector */}
      <div className="rounded-xl border border-[#27272A] bg-[#111114] overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[#27272A] p-5">
          <div>
            <h2 className="text-sm font-semibold text-zinc-100">
              AI Answer Inspector
            </h2>
            <p className="text-xs text-zinc-400">
              Showing <strong className="text-zinc-100 font-mono">{filteredAnswers.length}</strong>{" "}
              of <strong className="text-zinc-100 font-mono">{answers.length}</strong> stored responses
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
              <input
                type="text"
                value={questionFilter}
                onChange={(e) => setQuestionFilter(e.target.value)}
                placeholder="Search question or answer..."
                className="rounded-lg border border-[#27272A] bg-[#09090B] py-1.5 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none w-52"
              />
            </div>

            <select
              value={modelFilter}
              onChange={(e) => setModelFilter(e.target.value)}
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-violet-500 focus:outline-none"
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
              className="rounded-lg border border-[#27272A] bg-[#09090B] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-violet-500 focus:outline-none"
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

        <div className="divide-y divide-[#27272A]">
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
                <div key={ans.id} className="hover:bg-zinc-900/30 transition-colors">
                  <button
                    onClick={() => setExpandedId(isOpen ? null : ans.id)}
                    className="w-full px-5 py-4 text-left"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[10px]">
                          <span
                            className={
                              ans.model.includes("gemini")
                                ? "rounded-md border border-violet-500/30 bg-violet-500/10 px-2 py-0.5 font-mono text-violet-300"
                                : "rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300"
                            }
                          >
                            {shortModelName(ans.model)}
                          </span>
                          {ans.replicate > 1 && (
                            <span className="rounded-md border border-amber-500/30 bg-amber-500/10 px-1.5 py-0.5 font-mono text-amber-300">
                              rep #{ans.replicate}
                            </span>
                          )}
                          {ans.category && (
                            <span className="rounded-md border border-[#27272A] bg-zinc-900 px-1.5 py-0.5 text-zinc-400 capitalize">
                              {ans.category.replace("_", " ")}
                            </span>
                          )}
                          {ans.citations.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded-md border border-[#27272A] bg-zinc-900 px-1.5 py-0.5 font-mono text-zinc-300">
                              <Link2 className="h-2.5 w-2.5" />
                              {ans.citations.length} cited
                            </span>
                          )}
                        </div>

                        <p className="mt-1.5 text-xs font-semibold text-zinc-100">
                          {ans.question}
                        </p>

                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {ans.mentions.length > 0 ? (
                            ans.mentions
                              .sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99))
                              .map((m) => (
                                <span
                                  key={m.brand}
                                  className={
                                    m.brand === "Pilgrim"
                                      ? "rounded-full border border-violet-500/50 bg-violet-600/20 px-2 py-0.5 text-[10px] font-medium text-violet-200"
                                      : "rounded-full border border-[#27272A] bg-zinc-900 px-2 py-0.5 text-[10px] font-medium text-zinc-300"
                                  }
                                >
                                  {m.rank ? `#${m.rank} ` : ""}
                                  {m.brand}
                                  {m.sentiment ? ` (${m.sentiment})` : ""}
                                </span>
                              ))
                          ) : (
                            <span className="text-[10px] text-zinc-500 italic">
                              No tracked brands mentioned
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="shrink-0 text-zinc-500 mt-1">
                        {isOpen ? (
                          <ChevronUp className="h-4 w-4" />
                        ) : (
                          <ChevronDown className="h-4 w-4" />
                        )}
                      </div>
                    </div>
                  </button>

                  {isOpen && (
                    <div className="border-t border-[#27272A]/70 bg-[#09090B]/70 px-5 py-4 space-y-4">
                      <div className="rounded-lg border border-[#27272A] bg-[#111114] p-4 text-xs text-zinc-300 whitespace-pre-wrap leading-relaxed font-sans">
                        {ans.answer_text}
                      </div>

                      {ans.citations.length > 0 && (
                        <div>
                          <p className="text-[11px] font-semibold text-zinc-400 mb-2">
                            Extracted Citations
                          </p>
                          <div className="flex flex-wrap gap-2">
                            {ans.citations.map((c) => (
                              <a
                                key={c.url}
                                href={c.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-zinc-900 px-2.5 py-1 text-[11px] text-violet-300 hover:border-violet-500/50 transition-colors"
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
                        <p className="text-[10px] font-mono text-amber-400/90">
                          Note: Google Search Grounding hit{" "}
                          {String(ans.metadata.grounding_fallback_reason)} — inline citations
                          extracted from model text.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
          {!loading && filteredAnswers.length === 0 && (
            <p className="px-5 py-10 text-center text-xs text-zinc-500">
              No answers match your filters.
            </p>
          )}
        </div>
      </div>
    </AppShell>
  );
}

