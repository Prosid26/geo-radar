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
      subtitle="30 canonical question clusters synthesized from real haircare Reddit threads"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      <div className="apothecary-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 rounded-lg p-4">
        <div className="relative flex-1 max-w-md">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search questions, topics, or subreddits…"
            className="w-full rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] py-2 pl-9 pr-3 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent-spruce)] focus:bg-[var(--bg-surface)] focus:outline-none transition-colors"
          />
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px] text-[var(--text-secondary)]">
          <span>
            <strong className="text-[var(--text-primary)] tabular-nums">{filtered.length}</strong> /{" "}
            <strong className="text-[var(--text-primary)] tabular-nums">{clusters.length}</strong> groups
          </span>
          <span className="text-[var(--border-hairline)]">|</span>
          <span className="text-[var(--text-muted)]">Select a row to inspect threads</span>
        </div>
      </div>

      <div className="apothecary-card rounded-lg overflow-hidden">
        {loading && clusters.length === 0 ? (
          <div className="p-5 space-y-3">
            {Array.from({ length: 10 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full" />
            ))}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--border-hairline)] bg-[var(--bg-subtle)] font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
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
                    className="group cursor-pointer hover:bg-[var(--bg-subtle)] transition-colors"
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
                            className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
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
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-[var(--text-muted)]">
                      No question groups match your search.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </div>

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
                  Source Evidence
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

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {detailLoading ? (
                Array.from({ length: 5 }).map((_, i) => (
                  <Skeleton key={i} className="h-24 w-full rounded-lg" />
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
                      className="apothecary-card rounded-lg p-4 hover:border-[var(--border-hover)] transition-colors"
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

                      <div className="mt-3 flex items-center justify-between border-t border-[var(--border-hairline)] pt-2.5">
                        <span className="font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                          Similarity {m.similarity_score}%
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
