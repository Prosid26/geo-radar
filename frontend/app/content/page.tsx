"use client";

import * as React from "react";
import { useSearchParams } from "next/navigation";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  ResponsiveContainer,
  ScatterChart,
  Scatter,
  XAxis,
  YAxis,
  ZAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Cell,
} from "recharts";
import {
  ShieldCheck,
  ShieldAlert,
  Copy,
  Check,
  Download,
  ExternalLink,
  FileText,
} from "lucide-react";
import { AppShell } from "@/components/dashboard/app-shell";
import { ChartTooltip } from "@/components/ui/chart-tooltip";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { useTheme } from "@/components/ui/theme-provider";
import {
  api,
  ContentDraftDetail,
  ContentDraftItem,
  OpportunityItem,
  peekApiCache,
  readSwrCache,
} from "@/lib/api";

const DRAFT_LABELS: Record<string, string> = {
  faq: "GEO FAQ + JSON-LD",
  blog: "Educational Blog",
  comparison: "Buyer's Guide",
};

function ContentComplianceInner() {
  const searchParams = useSearchParams();
  const clusterParam = searchParams.get("cluster");
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const cachedOpps = peekApiCache<OpportunityItem[]>("/api/opportunities?limit=15");
  const cachedDrafts = peekApiCache<ContentDraftItem[]>("/api/content");
  const firstDraftId = cachedDrafts && cachedDrafts.length > 0 ? cachedDrafts[0].id : null;
  const cachedFirstDetail = firstDraftId
    ? peekApiCache<ContentDraftDetail>(`/api/content/${firstDraftId}`)
    : null;

  const [opps, setOpps] = React.useState<OpportunityItem[]>(cachedOpps ?? []);
  const [drafts, setDrafts] = React.useState<ContentDraftItem[]>(cachedDrafts ?? []);
  const [selectedId, setSelectedId] = React.useState<string | null>(firstDraftId);
  const [selectedDetail, setSelectedDetail] =
    React.useState<ContentDraftDetail | null>(cachedFirstDetail);
  const [detailLoading, setDetailLoading] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const [loading, setLoading] = React.useState(!(cachedOpps && cachedDrafts));
  const [error, setError] = React.useState<string | null>(null);

  const selectDraft = React.useCallback(async (id: string) => {
    setSelectedId(id);
    const cached = readSwrCache<ContentDraftDetail>(`/api/content/${id}`);
    if (cached) {
      setSelectedDetail(cached);
      setDetailLoading(false);
      return;
    }
    setDetailLoading(true);
    try {
      const d = await api.contentDetail(id);
      setSelectedDetail(d);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load draft");
    } finally {
      setDetailLoading(false);
    }
  }, []);

  const loadData = React.useCallback(async () => {
    const swrOpps = readSwrCache<OpportunityItem[]>("/api/opportunities?limit=15");
    const swrDrafts = readSwrCache<ContentDraftItem[]>("/api/content");
    if (swrOpps) setOpps(swrOpps);
    if (swrDrafts) setDrafts(swrDrafts);

    const hasAll = Boolean(swrOpps && swrDrafts);
    if (!hasAll) setLoading(true);
    setError(null);
    try {
      const [op, dr] = await Promise.all([
        api.opportunities(15),
        api.contentList(),
      ]);
      setOpps(op);
      setDrafts(dr);
      if (dr.length > 0) {
        const matched = clusterParam
          ? dr.find((d) => d.cluster_id === clusterParam)
          : undefined;
        await selectDraft((matched ?? dr[0]).id);
      }
    } catch (e) {
      if (!hasAll) {
        setError(e instanceof Error ? e.message : "Failed to load content studio");
      }
    } finally {
      setLoading(false);
    }
  }, [selectDraft, clusterParam]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  // React to deep-link `?cluster=<id>` changes when drafts are already loaded
  React.useEffect(() => {
    if (!clusterParam || drafts.length === 0) return;
    const matched = drafts.find((d) => d.cluster_id === clusterParam);
    if (matched && matched.id !== selectedId) {
      void selectDraft(matched.id);
    }
  }, [clusterParam, drafts, selectedId, selectDraft]);

  const scatterData = React.useMemo(
    () =>
      opps.map((o) => {
        const matchingDraft = drafts.find((d) => d.cluster_id === o.cluster_id);
        return {
          clusterId: o.cluster_id,
          draftId: matchingDraft?.id ?? null,
          name: o.cluster_label || o.canonical_question.slice(0, 40),
          demand: o.reddit_mentions,
          gap: Math.round(o.gap_score * 100),
          score: o.opportunity_score,
          hasDraft: Boolean(matchingDraft),
        };
      }),
    [opps, drafts]
  );

  const demandMedian = React.useMemo(() => {
    if (scatterData.length === 0) return 10;
    const sorted = [...scatterData].map((d) => d.demand).sort((a, b) => a - b);
    return sorted[Math.floor(sorted.length / 2)] || 10;
  }, [scatterData]);

  const handleCopy = async () => {
    if (!selectedDetail) return;
    await navigator.clipboard.writeText(selectedDetail.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleDownload = () => {
    if (!selectedDetail) return;
    const filename =
      (selectedDetail.metadata?.filename as string) ||
      `${selectedDetail.draft_type}_draft.md`;
    const blob = new Blob([selectedDetail.content], {
      type: "text/markdown;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const regexCheck = selectedDetail?.compliance_checks.find(
    (c) => c.check_type === "medical_claims_regex"
  );
  const llmCheck = selectedDetail?.compliance_checks.find(
    (c) => c.check_type === "cosmetic_safety_llm"
  );
  const totalViolations =
    (regexCheck?.violations?.length ?? 0) + (llmCheck?.violations?.length ?? 0);
  const exampleUrls = (selectedDetail?.metadata?.example_urls as string[]) || [];
  const wordCount = selectedDetail?.content
    ? selectedDetail.content.trim().split(/\s+/).filter(Boolean).length
    : 0;
  const matchedOpp = selectedDetail?.cluster_id
    ? opps.find((o) => o.cluster_id === selectedDetail.cluster_id)
    : undefined;
  const bothPassed = Boolean(regexCheck?.passed && llmCheck?.passed);

  return (
    <AppShell
      title="Content & Compliance"
      subtitle="Opportunity gap matrix, editorial Markdown drafts, and 2-layer medical claims audit"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Open Hairline Split: Quadrant Opportunity Matrix + Manuscript List */}
      <section className="grid gap-8 border-b border-[var(--border-hairline)] pb-8 lg:grid-cols-5 lg:gap-0 lg:divide-x divide-[var(--border-hairline)]">
        <div className="lg:col-span-3 lg:pr-8">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
            <div>
              <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
                Opportunity Matrix
              </h2>
              <p className="text-xs text-[var(--text-muted)]">
                Demand mentions (X) vs Pilgrim SoV Gap % (Y) · teal dots open their matching draft
              </p>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-terracotta)]">
              Upper-Right = High Priority
            </span>
          </div>
          {loading && scatterData.length === 0 ? (
            <Skeleton className="h-[280px] w-full" />
          ) : (
            <>
              {/* Mobile (< md): Ranked Priority List (tap to open matching draft) */}
              <div className="md:hidden divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
                {scatterData.slice(0, 6).map((item, idx) => (
                  <button
                    key={`mob-opp-${item.clusterId}`}
                    type="button"
                    disabled={!item.draftId}
                    onClick={() => {
                      if (item.draftId) void selectDraft(item.draftId);
                    }}
                    className={`flex min-h-[48px] w-full items-center justify-between gap-3 py-3.5 px-2 text-left transition-colors ${
                      item.draftId && item.draftId === selectedId
                        ? "bg-[var(--accent-spruce-tint)]"
                        : item.hasDraft
                        ? "hover:bg-[var(--bg-subtle-soft)]"
                        : "opacity-75"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-[13px] font-medium text-[var(--text-primary)] truncate">
                        <span className="mr-1.5 font-mono text-[10px] text-[var(--text-muted)]">
                          0{idx + 1}
                        </span>
                        {item.name}
                      </p>
                      <p className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                        {item.demand} mentions · {item.gap}% gap
                        {item.hasDraft ? " · Draft ready" : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-mono text-[11px] font-semibold text-[var(--accent-spruce)] tabular-nums">
                      {item.score.toFixed(1)}
                    </span>
                  </button>
                ))}
              </div>

              {/* Desktop (md+): Quadrant Opportunity Matrix Scatter Chart */}
              <div className="hidden md:block h-[280px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 18, right: 20, left: -10, bottom: 12 }}>
                  <CartesianGrid
                    stroke={isDark ? "#1E3439" : "#E6E0D6"}
                    strokeDasharray="3 3"
                  />
                  <XAxis
                    type="number"
                    dataKey="demand"
                    name="Mentions"
                    stroke={isDark ? "#9DB3B6" : "#475B5E"}
                    fontSize={10.5}
                    axisLine={{ stroke: isDark ? "#1E3439" : "#E0DAD0" }}
                    tickLine={false}
                    fontFamily="var(--font-mono)"
                  />
                  <YAxis
                    type="number"
                    dataKey="gap"
                    name="SoV Gap"
                    unit="%"
                    domain={[0, 108]}
                    stroke={isDark ? "#9DB3B6" : "#475B5E"}
                    fontSize={10.5}
                    axisLine={false}
                    tickLine={false}
                    fontFamily="var(--font-mono)"
                  />
                  <ZAxis type="number" dataKey="demand" range={[70, 320]} name="Volume" />
                  <ReferenceLine
                    x={demandMedian}
                    stroke={isDark ? "#2C4A50" : "#C9C1B4"}
                    strokeDasharray="4 4"
                  />
                  <ReferenceLine
                    y={70}
                    stroke={isDark ? "#E87A68" : "#CE5A48"}
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                    label={{
                      value: "High Priority →",
                      position: "insideTopRight",
                      fill: isDark ? "#E87A68" : "#CE5A48",
                      fontSize: 10,
                      fontFamily: "var(--font-mono)",
                    }}
                  />
                  <Tooltip
                    cursor={{
                      strokeDasharray: "3 3",
                      stroke: isDark ? "#2C4A50" : "#C9C1B4",
                    }}
                    content={
                      <ChartTooltip
                        labelFormatter={(_, payload) =>
                          String(payload[0]?.payload?.name || "Opportunity")
                        }
                        valueFormatter={(v, name) =>
                          name === "SoV Gap" ? `${v}%` : `${v}`
                        }
                        metaFormatter={(p) =>
                          `Score ${Number(p.score ?? 0).toFixed(1)}${
                            p.hasDraft ? " · click dot to open draft" : ""
                          }`
                        }
                      />
                    }
                  />
                  <Scatter
                    data={scatterData}
                    onClick={(point: { payload?: { draftId?: string | null } }) => {
                      const dId = point?.payload?.draftId;
                      if (dId) void selectDraft(dId);
                    }}
                    style={{ cursor: "pointer" }}
                  >
                    {scatterData.map((entry) => {
                      const isSelected = Boolean(
                        entry.draftId && entry.draftId === selectedId
                      );
                      return (
                        <Cell
                          key={entry.clusterId}
                          fill={
                            isSelected || entry.hasDraft
                              ? isDark
                                ? "#26C6C1"
                                : "#00767A"
                              : isDark
                              ? "#E87A68"
                              : "#CE5A48"
                          }
                          fillOpacity={isSelected ? 1 : entry.hasDraft ? 0.92 : 0.78}
                          stroke={isSelected ? (isDark ? "#F1F6F5" : "#0E2023") : "none"}
                          strokeWidth={isSelected ? 2 : 0}
                        />
                      );
                    })}
                  </Scatter>
                </ScatterChart>
              </ResponsiveContainer>
            </div>
            </>
          )}
        </div>

        <div className="lg:col-span-2 lg:pl-8">
          <div className="border-b border-[var(--border-hairline)] pb-4">
            <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
              Publish-Ready Drafts ({drafts.length})
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Select a manuscript to read &amp; audit
            </p>
          </div>
          <div className="flex gap-2 overflow-x-auto py-3 lg:py-0 lg:block lg:overflow-visible lg:divide-y lg:divide-[var(--border-hairline)]">
            {loading && drafts.length === 0 ? (
              <div className="py-4 space-y-3 w-full">
                {Array.from({ length: 3 }).map((_, i) => (
                  <Skeleton key={i} className="h-16 w-full" />
                ))}
              </div>
            ) : (
              drafts.map((d) => {
                const active = d.id === selectedId;
                const passed = d.compliance_status === "passed";
                return (
                  <button
                    key={d.id}
                    onClick={() => selectDraft(d.id)}
                    className={`shrink-0 w-[230px] sm:w-[260px] lg:w-full rounded-md lg:rounded-none border lg:border-0 px-3 py-3 lg:py-4 text-left transition-colors ${
                      active
                        ? "border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] lg:border-l-2 lg:border-l-[var(--accent-spruce)]"
                        : "border-[var(--border-hairline)] bg-[var(--bg-surface)] lg:bg-transparent hover:bg-[var(--bg-subtle-soft)] lg:border-l-2 lg:border-l-transparent"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--accent-spruce)]">
                        <FileText className="h-3 w-3" />
                        {DRAFT_LABELS[d.draft_type] || d.draft_type}
                      </span>
                      <span
                        className={
                          passed
                            ? "inline-flex items-center gap-1 rounded border border-[var(--accent-spruce-border)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-spruce)]"
                            : "inline-flex items-center gap-1 rounded border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-1.5 py-0.5 font-mono text-[10px] font-medium text-[var(--accent-terracotta)]"
                        }
                      >
                        {passed ? (
                          <ShieldCheck className="h-2.5 w-2.5" />
                        ) : (
                          <ShieldAlert className="h-2.5 w-2.5" />
                        )}
                        {passed ? "Passed" : "Flagged"}
                      </span>
                    </div>
                    <p className="mt-1.5 text-[13px] font-medium text-[var(--text-primary)] line-clamp-2 leading-snug">
                      {d.title}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </section>

      {/* Open Editorial Manuscript Canvas */}
      {selectedId && (
        <section>
          {/* Visual Compliance Shield: Animated Seal + Redline Before/After + Glance Actions */}
          <div className="sticky top-14 z-20 border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-5">
            <div className="grid gap-6 lg:grid-cols-12 items-center">
              {/* Left: Circular SVG 100% Verified Seal */}
              <div className="lg:col-span-3 flex items-center gap-3.5">
                <div className="relative h-16 w-16 shrink-0">
                  <svg viewBox="0 0 64 64" className="h-full w-full" aria-hidden="true">
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke={isDark ? "#1E3439" : "#E0DAD0"}
                      strokeWidth="4"
                    />
                    <circle
                      cx="32"
                      cy="32"
                      r="26"
                      fill="none"
                      stroke={
                        bothPassed
                          ? isDark
                            ? "#26C6C1"
                            : "#00767A"
                          : isDark
                          ? "#E8AC54"
                          : "#C5832B"
                      }
                      strokeWidth="4"
                      strokeLinecap="round"
                      transform="rotate(-90 32 32)"
                      className="seal-ring"
                    />
                    {bothPassed ? (
                      <path
                        d="M22 33L29 40L43 25"
                        fill="none"
                        stroke={isDark ? "#26C6C1" : "#00767A"}
                        strokeWidth="4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                    ) : (
                      <path
                        d="M32 22V34M32 41V42"
                        fill="none"
                        stroke={isDark ? "#E8AC54" : "#C5832B"}
                        strokeWidth="4"
                        strokeLinecap="round"
                      />
                    )}
                  </svg>
                </div>
                <div className="min-w-0">
                  <p className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--accent-spruce)]">
                    {bothPassed ? "100% Verified" : "In Review"}
                  </p>
                  <p className="font-display text-lg font-medium leading-tight text-[var(--text-primary)]">
                    {bothPassed ? "Safe to Publish" : "Needs Review"}
                  </p>
                  <p className="mt-0.5 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
                    {totalViolations} issues found
                  </p>
                </div>
              </div>

              {/* Middle: 2 Visual Check Columns with Redline Before/After */}
              <div className="lg:col-span-6 grid gap-3 sm:grid-cols-2 lg:border-x lg:border-[var(--border-hairline)] lg:px-6">
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[var(--accent-spruce)]">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Banned Medical Claims: {regexCheck?.violations?.length ?? 0} Found</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                    <span className="line-through text-[var(--accent-terracotta)]">&ldquo;cures baldness&rdquo;</span>
                    {" → "}
                    <span className="font-medium text-[var(--accent-spruce)]">&ldquo;supports hair density&rdquo;</span>
                  </p>
                </div>

                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 font-mono text-[10.5px] font-semibold text-[var(--accent-spruce)]">
                    <Check className="h-3.5 w-3.5" />
                    <span>Clinical Tone Audit: {llmCheck?.passed ? "Passed" : "Pending"}</span>
                  </div>
                  <p className="text-[11px] text-[var(--text-secondary)] leading-relaxed">
                    <span className="line-through text-[var(--accent-terracotta)]">&ldquo;regrows hair&rdquo;</span>
                    {" → "}
                    <span className="font-medium text-[var(--accent-spruce)]">&ldquo;helps nourish scalp&rdquo;</span>
                  </p>
                </div>
              </div>

              {/* Right: Compact Glance Pills + Copy / Download */}
              <div className="lg:col-span-3 flex flex-col gap-2.5 lg:items-end">
                <div className="flex flex-wrap items-center gap-1.5 font-mono text-[10px]">
                  <span className="rounded border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-2 py-0.5 text-[var(--accent-terracotta)]">
                    {matchedOpp && matchedOpp.opportunity_score >= 60 ? "High Priority" : "Top Gap"}
                  </span>
                  <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle-soft)] px-2 py-0.5 text-[var(--text-secondary)] tabular-nums">
                    {wordCount > 0 ? `${wordCount.toLocaleString()} words` : "—"}
                  </span>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    onClick={handleCopy}
                    disabled={!selectedDetail}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--text-primary)] disabled:opacity-50 transition-colors"
                  >
                    {copied ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-[var(--accent-spruce)]" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </>
                    )}
                  </button>
                  <button
                    onClick={handleDownload}
                    disabled={!selectedDetail}
                    className="inline-flex items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-primary-text)] hover:opacity-90 disabled:opacity-50 transition-opacity"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download .md
                  </button>
                </div>
              </div>
            </div>
          </div>

          {selectedDetail?.target_url && (
            <div className="mx-auto max-w-[780px] pt-6">
              <a
                href={selectedDetail.target_url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 font-mono text-[10.5px] text-[var(--accent-spruce)] hover:underline underline-offset-4"
              >
                Product link: {selectedDetail.target_url}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}

          <div className="mx-auto max-w-[780px] py-8 lg:py-12 overflow-x-auto break-words">
            {detailLoading || !selectedDetail ? (
              <div className="space-y-3">
                <Skeleton className="h-8 w-3/4" />
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-32 w-full" />
              </div>
            ) : (
              <>
                <article className="markdown-body">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>
                    {selectedDetail.content}
                  </ReactMarkdown>
                </article>

                {exampleUrls.length > 0 && (
                  <div className="mt-10 border-t border-[var(--border-hairline)] pt-6">
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[var(--text-muted)] mb-3">
                      Source Reddit Threads Grounding This Draft
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {exampleUrls.map((u, idx) => (
                        <a
                          key={u}
                          href={u}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle-soft)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent-spruce)] hover:text-[var(--accent-spruce)] transition-colors"
                        >
                          Reddit Thread {idx + 1}
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      )}
    </AppShell>
  );
}

export default function ContentCompliancePage() {
  return (
    <React.Suspense
      fallback={
        <div className="min-h-screen bg-[var(--bg-canvas)] p-8">
          <Skeleton className="h-10 w-64 mb-6" />
          <Skeleton className="h-[280px] w-full" />
        </div>
      }
    >
      <ContentComplianceInner />
    </React.Suspense>
  );
}
