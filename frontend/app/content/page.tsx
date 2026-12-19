"use client";

import * as React from "react";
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
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState } from "@/components/ui/error-state";
import { useTheme } from "@/components/ui/theme-provider";
import {
  api,
  ContentDraftDetail,
  ContentDraftItem,
  OpportunityItem,
  peekApiCache,
} from "@/lib/api";

const DRAFT_LABELS: Record<string, string> = {
  faq: "GEO FAQ + JSON-LD",
  blog: "Educational Blog",
  comparison: "Buyer's Guide",
};

export default function ContentCompliancePage() {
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
    const cached = peekApiCache<ContentDraftDetail>(`/api/content/${id}`);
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
    const hasAll = Boolean(
      peekApiCache("/api/opportunities?limit=15") && peekApiCache("/api/content")
    );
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
        await selectDraft(dr[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load content studio");
    } finally {
      setLoading(false);
    }
  }, [selectDraft]);

  React.useEffect(() => {
    loadData();
  }, [loadData]);

  const scatterData = React.useMemo(
    () =>
      opps.map((o) => ({
        name: o.cluster_label || o.canonical_question.slice(0, 35),
        demand: o.reddit_mentions,
        gap: Math.round(o.gap_score * 100),
        score: o.opportunity_score,
      })),
    [opps]
  );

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

  return (
    <AppShell
      title="Content & Compliance"
      subtitle="Opportunity gap matrix, editorial Markdown drafts, and 2-layer medical claims audit"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3 apothecary-card rounded-lg p-5 lg:p-6">
          <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
            Opportunity Matrix
          </h2>
          <p className="text-xs text-[var(--text-muted)] mb-4">
            Reddit demand mentions (X) vs Pilgrim SoV Gap % (Y) — upper-right indicates highest priority
          </p>
          {loading && scatterData.length === 0 ? (
            <Skeleton className="h-[250px] w-full" />
          ) : (
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, left: -10, bottom: 10 }}>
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
                    domain={[0, 105]}
                    stroke={isDark ? "#9DB3B6" : "#475B5E"}
                    fontSize={10.5}
                    axisLine={false}
                    tickLine={false}
                    fontFamily="var(--font-mono)"
                  />
                  <ZAxis type="number" dataKey="score" range={[70, 260]} name="Score" />
                  <Tooltip
                    cursor={{
                      strokeDasharray: "3 3",
                      stroke: isDark ? "#2C4A50" : "#C9C1B4",
                    }}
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
                    formatter={(value: number, name: string) => [
                      name === "SoV Gap" ? `${value}%` : value,
                      name,
                    ]}
                    labelFormatter={() => "Opportunity"}
                  />
                  <Scatter
                    data={scatterData}
                    fill={isDark ? "#E87A68" : "#CE5A48"}
                    fillOpacity={0.88}
                  />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 apothecary-card rounded-lg overflow-hidden">
          <div className="border-b border-[var(--border-hairline)] px-5 py-4">
            <h2 className="font-display text-lg font-medium tracking-[-0.015em] text-[var(--text-primary)]">
              Publish-Ready Drafts ({drafts.length})
            </h2>
            <p className="text-xs text-[var(--text-muted)]">
              Select a manuscript to read &amp; audit
            </p>
          </div>
          <div className="divide-y divide-[var(--border-hairline)]">
            {loading && drafts.length === 0 ? (
              <div className="p-4 space-y-3">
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
                    className={`w-full px-5 py-4 text-left transition-colors ${
                      active
                        ? "bg-[var(--accent-spruce-tint)] border-l-2 border-l-[var(--accent-spruce)]"
                        : "hover:bg-[var(--bg-subtle)] border-l-2 border-l-transparent"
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
      </div>

      {selectedId && (
        <div className="apothecary-card rounded-lg overflow-clip">
          <div className="sticky top-16 z-20 flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-4">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 font-mono text-[10.5px]">
                <span className="inline-flex items-center gap-1 rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 text-[var(--accent-spruce)]">
                  <ShieldCheck className="h-3 w-3" />
                  Regex: {regexCheck?.passed ? "Passed" : regexCheck ? "Failed" : "Pending"}
                </span>
                <span className="inline-flex items-center gap-1 rounded border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2 py-0.5 text-[var(--accent-spruce)]">
                  <ShieldCheck className="h-3 w-3" />
                  LLM: {llmCheck?.passed ? "Passed" : llmCheck ? "Failed" : "Pending"}
                </span>
                <span className="rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-secondary)] tabular-nums">
                  {totalViolations} Violations
                </span>
              </div>
              {selectedDetail?.target_url && (
                <a
                  href={selectedDetail.target_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 font-mono text-[10.5px] text-[var(--accent-spruce)] hover:underline underline-offset-4"
                >
                  Target: {selectedDetail.target_url}
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                onClick={handleCopy}
                disabled={!selectedDetail}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] hover:border-[var(--text-primary)] disabled:opacity-50 transition-colors"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[var(--accent-spruce)]" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    Copy Markdown
                  </>
                )}
              </button>
              <button
                onClick={handleDownload}
                disabled={!selectedDetail}
                className="inline-flex items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--btn-primary-text)] hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <Download className="h-3.5 w-3.5" />
                Download .md
              </button>
            </div>
          </div>

          <div className="mx-auto max-w-[780px] px-6 py-10 lg:px-10 lg:py-12">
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
                          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent-spruce)] hover:text-[var(--accent-spruce)] transition-colors"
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
        </div>
      )}
    </AppShell>
  );
}
