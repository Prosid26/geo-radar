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
} from "lucide-react";
import { AppShell } from "@/components/dashboard/app-shell";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import {
  api,
  formatDateTime,
  peekApiCache,
  QuestionClusterDetail,
  QuestionClusterItem,
} from "@/lib/api";

type SortKey = "group_id" | "mentions" | "demand_score" | "latest_date";

export default function BuyerQuestionsPage() {
  const cachedClusters = peekApiCache<QuestionClusterItem[]>("/api/questions?limit=100");
  const [clusters, setClusters] = React.useState<QuestionClusterItem[]>(
    cachedClusters ?? []
  );
  const [loading, setLoading] = React.useState(!cachedClusters);
  const [error, setError] = React.useState<string | null>(null);
  const [query, setQuery] = React.useState("");
  const [sortKey, setSortKey] = React.useState<SortKey>("mentions");
  const [sortDir, setSortDir] = React.useState<"asc" | "desc">("desc");

  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [detail, setDetail] = React.useState<QuestionClusterDetail | null>(null);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [detailError, setDetailError] = React.useState<string | null>(null);

  const loadData = React.useCallback(async () => {
    if (!peekApiCache("/api/questions?limit=100")) setLoading(true);
    setError(null);
    try {
      const data = await api.questions(100);
      setClusters(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load buyer questions");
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
    const cached = peekApiCache<QuestionClusterDetail>(`/api/questions/${id}`);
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

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    const rows = q
      ? clusters.filter(
          (c) =>
            c.question.toLowerCase().includes(q) ||
            (c.label || "").toLowerCase().includes(q) ||
            c.subreddits.some((s) => s.toLowerCase().includes(q))
        )
      : clusters;

    return [...rows].sort((a, b) => {
      const mult = sortDir === "asc" ? 1 : -1;
      if (sortKey === "latest_date") {
        return (a.latest_date || "").localeCompare(b.latest_date || "") * mult;
      }
      const av = (a[sortKey] ?? 0) as number;
      const bv = (b[sortKey] ?? 0) as number;
      return (av - bv) * mult;
    });
  }, [clusters, query, sortKey, sortDir]);

  return (
    <AppShell
      title="Buyer Questions"
      subtitle="30 canonical question clusters synthesized from real Indian & global haircare Reddit threads"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Search & Filter Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-xl border border-[#27272A] bg-[#111114] p-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search questions, topics, or subreddits..."
            className="w-full rounded-lg border border-[#27272A] bg-[#09090B] py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-violet-500 focus:outline-none"
          />
        </div>
        <div className="flex items-center gap-2 text-xs text-zinc-400">
          <span>
            Showing <strong className="text-zinc-100 font-mono">{filtered.length}</strong> of{" "}
            <strong className="text-zinc-100 font-mono">{clusters.length}</strong> groups
          </span>
          <span className="text-zinc-600">•</span>
          <span className="text-[11px] text-zinc-500">Click any row to inspect threads</span>
        </div>
      </div>

      {/* Questions Table */}
      <div className="rounded-xl border border-[#27272A] bg-[#111114] overflow-hidden">
        {loading && clusters.length === 0 ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[#27272A] bg-zinc-900/60 text-[11px] uppercase tracking-wider text-zinc-500">
                <tr>
                  <th className="px-4 py-3 font-medium">
                    <button
                      onClick={() => toggleSort("group_id")}
                      className="inline-flex items-center gap-1 hover:text-zinc-200"
                    >
                      # <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Canonical Buyer Question</th>
                  <th className="px-3 py-3 font-medium text-right">
                    <button
                      onClick={() => toggleSort("mentions")}
                      className="inline-flex items-center gap-1 hover:text-zinc-200"
                    >
                      Mentions <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-medium text-right">
                    <button
                      onClick={() => toggleSort("demand_score")}
                      className="inline-flex items-center gap-1 hover:text-zinc-200"
                    >
                      Demand <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3 font-medium text-right">
                    <button
                      onClick={() => toggleSort("latest_date")}
                      className="inline-flex items-center gap-1 hover:text-zinc-200"
                    >
                      Latest <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 font-medium">Example Threads</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#27272A]">
                {filtered.map((c, idx) => (
                  <tr
                    key={c.id}
                    onClick={() => openDrawer(c.id)}
                    className="cursor-pointer hover:bg-violet-500/5 transition-colors"
                  >
                    <td className="px-4 py-3.5 font-mono text-zinc-500">
                      {c.group_id ?? idx + 1}
                    </td>
                    <td className="px-4 py-3.5 max-w-md">
                      <p className="font-medium text-zinc-100 leading-snug">
                        {c.question}
                      </p>
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                        {c.label && (
                          <span className="rounded-md border border-violet-500/30 bg-violet-500/10 px-1.5 py-0.5 text-[10px] font-medium text-violet-300">
                            {c.label}
                          </span>
                        )}
                        {c.subreddits.slice(0, 3).map((sub) => (
                          <span
                            key={sub}
                            className="rounded-md border border-[#27272A] bg-zinc-900 px-1.5 py-0.5 text-[10px] font-mono text-zinc-400"
                          >
                            r/{sub}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono font-semibold text-zinc-200">
                      {c.mentions}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-emerald-300">
                      {c.demand_score !== null ? c.demand_score.toFixed(1) : "—"}
                    </td>
                    <td className="px-3 py-3.5 text-right font-mono text-zinc-400 whitespace-nowrap">
                      {c.latest_date || "—"}
                    </td>
                    <td
                      className="px-4 py-3.5"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="flex flex-wrap gap-1.5">
                        {c.example_urls.slice(0, 2).map((u, ui) => (
                          <a
                            key={u}
                            href={u}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md border border-[#27272A] bg-zinc-900 px-2 py-0.5 text-[10px] text-zinc-300 hover:border-violet-500/50 hover:text-violet-200 transition-colors"
                          >
                            Thread {ui + 1}
                            <ExternalLink className="h-2.5 w-2.5" />
                          </a>
                        ))}
                      </div>
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={6}
                      className="px-4 py-10 text-center text-zinc-500"
                    >
                      No question groups match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Slide-Over Thread Drawer */}
      {selectedId && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
            onClick={() => setSelectedId(null)}
          />
          <aside className="relative z-10 flex h-full w-full max-w-xl flex-col border-l border-[#27272A] bg-[#0D0D10] shadow-2xl">
            <div className="flex items-start justify-between border-b border-[#27272A] p-5 gap-4">
              <div className="min-w-0">
                <p className="text-[11px] font-mono uppercase tracking-wider text-violet-400">
                  Cluster Evidence Threads
                </p>
                <h2 className="mt-1 text-base font-semibold text-zinc-100 leading-snug">
                  {detail?.question || "Loading question..."}
                </h2>
              </div>
              <button
                onClick={() => setSelectedId(null)}
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#27272A] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
                aria-label="Close drawer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {detailLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-24 w-full rounded-xl" />
                ))
              ) : detailError ? (
                <ErrorState
                  message={detailError}
                  onRetry={() => openDrawer(selectedId)}
                />
              ) : detail ? (
                <>
                  <div className="flex flex-wrap gap-2 pb-2 text-[11px]">
                    <span className="rounded-full border border-violet-500/30 bg-violet-500/10 px-2.5 py-0.5 font-mono text-violet-300">
                      {detail.members.length} linked threads
                    </span>
                    <span className="rounded-full border border-[#27272A] bg-zinc-900 px-2.5 py-0.5 font-mono text-zinc-300">
                      Recency: {detail.recency_score}/100
                    </span>
                    {detail.latest_date && (
                      <span className="rounded-full border border-[#27272A] bg-zinc-900 px-2.5 py-0.5 font-mono text-zinc-300">
                        Latest: {detail.latest_date}
                      </span>
                    )}
                  </div>

                  {detail.members.map((m) => (
                    <div
                      key={m.source_post_id}
                      className="rounded-xl border border-[#27272A] bg-[#111114] p-4 hover:border-zinc-700 transition-colors"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className="rounded-md border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 font-mono text-emerald-300">
                          r/{m.subreddit || "reddit"}
                        </span>
                        <div className="flex items-center gap-3 text-zinc-500 font-mono">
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

                      <p className="mt-2 text-xs font-medium text-zinc-100 leading-relaxed">
                        {m.title || m.question_text}
                      </p>

                      {m.snippet && (
                        <p className="mt-1.5 text-[11px] text-zinc-400 leading-relaxed">
                          {m.snippet}
                        </p>
                      )}

                      <div className="mt-3 flex items-center justify-between">
                        <span className="text-[10px] font-mono text-zinc-500">
                          Similarity: {m.similarity_score}%
                        </span>
                        <a
                          href={m.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-[11px] font-medium text-violet-400 hover:text-violet-300"
                        >
                          Open on Reddit <ExternalLink className="h-3 w-3" />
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

