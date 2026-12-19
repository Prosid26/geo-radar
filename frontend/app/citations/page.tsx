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
  LabelList,
} from "recharts";
import {
  ExternalLink,
  Search,
  ChevronDown,
  ChevronUp,
  Link2,
  X,
  Check,
  Stethoscope,
  FlaskConical,
  ShoppingBag,
  MessageSquare,
  Globe,
} from "lucide-react";

const CATEGORY_ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  "Medical & Dermatology": Stethoscope,
  "Scientific / PubMed": FlaskConical,
  "Brands, Retail & Ingredients": ShoppingBag,
  "Community (Reddit)": MessageSquare,
  "Other Web Sources": Globe,
};
import { AppShell } from "@/components/dashboard/app-shell";
import { ChartTooltip } from "@/components/ui/chart-tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { useTheme } from "@/components/ui/theme-provider";
import {
  api,
  classifyDomain,
  peekApiCache,
  readSwrCache,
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
  const [domainFilter, setDomainFilter] = React.useState<string | null>(null);
  const [categoryFilter, setCategoryFilter] = React.useState<string | null>(null);
  const [hoveredCat, setHoveredCat] = React.useState<string | null>(null);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    const swrCit = readSwrCache<SovCitationsResponse>("/api/sov/citations?limit=300");
    const swrAns = readSwrCache<SovAnswerItem[]>("/api/sov/answers?limit=150");
    if (swrCit) setCitationsData(swrCit);
    if (swrAns) setAnswers(swrAns);

    const hasAll = Boolean(swrCit && swrAns);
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
      if (!hasAll) {
        setError(e instanceof Error ? e.message : "Failed to load citations & answers");
      }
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

  const topDomains = React.useMemo(
    () =>
      (citationsData?.top_domains || []).slice(0, 10).map((d) => ({
        ...d,
        category: classifyDomain(d.domain),
      })),
    [citationsData]
  );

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
      if (domainFilter) {
        const hasDomain = a.citations.some((c) =>
          (c.domain || c.url).toLowerCase().includes(domainFilter.toLowerCase())
        );
        if (!hasDomain) return false;
      }
      if (categoryFilter) {
        const hasCat = a.citations.some(
          (c) => classifyDomain(c.domain) === categoryFilter
        );
        if (!hasCat) return false;
      }
      if (q && !a.question.toLowerCase().includes(q) && !a.answer_text.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [answers, questionFilter, modelFilter, brandFilter, domainFilter, categoryFilter]);

  const proofFlow = React.useMemo(() => {
    const stats = new Map<string, { cat: string; won: number; missed: number }>();
    for (const ans of answers) {
      const hasPilgrim = ans.mentions.some((m) => m.brand === "Pilgrim");
      const seenCats = new Set<string>();
      for (const c of ans.citations) {
        const cat = classifyDomain(c.domain);
        if (!stats.has(cat)) {
          stats.set(cat, { cat, won: 0, missed: 0 });
        }
        const entry = stats.get(cat)!;
        if (hasPilgrim) entry.won += 1;
        else entry.missed += 1;
        seenCats.add(cat);
      }
      if (ans.citations.length === 0 && seenCats.size === 0) {
        // Skip uncited answers in the citation proof flow
      }
    }
    return Array.from(stats.values())
      .map((s) => ({ ...s, total: s.won + s.missed }))
      .sort((a, b) => b.total - a.total);
  }, [answers]);

  return (
    <AppShell
      title="Citations & Answers"
      subtitle="Trace which source types lead to Pilgrim recommendations — click any node or bar to filter"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Curved SVG "Proof Flow" Ribbon (Sankey-lite: Source Category → Outcome) */}
      {proofFlow.length > 0 ? (() => {
        const totalLinks = proofFlow.reduce((acc, s) => acc + s.total, 0) || 1;
        const totalWon = proofFlow.reduce((acc, s) => acc + s.won, 0);
        const totalMissed = proofFlow.reduce((acc, s) => acc + s.missed, 0);
        const svgH = Math.max(250, proofFlow.length * 52 + 40);
        const leftX = 210;
        const rightX = 560;
        const usableH = svgH - 56;
        const topY = 28;
        const teal = isDark ? "#26C6C1" : "#00767A";
        const coral = isDark ? "#E87A68" : "#CE5A48";

        const rightWonY = totalWon > 0 ? topY + (usableH * 0.28) : topY + usableH * 0.25;
        const rightMissY = totalMissed > 0 ? topY + (usableH * 0.72) : topY + usableH * 0.75;

        const leftNodes = proofFlow.map((s, idx) => {
          const step = usableH / Math.max(proofFlow.length, 1);
          const cy = topY + step * idx + step / 2;
          return { ...s, cy };
        });

        return (
          <section className="border-b border-[var(--border-hairline)] pb-7">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                  Proof Flow · Sources to Brand Outcome
                </h2>
                <p className="text-xs text-[var(--text-muted)]">
                  Follow each cited source type to see whether Pilgrim won or missed the answer · click a source to filter
                </p>
              </div>
              {categoryFilter && (
                <button
                  type="button"
                  onClick={() => setCategoryFilter(null)}
                  className="rounded-full border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2.5 py-0.5 font-mono text-[10.5px] text-[var(--accent-spruce)]"
                >
                  Filter: {categoryFilter} ×
                </button>
              )}
            </div>

            {/* Mobile (< md): Crisp Stacked Vertical Source-to-Outcome Breakdown */}
            <div className="md:hidden divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
              {proofFlow.map((n) => {
                const wonPct = n.total > 0 ? Math.round((n.won / n.total) * 100) : 0;
                const isActive = categoryFilter === n.cat;
                return (
                  <button
                    key={`mob-${n.cat}`}
                    type="button"
                    onClick={() => {
                      setDomainFilter(null);
                      setCategoryFilter((prev) => (prev === n.cat ? null : n.cat));
                    }}
                    className={`w-full py-3.5 px-2 text-left transition-colors ${
                      isActive ? "bg-[var(--accent-spruce-tint)]" : ""
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-2 text-xs">
                      <span className="font-semibold text-[var(--text-primary)] truncate">
                        {n.cat}
                      </span>
                      <span className="font-mono text-[10.5px] text-[var(--text-muted)] shrink-0 tabular-nums">
                        {n.total} cites
                      </span>
                    </div>
                    <div className="mt-2 flex h-2.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                      <div
                        className="h-full"
                        style={{ width: `${wonPct}%`, backgroundColor: teal }}
                      />
                      <div
                        className="h-full"
                        style={{ width: `${100 - wonPct}%`, backgroundColor: coral }}
                      />
                    </div>
                    <div className="mt-1.5 flex items-center justify-between font-mono text-[10px] tabular-nums">
                      <span style={{ color: teal }}>{n.won} Pilgrim won</span>
                      <span style={{ color: coral }}>{n.missed} missed</span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Desktop (md+): Curved SVG Proof Flow Ribbon */}
            <div className="hidden md:block w-full overflow-x-auto">
              <svg
                viewBox={`0 0 760 ${svgH}`}
                className="w-full min-w-[560px] h-auto"
                role="img"
                aria-label="Curved flow diagram from source categories to Pilgrim mentioned or missed"
              >
                {/* Curved cubic-Bezier ribbons */}
                {leftNodes.map((n) => {
                  const activeFocus = hoveredCat ?? categoryFilter;
                  const dimmed = activeFocus !== null && activeFocus !== n.cat;
                  const wonW = Math.max(2, (n.won / totalLinks) * 44);
                  const missW = Math.max(2, (n.missed / totalLinks) * 44);
                  const cx1 = leftX + 130;
                  const cx2 = rightX - 130;
                  return (
                    <g
                      key={`ribbons-${n.cat}`}
                      style={{
                        opacity: dimmed ? 0.14 : activeFocus === n.cat ? 0.9 : 0.45,
                        transition: "opacity 180ms ease",
                      }}
                    >
                      {n.won > 0 && (
                        <path
                          d={`M ${leftX + 10} ${n.cy - 3} C ${cx1} ${n.cy - 3}, ${cx2} ${rightWonY}, ${rightX - 10} ${rightWonY}`}
                          fill="none"
                          stroke={teal}
                          strokeWidth={wonW}
                          strokeLinecap="round"
                        />
                      )}
                      {n.missed > 0 && (
                        <path
                          d={`M ${leftX + 10} ${n.cy + 3} C ${cx1} ${n.cy + 3}, ${cx2} ${rightMissY}, ${rightX - 10} ${rightMissY}`}
                          fill="none"
                          stroke={coral}
                          strokeWidth={missW}
                          strokeLinecap="round"
                        />
                      )}
                    </g>
                  );
                })}

                {/* Left Source Nodes */}
                {leftNodes.map((n) => {
                  const color = CATEGORY_COLORS[n.cat] || teal;
                  const activeFocus = hoveredCat ?? categoryFilter;
                  const dimmed = activeFocus !== null && activeFocus !== n.cat;
                  return (
                    <g
                      key={`left-${n.cat}`}
                      onMouseEnter={() => setHoveredCat(n.cat)}
                      onMouseLeave={() => setHoveredCat(null)}
                      onClick={() => {
                        setDomainFilter(null);
                        setCategoryFilter((prev) => (prev === n.cat ? null : n.cat));
                      }}
                      style={{
                        cursor: "pointer",
                        opacity: dimmed ? 0.35 : 1,
                        transition: "opacity 180ms ease",
                      }}
                    >
                      <text
                        x={leftX - 14}
                        y={n.cy - 2}
                        textAnchor="end"
                        fill={isDark ? "#F1F6F5" : "#0E2023"}
                        fontSize="11.5"
                        fontWeight="600"
                        style={{ fontFamily: "var(--font-sans)" }}
                      >
                        {n.cat}
                      </text>
                      <text
                        x={leftX - 14}
                        y={n.cy + 12}
                        textAnchor="end"
                        fill={isDark ? "#9DB3B6" : "#738588"}
                        fontSize="10"
                        style={{ fontFamily: "var(--font-mono)" }}
                      >
                        {n.total} cites · {n.won} won / {n.missed} missed
                      </text>
                      <rect
                        x={leftX}
                        y={n.cy - 12}
                        width="10"
                        height="24"
                        rx="4"
                        fill={color}
                      />
                    </g>
                  );
                })}

                {/* Right Outcome Nodes */}
                <g>
                  <rect
                    x={rightX - 10}
                    y={rightWonY - 24}
                    width="12"
                    height="48"
                    rx="5"
                    fill={teal}
                  />
                  <text
                    x={rightX + 14}
                    y={rightWonY - 3}
                    fill={teal}
                    fontSize="13"
                    fontWeight="700"
                    style={{ fontFamily: "var(--font-sans)" }}
                  >
                    Pilgrim Mentioned
                  </text>
                  <text
                    x={rightX + 14}
                    y={rightWonY + 13}
                    fill={isDark ? "#9DB3B6" : "#475B5E"}
                    fontSize="10.5"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {totalWon} citations ({Math.round((totalWon / totalLinks) * 100)}%)
                  </text>
                </g>

                <g>
                  <rect
                    x={rightX - 10}
                    y={rightMissY - 24}
                    width="12"
                    height="48"
                    rx="5"
                    fill={coral}
                  />
                  <text
                    x={rightX + 14}
                    y={rightMissY - 3}
                    fill={coral}
                    fontSize="13"
                    fontWeight="700"
                    style={{ fontFamily: "var(--font-sans)" }}
                  >
                    Pilgrim Missed
                  </text>
                  <text
                    x={rightX + 14}
                    y={rightMissY + 13}
                    fill={isDark ? "#9DB3B6" : "#475B5E"}
                    fontSize="10.5"
                    style={{ fontFamily: "var(--font-mono)" }}
                  >
                    {totalMissed} citations ({Math.round((totalMissed / totalLinks) * 100)}%)
                  </text>
                </g>
              </svg>
            </div>
          </section>
        );
      })() : categoryBreakdown.length > 0 && (
        <section className="border-b border-[var(--border-hairline)] pb-7">
          <div className="mb-3.5 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                Where AI Gets Its Answers
              </h2>
            </div>
          </div>
          <div className="flex flex-wrap gap-3">
            {categoryBreakdown.map((item) => {
              const Icon = CATEGORY_ICONS[item.category] || Globe;
              return (
                <span key={item.category} className="inline-flex items-center gap-1.5 font-mono text-xs text-[var(--text-secondary)]">
                  <Icon className="h-3.5 w-3.5" /> {item.category} ({item.count})
                </span>
              );
            })}
          </div>
        </section>
      )}

      {/* Open Hairline Split: Top Cited Domains */}
      <section className="border-b border-[var(--border-hairline)] pb-8">
        <div>
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                Top Cited Websites
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                  {citationsData?.total ?? 0}
                </span>{" "}
                links found — click any bar to filter answers
              </p>
            </div>
            {domainFilter && (
              <button
                type="button"
                onClick={() => setDomainFilter(null)}
                className="inline-flex items-center gap-1 rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 font-mono text-[10.5px] text-[var(--accent-spruce)]"
              >
                {domainFilter} <X className="h-3 w-3" />
              </button>
            )}
          </div>

          {loading && !citationsData ? (
            <Skeleton className="h-[260px] w-full" />
          ) : topDomains.length === 0 ? (
            <div className="flex h-[200px] items-center justify-center text-xs text-[var(--text-muted)]">
              No citations extracted yet.
            </div>
          ) : (
            <div className="h-[260px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topDomains}
                  layout="vertical"
                  margin={{ top: 4, right: 38, left: 10, bottom: 4 }}
                  onClick={(state) => {
                    const dom = state?.activeLabel;
                    if (typeof dom === "string") {
                      setCategoryFilter(null);
                      setDomainFilter((prev) => (prev === dom ? null : dom));
                    }
                  }}
                  style={{ cursor: "pointer" }}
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
                    width={158}
                    stroke={isDark ? "#F1F6F5" : "#0E2023"}
                    fontSize={11}
                    tickLine={false}
                    axisLine={false}
                    fontFamily="var(--font-mono)"
                  />
                  <Tooltip
                    cursor={{
                      fill: isDark ? "rgba(22,39,43,0.55)" : "rgba(234,229,220,0.55)",
                    }}
                    content={
                      <ChartTooltip
                        valueFormatter={(v) => `${v} cited`}
                        metaFormatter={(p) =>
                          `${String(p.category || "Source")} · click to filter`
                        }
                      />
                    }
                  />
                  <Bar dataKey="count" name="Citations" radius={[0, 6, 6, 0]} barSize={15}>
                    {topDomains.map((entry) => {
                      const dimmed =
                        (domainFilter !== null && domainFilter !== entry.domain) ||
                        (categoryFilter !== null && categoryFilter !== entry.category);
                      return (
                        <Cell
                          key={entry.domain}
                          fill={
                            CATEGORY_COLORS[entry.category] ||
                            (isDark ? "#26C6C1" : "#00767A")
                          }
                          fillOpacity={dimmed ? 0.28 : 1}
                        />
                      );
                    })}
                    <LabelList
                      dataKey="count"
                      position="right"
                      style={{
                        fill: isDark ? "#F1F6F5" : "#0E2023",
                        fontFamily: "var(--font-mono)",
                        fontSize: 10.5,
                      }}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </section>

      {/* Open Hairline Answer Inspector */}
      <section>
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
          <div>
            <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
              AI Answer Inspector
            </h2>
            <p className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
              {filteredAnswers.length} / {answers.length} stored responses
              {(domainFilter || categoryFilter) && (
                <span className="ml-2 text-[var(--accent-spruce)]">
                  · Filtered by {domainFilter || categoryFilter}
                </span>
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(domainFilter || categoryFilter) && (
              <button
                type="button"
                onClick={() => {
                  setDomainFilter(null);
                  setCategoryFilter(null);
                }}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[10.5px] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              >
                Reset source filter <X className="h-3 w-3" />
              </button>
            )}

            <div className="relative">
              <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
              <input
                type="text"
                value={questionFilter}
                onChange={(e) => setQuestionFilter(e.target.value)}
                placeholder="Search question or answer…"
                className="rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-spruce)] focus:outline-none w-52"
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
            <div className="py-5 space-y-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-16 w-full" />
              ))}
            </div>
          ) : (
            filteredAnswers.map((ans) => {
              const isOpen = expandedId === ans.id;
              const pilgrimMention = ans.mentions.find((m) => m.brand === "Pilgrim");
              const oneLineSummary = ans.answer_text
                .replace(/[#*_`>]+/g, "")
                .replace(/\s+/g, " ")
                .trim()
                .slice(0, 140);
              return (
                <div key={ans.id} className="hover:bg-[var(--bg-subtle-soft)] transition-colors">
                  <button
                    onClick={() => setExpandedId(isOpen ? null : ans.id)}
                    className="w-full py-4 px-2 text-left"
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px]">
                          {pilgrimMention ? (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2.5 py-0.5 font-semibold text-[var(--accent-spruce)]">
                              <Check className="h-3 w-3" />
                              Pilgrim Mentioned
                              {pilgrimMention.rank ? ` (#${pilgrimMention.rank})` : ""}
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-2.5 py-0.5 font-semibold text-[var(--accent-terracotta)]">
                              <X className="h-3 w-3" />
                              Pilgrim Missed
                            </span>
                          )}
                          <span
                            className={
                              ans.model.includes("gemini")
                                ? "rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)]"
                                : "rounded border border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-tint)] px-2 py-0.5 text-[var(--accent-ochre)]"
                            }
                          >
                            {shortModelName(ans.model)}
                          </span>
                          {ans.replicate > 1 && (
                            <span className="rounded border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-1.5 py-0.5 text-[var(--accent-terracotta)]">
                              Check #{ans.replicate}
                            </span>
                          )}
                          {ans.citations.length > 0 && (
                            <span className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-[var(--text-secondary)] tabular-nums">
                              <Link2 className="h-2.5 w-2.5" />
                              {ans.citations.length} links
                            </span>
                          )}
                        </div>

                        <p className="mt-2 text-[14px] font-semibold text-[var(--text-primary)]">
                          {ans.question}
                        </p>

                        {!isOpen && oneLineSummary && (
                          <p className="mt-1 text-xs text-[var(--text-muted)] line-clamp-1">
                            {oneLineSummary}…
                          </p>
                        )}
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
                    <div className="border-t border-[var(--border-hairline)] bg-[var(--bg-subtle-soft)] px-5 py-5 space-y-4">
                      <div className="max-w-[78ch] text-[13.5px] text-[var(--text-primary)] whitespace-pre-wrap leading-relaxed">
                        {ans.answer_text}
                      </div>

                      {ans.citations.length > 0 && (
                        <div className="border-t border-[var(--border-hairline)] pt-4">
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
                                className="inline-flex max-w-full items-center gap-1.5 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 font-mono text-[10.5px] text-[var(--accent-spruce)] hover:border-[var(--accent-spruce)] transition-colors break-all"
                              >
                                <ExternalLink className="h-3 w-3 shrink-0" />
                                <span className="break-all">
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
            <p className="py-10 text-center text-xs text-[var(--text-muted)]">
              No answers match your filters.
            </p>
          )}
        </div>
      </section>
    </AppShell>
  );
}
