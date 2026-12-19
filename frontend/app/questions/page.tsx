"use client";

import * as React from "react";
import {
  Search,
  ArrowUpDown,
  ExternalLink,
  X,
  MessageCircle,
  ThumbsUp,
  Calendar,
  SlidersHorizontal,
} from "lucide-react";
import { AppShell } from "@/components/dashboard/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { useTheme } from "@/components/ui/theme-provider";
import {
  api,
  formatDateTime,
  peekApiCache,
  QuestionClusterDetail,
  QuestionClusterItem,
  readSwrCache,
} from "@/lib/api";

type SortKey = "group_id" | "mentions" | "demand_score" | "latest_date";

function deriveTheme(cluster: QuestionClusterItem): string {
  if (cluster.label && cluster.label.trim().length > 0) {
    return cluster.label.trim();
  }
  const q = cluster.question.toLowerCase();
  if (q.includes("shampoo")) return "Shampoos & Cleansers";
  if (q.includes("serum") || q.includes("redensyl") || q.includes("minoxidil"))
    return "Serums & Actives";
  if (q.includes("rosemary") || q.includes("oil")) return "Oils & Botanicals";
  if (q.includes("hard water") || q.includes("dandruff") || q.includes("scalp"))
    return "Scalp & Water";
  if (q.includes("postpartum") || q.includes("stress") || q.includes("diet"))
    return "Lifestyle & Causes";
  return "General Hair Care";
}

export default function BuyerQuestionsPage() {
  const { theme } = useTheme();
  const isDark = theme === "dark";
  const cachedClusters = peekApiCache<QuestionClusterItem[]>("/api/questions?limit=100");
  const [clusters, setClusters] = React.useState<QuestionClusterItem[]>(
    cachedClusters ?? []
  );
  const [loading, setLoading] = React.useState(!cachedClusters);
  const [error, setError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [themeFilter, setThemeFilter] = React.useState<string | null>(null);
  const [hoveredBubble, setHoveredBubble] = React.useState<string | null>(null);
  const [showDetails, setShowDetails] = React.useState(false);
  const [sortKey, setSortKey] = React.useState<SortKey>("mentions");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("desc");

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<QuestionClusterDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    const swr = readSwrCache<QuestionClusterItem[]>("/api/questions?limit=100");
    if (swr) setClusters(swr);
    if (!swr) setLoading(true);
    setError(null);
    try {
      const data = await api.questions(100);
      setClusters(data);
    } catch (e) {
      if (!swr) {
        setError(e instanceof Error ? e.message : "Failed to load buyer questions");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const openDrawer = async (id: string) => {
    setSelectedId(id);
    setDetailError(null);
    const cached = readSwrCache<QuestionClusterDetail>(`/api/questions/${id}`);
    if (cached) {
      setDetail(cached);
      setDetailLoading(false);
      return;
    }
    setDetail(null);
    setDetailLoading(true);
    try {
      const d = await api.questionDetail(id);
      setDetail(d);
    } catch (e) {
      setDetailError(e instanceof Error ? e.message : "Failed to load threads");
    } finally {
      setDetailLoading(false);
    }
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir(key === "group_id" ? "asc" : "desc");
    }
  };

  const topicBreakdown = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const c of clusters) {
      const t = deriveTheme(c);
      map.set(t, (map.get(t) || 0) + c.mentions);
    }
    const sorted = Array.from(map.entries())
      .map(([theme, mentions]) => ({ theme, mentions }))
      .sort((a, b) => b.mentions - a.mentions)
      .slice(0, 6);
    const maxMentions = sorted[0]?.mentions || 1;
    return sorted.map((s) => ({
      ...s,
      widthPct: Math.max(8, Math.round((s.mentions / maxMentions) * 100)),
    }));
  }, [clusters]);

  const maxClusterMentions = React.useMemo(
    () => Math.max(...clusters.map((c) => c.mentions), 1),
    [clusters]
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = clusters.filter((c) => {
      if (themeFilter && deriveTheme(c) !== themeFilter) return false;
      if (!q) return true;
      return (
        c.question.toLowerCase().includes(q) ||
        (c.label || "").toLowerCase().includes(q) ||
        c.subreddits.some((s) => s.toLowerCase().includes(q))
      );
    });

    return [...rows].sort((a, b) => {
      const mult = sortDir === "asc" ? 1 : -1;
      if (sortKey === "latest_date") {
        return (a.latest_date || "").localeCompare(b.latest_date || "") * mult;
      }
      const av = (a[sortKey] ?? 0) as number;
      const bv = (b[sortKey] ?? 0) as number;
      return (av - bv) * mult;
    });
  }, [clusters, query, themeFilter, sortKey, sortDir]);

  const bubbleNodes = React.useMemo(() => {
    const paletteLight = ["#00767A", "#C5832B", "#CE5A48", "#3B5F66", "#5C767A", "#8C7758"];
    const paletteDark = ["#26C6C1", "#E8AC54", "#E87A68", "#5A8A91", "#3B5F66", "#A9926E"];
    const pal = isDark ? paletteDark : paletteLight;
    // Balanced editorial constellation slots inside 820x250 viewBox (zero overlap)
    const anchors = [
      { cx: 410, cy: 126 },
      { cx: 230, cy: 108 },
      { cx: 590, cy: 112 },
      { cx: 112, cy: 162 },
      { cx: 708, cy: 158 },
      { cx: 318, cy: 196 },
      { cx: 506, cy: 196 },
    ];
    const maxMentions = topicBreakdown[0]?.mentions || 1;
    return topicBreakdown.slice(0, 6).map((item, idx) => {
      const r = Math.round(38 + Math.sqrt(item.mentions / maxMentions) * 34);
      const pos = anchors[idx] || { cx: 410, cy: 126 };
      const words = item.theme.split(" ");
      const line1 = words.slice(0, 2).join(" ");
      const line2 = words.slice(2, 4).join(" ");
      return {
        ...item,
        cx: pos.cx,
        cy: pos.cy,
        r,
        color: pal[idx % pal.length],
        line1: line1.length > 16 ? `${line1.slice(0, 15)}…` : line1,
        line2: line2.length > 15 ? `${line2.slice(0, 14)}…` : line2,
      };
    });
  }, [topicBreakdown, isDark]);

  return (
    <AppShell
      title="Buyer Questions"
      subtitle="What real Indian shoppers are asking online — ranked by how often each question comes up"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Interactive "Customer Pain Bubble Map" */}
      {bubbleNodes.length > 0 && (
        <section className="border-b border-[var(--border-hairline)] pb-7">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                Customer Pain Bubble Map
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Bigger bubble = more shoppers asking · click any bubble to filter questions
              </p>
            </div>
            <div className="flex items-center gap-2">
              {themeFilter ? (
                <button
                  type="button"
                  onClick={() => setThemeFilter(null)}
                  className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-3 py-1 font-mono text-[10.5px] font-medium text-[var(--accent-spruce)]"
                >
                  All Topics · Reset ({themeFilter}) <X className="h-3 w-3" />
                </button>
              ) : (
                <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                  All Topics Active
                </span>
              )}
            </div>
          </div>

          <div className="w-full overflow-x-auto">
            <svg
              viewBox="0 0 820 264"
              className="mx-auto w-full min-w-[540px] max-w-[920px] h-auto"
              role="img"
              aria-label="Customer haircare topic bubble map"
            >
              {/* Faint editorial constellation hairlines */}
              {bubbleNodes.slice(1).map((node) => (
                <line
                  key={`link-${node.theme}`}
                  x1={bubbleNodes[0].cx}
                  y1={bubbleNodes[0].cy}
                  x2={node.cx}
                  y2={node.cy}
                  stroke={isDark ? "#1E3439" : "#E0DAD0"}
                  strokeWidth="1"
                  strokeDasharray="3 4"
                />
              ))}

              {bubbleNodes.map((node) => {
                const isSelected = themeFilter === node.theme;
                const isHovered = hoveredBubble === node.theme;
                const dimmed =
                  (hoveredBubble !== null && !isHovered) ||
                  (themeFilter !== null && !isSelected && hoveredBubble === null);
                return (
                  <g
                    key={node.theme}
                    onMouseEnter={() => setHoveredBubble(node.theme)}
                    onMouseLeave={() => setHoveredBubble(null)}
                    onClick={() =>
                      setThemeFilter((prev) => (prev === node.theme ? null : node.theme))
                    }
                    style={{
                      cursor: "pointer",
                      transformOrigin: `${node.cx}px ${node.cy}px`,
                      transform: isHovered || isSelected ? "scale(1.06)" : "scale(1)",
                      opacity: dimmed ? 0.34 : 1,
                      transition: "transform 220ms ease, opacity 220ms ease",
                    }}
                  >
                    <circle
                      cx={node.cx}
                      cy={node.cy}
                      r={node.r + (isSelected ? 5 : 0)}
                      fill="none"
                      stroke={node.color}
                      strokeOpacity={isSelected ? 0.55 : 0.18}
                      strokeWidth={isSelected ? 2 : 1}
                    />
                    <circle
                      cx={node.cx}
                      cy={node.cy}
                      r={node.r}
                      fill={node.color}
                      fillOpacity={isDark ? 0.86 : 0.9}
                    />
                    <text
                      x={node.cx}
                      y={node.cy - (node.line2 ? 12 : 4)}
                      textAnchor="middle"
                      fill={isDark ? "#081113" : "#FFFFFF"}
                      fontSize={node.r > 56 ? 11.5 : 10}
                      fontWeight="600"
                      style={{ fontFamily: "var(--font-sans)" }}
                    >
                      {node.line1}
                    </text>
                    {node.line2 && (
                      <text
                        x={node.cx}
                        y={node.cy + 2}
                        textAnchor="middle"
                        fill={isDark ? "#081113" : "#FFFFFF"}
                        fontSize={node.r > 56 ? 11 : 9.5}
                        fontWeight="500"
                        style={{ fontFamily: "var(--font-sans)" }}
                      >
                        {node.line2}
                      </text>
                    )}
                    <text
                      x={node.cx}
                      y={node.cy + (node.line2 ? 19 : 14)}
                      textAnchor="middle"
                      fill={isDark ? "#081113" : "#FFFFFF"}
                      fillOpacity={0.85}
                      fontSize="10.5"
                      fontWeight="600"
                      style={{ fontFamily: "var(--font-mono)" }}
                    >
                      {node.mentions} posts
                    </text>
                  </g>
                );
              })}
            </svg>
          </div>
        </section>
      )}

      {/* Search + Show Details Toggle */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-[var(--border-hairline)] pb-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search questions or topics…"
            className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-spruce)] focus:outline-none transition-colors"
          />
        </div>
        <div className="flex items-center gap-3 font-mono text-[11px] text-[var(--text-secondary)]">
          <span>
            <strong className="text-[var(--text-primary)] tabular-nums">{filtered.length}</strong>{" "}
            questions
          </span>
          <button
            type="button"
            onClick={() => setShowDetails((s) => !s)}
            className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 text-[10.5px] font-medium transition-colors ${
              showDetails
                ? "border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)]"
                : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            <SlidersHorizontal className="h-3 w-3" />
            {showDetails ? "Hide details" : "Show details"}
          </button>
        </div>
      </div>

      {/* Visual-First Question List (or raw table when Show details is toggled) */}
      <div>
        {loading && clusters.length === 0 ? (
          <div className="py-5 space-y-3">
            {Array.from({ length: 8 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : !showDetails ? (
          <div className="divide-y divide-[var(--border-hairline)]">
            {filtered.map((c) => {
              const dots = Math.max(
                1,
                Math.min(5, Math.round((c.mentions / maxClusterMentions) * 5))
              );
              const theme = deriveTheme(c);
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => openDrawer(c.id)}
                  className="group flex w-full flex-col sm:flex-row sm:items-center sm:justify-between gap-3 py-4 px-2 -mx-2 text-left hover:bg-[var(--bg-subtle-soft)] transition-colors"
                >
                  <div className="min-w-0 flex-1">
                    <p className="text-[14px] font-medium text-[var(--text-primary)] leading-snug line-clamp-1 group-hover:text-[var(--accent-spruce)] transition-colors">
                      {c.question}
                    </p>
                    <p className="mt-1 text-[11px] text-[var(--text-muted)]">
                      {theme} · {c.mentions} shopper posts
                    </p>
                  </div>

                  {/* 5-Dot Demand Strength Meter */}
                  <div className="flex items-center gap-3 shrink-0">
                    <div
                      className="flex items-center gap-1"
                      aria-label={`Demand strength ${dots} out of 5`}
                      title={`Demand ${dots}/5`}
                    >
                      {[1, 2, 3, 4, 5].map((step) => (
                        <span
                          key={step}
                          className={`h-2.5 w-2.5 rounded-full transition-colors ${
                            step <= dots
                              ? "bg-[var(--accent-spruce)]"
                              : "bg-[var(--border-hairline)]"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="font-mono text-[10.5px] text-[var(--text-muted)] w-20 text-right group-hover:text-[var(--accent-spruce)] transition-colors">
                      View posts →
                    </span>
                  </div>
                </button>
              );
            })}
            {filtered.length === 0 && (
              <p className="py-10 text-center text-xs text-[var(--text-muted)]">
                No questions match your filters.
              </p>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-hairline)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                <tr>
                  <th className="px-4 py-3 font-medium">
                    <button
                      onClick={() => toggleSort("group_id")}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                    >
                      # <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Canonical Buyer Question</th>
                  <th className="px-3 py-3 font-medium text-right">
                    <button
                      onClick={() => toggleSort("mentions")}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                    >
                      Mentions <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-medium text-right">
                    <button
                      onClick={() => toggleSort("demand_score")}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                    >
                      Demand <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-medium text-right">
                    <button
                      onClick={() => toggleSort("latest_date")}
                      className="inline-flex items-center gap-1 hover:text-[var(--text-primary)]"
                    >
                      Latest <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Sources</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-hairline)]">
                {filtered.map((c, idx) => (
                  <tr
                    key={c.id}
                    onClick={() => openDrawer(c.id)}
                    className="group cursor-pointer hover:bg-[var(--bg-subtle-soft)] transition-colors"
                  >
                    <td className="px-4 py-3.5 font-mono text-[var(--text-muted)] tabular-nums">
                      {c.group_id ?? idx + 1}
                    </td>
                    <td className="px-4 py-3.5 max-w-md">
                      <p className="font-medium text-[var(--text-primary)] leading-snug group-hover:text-[var(--accent-spruce)] transition-colors">
                        {c.question}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {c.label && (
                          <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-spruce)]">
                            {c.label}
                          </span>
                        )}
                        {c.subreddits.slice(0, 3).map((sub) => (
                          <span
                            key={sub}
                            className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle-soft)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                          >
                            r/{sub}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                      {c.mentions}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono font-medium text-[var(--accent-spruce)] tabular-nums">
                      {c.demand_score !== null ? c.demand_score.toFixed(1) : "—"}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-[var(--text-secondary)] whitespace-nowrap tabular-nums">
                      {c.latest_date || "—"}
                    </td>
                    <td className="px-4 py-3.5" onClick={(e) => e.stopPropagation()}>
                      <div className="flex flex-wrap gap-1.5">
                        {c.example_urls.slice(0, 2).map((u, ui) => (
                          <a
                            key={u}
                            href={u}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)] hover:border-[var(--accent-spruce)] hover:text-[var(--accent-spruce)] transition-colors"
                          >
                            Thread {ui + 1}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Elevated Slide-Over Evidence Drawer */}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/45"
            onClick={() => setSelectedId(null)}
          />
          <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[var(--border-hairline)] bg-[var(--bg-canvas)] shadow-2xl">
            <div className="flex items-start justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] p-5 gap-4">
              <div className="min-w-0">
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--accent-spruce)]">
                  Real Customer Posts
                </p>
                <h2 className="mt-1 font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)] leading-snug">
                  {detail?.question || "Loading question…"}
                </h2>
              </div>
              <button
                onClick={() => setSelectedId(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
                aria-label="Close drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-4">
              {detailLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-24 w-full" />
                ))
              ) : detailError ? (
                <ErrorState
                  message={detailError}
                  onRetry={() => openDrawer(selectedId)}
                />
              ) : detail ? (
                <>
                  <div className="flex flex-wrap gap-2 pb-2 font-mono text-[10.5px]">
                    <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 text-[var(--accent-spruce)] tabular-nums">
                      {detail.members.length} linked threads
                    </span>
                    <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)] tabular-nums">
                      Recency {detail.recency_score}/100
                    </span>
                    {detail.latest_date && (
                      <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-muted)] tabular-nums">
                        Latest {detail.latest_date}
                      </span>
                    )}
                  </div>

                  {detail.members.map((m) => (
                    <div
                      key={m.source_post_id}
                      className="border-b border-[var(--border-hairline)] pb-4 last:border-b-0"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px]">
                        <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 font-mono text-[var(--accent-spruce)]">
                          r/{m.subreddit || "reddit"}
                        </span>
                        <div className="flex items-center gap-3 font-mono text-[var(--text-muted)] tabular-nums">
                          {typeof m.score === "number" && (
                            <span className="inline-flex items-center gap-1">
                              <ThumbsUp className="h-3 w-3" /> {m.score}
                            </span>
                          )}
                          {typeof m.num_comments === "number" && (
                            <span className="inline-flex items-center gap-1">
                              <MessageCircle className="h-3 w-3" /> {m.num_comments}
                            </span>
                          )}
                          {m.posted_at && (
                            <span className="inline-flex items-center gap-1">
                              <Calendar className="h-3 w-3" />
                              {formatDateTime(m.posted_at).split(",")[0]}
                            </span>
                          )}
                        </div>
                      </div>

                      <p className="mt-2.5 text-[13px] font-medium text-[var(--text-primary)] leading-relaxed">
                        {m.title || m.question_text}
                      </p>

                      {m.snippet && (
                        <p className="mt-1.5 text-xs text-[var(--text-secondary)] leading-relaxed">
                          {m.snippet}
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-between pt-1">
                        <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          Match {m.similarity_score}%
                        </span>
                        <a
                          href={m.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-mono text-[11px] font-medium text-[var(--accent-spruce)] hover:underline underline-offset-4"
                        >
                          Open Thread <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>
                  ))}
                </>
              ) : null}
            </div>
          </aside>
        </div>
      )}
    </AppShell>
  );
}
