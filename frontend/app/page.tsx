"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-provider";
import {
  api,
  OverviewResponse,
  peekApiCache,
  prefetchAllTabs,
  shortModelName,
  SovSummaryResponse,
} from "@/lib/api";

const VisibilityOrrery3D = dynamic(
  () => import("@/components/ui/visibility-orrery-3d"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[380px] sm:h-[440px] w-full items-center justify-center rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-subtle)]">
        <span className="font-mono text-[11px] uppercase tracking-[0.12em] text-[var(--text-muted)]">
          Initializing 3D Monoliths…
        </span>
      </div>
    ),
  }
);

export default function EditorialLandingPage() {
  const cachedOv = peekApiCache<OverviewResponse>("/api/overview");
  const cachedSov = peekApiCache<SovSummaryResponse>("/api/sov/summary");

  const [overview, setOverview] = React.useState<OverviewResponse | null>(cachedOv);
  const [sov, setSov] = React.useState<SovSummaryResponse | null>(cachedSov);

  React.useEffect(() => {
    let active = true;
    prefetchAllTabs();
    Promise.allSettled([api.overview(), api.sovSummary()]).then(
      ([ovRes, sovRes]) => {
        if (!active) return;
        if (ovRes.status === "fulfilled") setOverview(ovRes.value);
        if (sovRes.status === "fulfilled") setSov(sovRes.value);
      }
    );
    return () => {
      active = false;
    };
  }, []);

  const readout = React.useMemo(() => {
    if (!overview?.brand_sov?.length) {
      return "Live tracking of Pilgrim across Indian hair-fall and hair-growth generative answers.";
    }
    const sorted = [...overview.brand_sov].sort((a, b) => b.sov_pct - a.sov_pct);
    const pIdx = sorted.findIndex((b) => b.is_target);
    const leader = sorted[0];
    if (pIdx === 0) {
      return `Pilgrim currently leads at ${overview.pilgrim_sov_pct.toFixed(1)}% Share of Voice across ${overview.counts.model_answers} live AI responses.`;
    }
    const gap =
      pIdx > 0 ? (leader.sov_pct - sorted[pIdx].sov_pct).toFixed(1) : "0.0";
    return `Pilgrim holds ${overview.pilgrim_sov_pct.toFixed(1)}% Share of Voice (#${pIdx + 1}, ${gap}pp behind ${leader.brand}) across ${overview.counts.model_answers} live responses.`;
  }, [overview]);

  const compliancePct =
    overview && overview.counts.content_drafts > 0
      ? Math.round(
          (overview.counts.compliance_passed_drafts /
            overview.counts.content_drafts) *
            100
        )
      : null;

  const models = sov?.models || [];
  const geminiKey = models.find((m) => m.includes("gemini")) || models[0];
  const nemotronKey = models.find((m) => m.includes("nemotron")) || models[1];

  const comparisonRows = React.useMemo(() => {
    if (!sov || !geminiKey) return [];
    const base = sov.by_model[geminiKey]?.brands || [];
    return base
      .map((b) => {
        const nem = nemotronKey
          ? sov.by_model[nemotronKey]?.brands.find((x) => x.brand === b.brand)
          : undefined;
        return {
          brand: b.brand,
          isTarget: b.is_target,
          geminiPct: b.sov_pct,
          nemotronPct: nem?.sov_pct ?? 0,
        };
      })
      .sort((a, b) => b.geminiPct + b.nemotronPct - (a.geminiPct + a.nemotronPct));
  }, [sov, geminiKey, nemotronKey]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Minimal Editorial Top Bar */}
      <header className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between px-5 lg:px-10">
          <Link
            href="/"
            className="font-display text-[22px] font-medium tracking-[-0.025em] text-[var(--text-primary)]"
          >
            GEO Radar
          </Link>

          <div className="flex items-center gap-2.5">
            <ThemeToggle />
            <Link
              href="/overview"
              className="inline-flex h-8 items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-4 text-xs font-medium text-[var(--btn-primary-text)] hover:opacity-90 transition-opacity"
            >
              Open Workspace
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </header>

      {/* Asymmetric Split Hero (5 cols editorial / 7 cols 3D stage) */}
      <section className="mx-auto max-w-[1320px] px-5 lg:px-10 pt-10 pb-14 lg:pt-16 lg:pb-20">
        <div className="grid items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div className="lg:col-span-5 space-y-6">
            <p className="font-mono text-[10.5px] font-medium uppercase tracking-[0.14em] text-[var(--accent-spruce)]">
              Pilgrim Haircare Intelligence
            </p>

            <h1 className="font-display text-[44px] sm:text-[56px] lg:text-[62px] font-normal leading-[1.03] tracking-[-0.03em] text-[var(--text-primary)]">
              Where AI answers{" "}
              <em className="italic text-[var(--accent-spruce)]">meet</em> buyer intent.
            </h1>

            <p className="max-w-md text-[15px] leading-relaxed text-[var(--text-secondary)]">
              {readout}
            </p>

            <div className="flex flex-wrap items-center gap-5 pt-2">
              <Link
                href="/overview"
                className="inline-flex items-center gap-2 rounded-md bg-[var(--btn-primary-bg)] px-5 py-2.5 text-[13px] font-medium text-[var(--btn-primary-text)] hover:opacity-90 transition-opacity"
              >
                Enter Command Center
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/pipeline"
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--text-secondary)] underline decoration-[var(--border-hairline)] underline-offset-4 hover:text-[var(--text-primary)] hover:decoration-[var(--text-primary)] transition-colors"
              >
                Inspect Live Pipeline
              </Link>
            </div>
          </div>

          <div className="lg:col-span-7">
            <VisibilityOrrery3D
              brands={overview?.brand_sov ?? []}
              signalCount={overview?.counts.source_posts ?? 260}
            />
          </div>
        </div>
      </section>

      {/* Architectural Hairline Metric Strip */}
      <section className="border-y border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto grid max-w-[1320px] grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[var(--border-hairline)] px-5 lg:px-10">
          {[
            {
              label: "Pilgrim Share of Voice",
              value: overview ? `${overview.pilgrim_sov_pct.toFixed(1)}%` : "—",
              meta: overview ? `${overview.counts.model_answers} live model answers` : "Loading",
              spruce: true,
            },
            {
              label: "Reddit Signals",
              value: overview ? overview.counts.source_posts.toString() : "—",
              meta: overview
                ? `${Object.keys(overview.subreddits).length} monitored communities`
                : "Loading",
              spruce: false,
            },
            {
              label: "Question Clusters",
              value: overview ? overview.counts.question_clusters.toString() : "—",
              meta: overview
                ? `${overview.counts.citations} extracted citations`
                : "Loading",
              spruce: false,
            },
            {
              label: "Compliance Pass Rate",
              value: compliancePct !== null ? `${compliancePct}%` : "—",
              meta: overview
                ? `${overview.counts.compliance_passed_drafts}/${overview.counts.content_drafts} drafts audited`
                : "Loading",
              spruce: true,
            },
          ].map((metric, idx) => (
            <div
              key={metric.label}
              className={`py-7 lg:py-9 ${idx % 2 === 1 ? "pl-6 lg:pl-8" : "lg:pl-8"} ${
                idx === 0 ? "lg:pl-0" : ""
              } ${idx < 3 ? "lg:pr-8" : ""}`}
            >
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.11em] text-[var(--text-muted)]">
                {metric.label}
              </p>
              <p
                className={`mt-2.5 font-mono text-[32px] lg:text-[38px] font-medium leading-none tracking-tight tabular-nums ${
                  metric.spruce
                    ? "text-[var(--accent-spruce)]"
                    : "text-[var(--text-primary)]"
                }`}
              >
                {metric.value}
              </p>
              <p className="mt-2 text-xs text-[var(--text-secondary)]">
                {metric.meta}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* Editorial Asymmetric Model Comparison Band */}
      <section className="mx-auto max-w-[1320px] px-5 lg:px-10 py-16 lg:py-24">
        <div className="grid gap-10 lg:grid-cols-12 lg:gap-14 items-start">
          <div className="lg:col-span-5 space-y-4">
            <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
              Live Model Benchmark
            </p>
            <h2 className="font-display text-3xl sm:text-[38px] font-normal leading-[1.12] tracking-[-0.025em] text-[var(--text-primary)]">
              How two models <em className="italic">disagree</em> on the same shelf.
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
              Every benchmark question is queried neutrally at temperature 0 against{" "}
              <span className="font-medium text-[var(--text-primary)]">
                Gemini 3.5 Flash Lite
              </span>{" "}
              and{" "}
              <span className="font-medium text-[var(--text-primary)]">
                Nemotron 3 Ultra
              </span>
              . Brand mentions are detected deterministically via word-boundary alias
              matching—no LLM self-grading.
            </p>
            <div className="flex flex-wrap items-center gap-5 pt-2 font-mono text-[11px] text-[var(--text-secondary)]">
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent-spruce)]" />
                {geminiKey ? shortModelName(geminiKey) : "Gemini 3.5 Flash Lite"}
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-sm bg-[var(--accent-ochre)]" />
                {nemotronKey ? shortModelName(nemotronKey) : "Nemotron 3 Ultra"}
              </span>
            </div>
          </div>

          <div className="lg:col-span-7 apothecary-card rounded-lg divide-y divide-[var(--border-hairline)] overflow-hidden">
            {comparisonRows.length === 0 ? (
              <div className="p-8 font-mono text-xs text-[var(--text-muted)]">
                Loading live model benchmark comparison…
              </div>
            ) : (
              comparisonRows.map((row) => (
                <div
                  key={row.brand}
                  className={`px-5 py-4 ${
                    row.isTarget ? "bg-[var(--accent-spruce-tint)]" : ""
                  }`}
                >
                  <div className="flex items-center justify-between text-[13px] mb-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={
                          row.isTarget
                            ? "font-semibold text-[var(--accent-spruce)]"
                            : "font-medium text-[var(--text-primary)]"
                        }
                      >
                        {row.brand}
                      </span>
                      {row.isTarget && (
                        <span className="rounded border border-[var(--accent-spruce-border)] bg-[var(--bg-surface)] px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-[0.06em] text-[var(--accent-spruce)]">
                          Target
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-4 font-mono text-[11px] tabular-nums">
                      <span className="text-[var(--accent-spruce)]">
                        {row.geminiPct.toFixed(0)}%
                      </span>
                      <span className="text-[var(--accent-ochre)]">
                        {row.nemotronPct.toFixed(0)}%
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <div className="h-1.5 w-full rounded-sm bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-sm transition-all duration-500"
                        style={{
                          width: `${Math.min(100, row.geminiPct)}%`,
                          backgroundColor: row.isTarget
                            ? "var(--accent-spruce)"
                            : "var(--text-secondary)",
                        }}
                      />
                    </div>
                    <div className="h-1.5 w-full rounded-sm bg-[var(--bg-subtle)] overflow-hidden">
                      <div
                        className="h-full rounded-sm transition-all duration-500"
                        style={{
                          width: `${Math.min(100, row.nemotronPct)}%`,
                          backgroundColor: row.isTarget
                            ? "var(--accent-ochre)"
                            : "var(--text-muted)",
                        }}
                      />
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </section>

      {/* Dense Horizontal Editorial Workflow Index */}
      <section className="border-t border-[var(--border-hairline)] bg-[var(--bg-surface)]">
        <div className="mx-auto max-w-[1320px] px-5 lg:px-10 py-10">
          <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)] mb-5">
            Workspace Index
          </p>
          <div className="divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
            {[
              {
                title: "Reddit Demand",
                meta: overview ? `${overview.counts.question_clusters} clusters` : "Buyer clusters",
                desc: "Canonical hair-fall & growth questions extracted from real community threads.",
                href: "/questions",
              },
              {
                title: "Multi-Model Audit",
                meta: overview ? `${overview.counts.model_answers} answers` : "SoV scoreboard",
                desc: "Side-by-side share of voice, mention rank, and sentiment across six brands.",
                href: "/sov",
              },
              {
                title: "Citation Graph",
                meta: overview ? `${overview.counts.citations} URLs` : "Domain authority",
                desc: "Every web source referenced by models with full expandable response inspection.",
                href: "/citations",
              },
              {
                title: "Compliance Studio",
                meta:
                  compliancePct !== null
                    ? `${compliancePct}% passed`
                    : "Draft review",
                desc: "Opportunity-ranked Markdown drafts audited against medical claims rules.",
                href: "/content",
              },
            ].map((row) => (
              <Link
                key={row.href}
                href={row.href}
                className="group flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 py-4 hover:bg-[var(--bg-subtle)] px-2 -mx-2 rounded transition-colors"
              >
                <div className="flex flex-col sm:flex-row sm:items-baseline gap-1 sm:gap-5 min-w-0">
                  <span className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)] group-hover:text-[var(--accent-spruce)] transition-colors shrink-0 sm:w-48">
                    {row.title}
                  </span>
                  <span className="text-[13px] text-[var(--text-secondary)] truncate">
                    {row.desc}
                  </span>
                </div>
                <div className="flex items-center gap-3 shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                  <span className="tabular-nums">{row.meta}</span>
                  <ArrowUpRight className="h-4 w-4 text-[var(--text-primary)] group-hover:text-[var(--accent-spruce)] transition-colors" />
                </div>
              </Link>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
