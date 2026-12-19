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
      subtitle="Opportunity gap matrix, publish-ready Markdown drafts, and 2-layer medical claims compliance audit"
      onRefresh={loadData}
      isRefreshing={loading}
    >
      {error && <ErrorState message={error} onRetry={loadData} />}

      {/* Opportunity Matrix */}
      <div className="grid gap-6 lg:grid-cols-5">
        <div className="lg:col-span-3 rounded-xl border border-[#27272A] bg-[#111114] p-5">
          <h2 className="text-sm font-semibold text-zinc-100">
            Opportunity Matrix
          </h2>
          <p className="text-xs text-zinc-400 mb-4">
            Reddit demand mentions (X) vs Pilgrim SoV Gap % (Y) — top-right = highest priority
          </p>
          {loading && scatterData.length === 0 ? (
            <Skeleton className="h-[240px] w-full" />
          ) : (
            <div className="h-[240px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <ScatterChart margin={{ top: 10, right: 16, left: -10, bottom: 10 }}>
                  <CartesianGrid stroke="#27272A" strokeDasharray="3 3" />
                  <XAxis
                    type="number"
                    dataKey="demand"
                    name="Mentions"
                    stroke="#71717A"
                    fontSize={11}
                  />
                  <YAxis
                    type="number"
                    dataKey="gap"
                    name="SoV Gap"
                    unit="%"
                    domain={[0, 105]}
                    stroke="#71717A"
                    fontSize={11}
                  />
                  <ZAxis type="number" dataKey="score" range={[60, 260]} name="Score" />
                  <Tooltip
                    cursor={{ strokeDasharray: "3 3" }}
                    contentStyle={{
                      backgroundColor: "#09090B",
                      borderColor: "#27272A",
                      borderRadius: "8px",
                      fontSize: "12px",
                    }}
                    formatter={(value: number, name: string) => [
                      name === "SoV Gap" ? `${value}%` : value,
                      name,
                    ]}
                    labelFormatter={() => "Opportunity"}
                  />
                  <Scatter data={scatterData} fill="#7C3AED" fillOpacity={0.85} />
                </ScatterChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        <div className="lg:col-span-2 rounded-xl border border-[#27272A] bg-[#111114] overflow-hidden">
          <div className="border-b border-[#27272A] px-5 py-4">
            <h2 className="text-sm font-semibold text-zinc-100">
              Publish-Ready Drafts ({drafts.length})
            </h2>
            <p className="text-xs text-zinc-400">
              Select a draft to inspect Markdown &amp; audit
            </p>
          </div>
          <div className="divide-y divide-[#27272A]">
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
                    className={`w-full px-5 py-3.5 text-left transition-colors ${
                      active
                        ? "bg-violet-600/15 border-l-2 border-l-violet-500"
                        : "hover:bg-zinc-900/40 border-l-2 border-l-transparent"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 text-[10px] font-mono uppercase tracking-wider text-violet-300">
                        <FileText className="h-3 w-3" />
                        {DRAFT_LABELS[d.draft_type] || d.draft_type}
                      </span>
                      <span
                        className={
                          passed
                            ? "inline-flex items-center gap-1 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300"
                            : "inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-medium text-rose-300"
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
                    <p className="mt-1.5 text-xs font-medium text-zinc-100 line-clamp-2 leading-snug">
                      {d.title}
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Rendered Markdown Preview + 2-Layer Compliance Audit */}
      {selectedId && (
        <div className="rounded-xl border border-[#27272A] bg-[#111114] overflow-hidden">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4 border-b border-[#27272A] p-5">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3" />
                  Regex Layer: {regexCheck?.passed ? "Passed" : regexCheck ? "Failed" : "Pending"}
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-300 inline-flex items-center gap-1">
                  <ShieldCheck className="h-3 w-3" />
                  LLM Layer: {llmCheck?.passed ? "Passed" : llmCheck ? "Failed" : "Pending"}
                </span>
                <span className="rounded-full border border-[#27272A] bg-zinc-900 px-2.5 py-0.5 text-[11px] font-mono text-zinc-300">
                  {totalViolations} Violations
                </span>
              </div>
              {selectedDetail?.target_url && (
                <a
                  href={selectedDetail.target_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-2 inline-flex items-center gap-1 text-[11px] font-mono text-violet-400 hover:text-violet-300"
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
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    Copied!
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
                className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                Download .md
              </button>
            </div>
          </div>

          <div className="p-6">
            {detailLoading || !selectedDetail ? (
              <div className="space-y-3">
                <Skeleton className="h-6 w-2/3" />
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
                  <div className="mt-6 border-t border-[#27272A] pt-4">
                    <p className="text-[11px] font-semibold text-zinc-400 mb-2">
                      Source Reddit Threads Grounding This Draft
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {exampleUrls.map((u, idx) => (
                        <a
                          key={u}
                          href={u}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-md border border-[#27272A] bg-zinc-900 px-2.5 py-1 text-[11px] font-mono text-zinc-300 hover:border-violet-500/50 hover:text-violet-200"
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

