"use client";

import * as React from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import {
  ArrowRight,
  ArrowUpRight,
  MessageSquareText,
  Layers,
  Sparkles,
  BookOpenCheck,
  Pause,
  Play,
  Check,
  X,
  Link2,
} from "lucide-react";
import { ThemeToggle } from "@/components/ui/theme-provider";
import {
  api,
  OverviewResponse,
  peekApiCache,
  prefetchAllTabs,
  readSwrCache,
  shortModelName,
  SovAnswerItem,
  SovSummaryResponse,
} from "@/lib/api";

const VisibilityOrrery3D = dynamic(
  () => import("@/components/ui/visibility-orrery-3d"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[380px] sm:h-[440px] w-full items-center justify-center bg-[var(--bg-subtle-soft)]">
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
  const cachedAns = peekApiCache<SovAnswerItem[]>("/api/sov/answers?limit=150");

  const [overview, setOverview] = React.useState<OverviewResponse | null>(cachedOv);
  const [sov, setSov] = React.useState<SovSummaryResponse | null>(cachedSov);
  const [answers, setAnswers] = React.useState<SovAnswerItem[]>(cachedAns ?? []);
  const [replayIdx, setReplayIdx] = React.useState(0);
  const [replayPlaying, setReplayPlaying] = React.useState(true);

  React.useEffect(() => {
    const swrOv = readSwrCache<OverviewResponse>("/api/overview");
    const swrSov = readSwrCache<SovSummaryResponse>("/api/sov/summary");
    const swrAns = readSwrCache<SovAnswerItem[]>("/api/sov/answers?limit=150");
    if (swrOv) setOverview(swrOv);
    if (swrSov) setSov(swrSov);
    if (swrAns) setAnswers(swrAns);

    let active = true;
    prefetchAllTabs();
    Promise.allSettled([
      api.overview(),
      api.sovSummary(),
      api.sovAnswers({ limit: 150 }),
    ]).then(([ovRes, sovRes, ansRes]) => {
      if (!active) return;
      if (ovRes.status === "fulfilled") setOverview(ovRes.value);
      if (sovRes.status === "fulfilled") setSov(sovRes.value);
      if (ansRes.status === "fulfilled") setAnswers(ansRes.value);
    });
    return () => {
      active = false;
    };
  }, []);

  // Pick 3 real diverse live answers for the AI Search Replay stage (win, miss, cited)
  const replayItems = React.useMemo(() => {
    if (answers.length === 0) return [];
    const seenQ = new Set<string>();
    const pick = (fn: (a: SovAnswerItem) => boolean) =>
      answers.find((a) => !seenQ.has(a.question) && fn(a));

    const results: SovAnswerItem[] = [];
    const winWithCit = pick(
      (a) => a.mentions.some((m) => m.brand === "Pilgrim") && a.citations.length > 0
    );
    const anyWin = winWithCit ?? pick((a) => a.mentions.some((m) => m.brand === "Pilgrim"));
    if (anyWin) {
      results.push(anyWin);
      seenQ.add(anyWin.question);
    }

    const miss = pick((a) => !a.mentions.some((m) => m.brand === "Pilgrim") && a.mentions.length > 0);
    if (miss) {
      results.push(miss);
      seenQ.add(miss.question);
    }

    const third =
      pick((a) => a.citations.length > 0) ??
      pick(() => true);
    if (third) {
      results.push(third);
      seenQ.add(third.question);
    }
    return results.slice(0, 3);
  }, [answers]);

  React.useEffect(() => {
    if (!replayPlaying || replayItems.length < 2) return;
    const id = setInterval(() => {
      setReplayIdx((prev) => (prev + 1) % replayItems.length);
    }, 4500);
    return () => clearInterval(id);
  }, [replayPlaying, replayItems.length]);

  const readout = React.useMemo(() => {
    if (!overview?.brand_sov?.length) {
      return "Checking live AI answers for Pilgrim haircare…";
    }
    const sorted = [...overview.brand_sov].sort((a, b) => b.sov_pct - a.sov_pct);
    const pIdx = sorted.findIndex((b) => b.is_target);
    const leader = sorted[0];
    const perTen = (overview.pilgrim_sov_pct / 10).toFixed(1);
    if (pIdx === 0) {
      return `Pilgrim appears in ~${perTen} of 10 AI answers · #1 leader`;
    }
    const gap =
      pIdx > 0 ? (leader.sov_pct - sorted[pIdx].sov_pct).toFixed(1) : "0.0";
    return `Pilgrim appears in ~${perTen} of 10 AI answers · #${pIdx + 1}, ${gap}% behind ${leader.brand}`;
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
    <div className="min-h-screen overflow-x-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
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

            <h1 className="font-display text-[42px] sm:text-[54px] lg:text-[60px] font-normal leading-[1.04] tracking-[-0.03em] text-[var(--text-primary)]">
              Does AI recommend{" "}
              <em className="italic text-[var(--accent-spruce)]">Pilgrim</em>?
            </h1>

            <div className="inline-flex items-center gap-2 rounded-full border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-3.5 py-1.5 font-mono text-[11.5px] font-medium text-[var(--accent-spruce)]">
              <span className="h-2 w-2 rounded-full bg-[var(--accent-spruce)] shrink-0" />
              <span>{readout}</span>
            </div>

            <p className="max-w-md text-[14.5px] leading-relaxed text-[var(--text-secondary)]">
              Live tracking from real Indian shopper questions to ready-to-publish haircare guides.
            </p>

            <div className="flex flex-wrap items-center gap-5 pt-1">
              <Link
                href="/overview"
                className="inline-flex items-center gap-2 rounded-md bg-[var(--btn-primary-bg)] px-5 py-2.5 text-[13px] font-medium text-[var(--btn-primary-text)] hover:opacity-90 transition-opacity"
              >
                See Live Report
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/pipeline"
                className="inline-flex items-center gap-1 text-[13px] font-medium text-[var(--text-secondary)] underline decoration-[var(--border-hairline)] underline-offset-4 hover:text-[var(--text-primary)] hover:decoration-[var(--text-primary)] transition-colors"
              >
                View Pipeline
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

      {/* Live "AI Search Replay" Showcase + Animated 4-Step Flow */}
      <section className="border-y border-[var(--border-hairline)] bg-[var(--bg-subtle-soft)]">
        <div className="mx-auto max-w-[1320px] px-5 lg:px-10 py-10 lg:py-12 space-y-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-[var(--accent-spruce)]">
                Live AI Search Replay
              </p>
              <h2 className="mt-1 font-display text-2xl sm:text-[28px] font-normal tracking-[-0.025em] text-[var(--text-primary)]">
                Watch real shopper questions play out in AI answers.
              </h2>
            </div>

            {replayItems.length > 0 && (
              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1.5">
                  {replayItems.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setReplayIdx(idx);
                        setReplayPlaying(false);
                      }}
                      className={`h-2 rounded-full transition-all ${
                        idx === replayIdx
                          ? "w-6 bg-[var(--accent-spruce)]"
                          : "w-2 bg-[var(--border-hover)] hover:bg-[var(--text-muted)]"
                      }`}
                      aria-label={`Show replay ${idx + 1}`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setReplayPlaying((p) => !p)}
                  className="ml-1 inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                  aria-label={replayPlaying ? "Pause replay" : "Play replay"}
                >
                  {replayPlaying ? <Pause className="h-3 w-3" /> : <Play className="h-3 w-3" />}
                </button>
              </div>
            )}
          </div>

          {replayItems.length > 0 ? (() => {
            const current = replayItems[replayIdx % replayItems.length];
            const pilgrimMention = current.mentions.find((m) => m.brand === "Pilgrim");
            const excerpt = current.answer_text
              .replace(/[#*_`>]+/g, "")
              .replace(/\s+/g, " ")
              .trim()
              .slice(0, 210);
            const otherBrands = current.mentions
              .filter((m) => m.brand !== "Pilgrim")
              .slice(0, 3);
            return (
              <div className="grid gap-6 border-y border-[var(--border-hairline)] py-6 lg:grid-cols-12 lg:gap-0 lg:divide-x divide-[var(--border-hairline)] items-center">
                {/* Left: Customer Asks AI */}
                <div className="lg:col-span-5 lg:pr-8 space-y-2.5">
                  <div className="flex items-center gap-2 font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]">
                      <MessageSquareText className="h-3 w-3" />
                    </span>
                    Customer asks {shortModelName(current.model)}
                  </div>
                  <p className="font-display text-[22px] sm:text-[26px] leading-snug tracking-[-0.02em] text-[var(--text-primary)]">
                    &ldquo;{current.question}&rdquo;
                  </p>
                  <p className="font-mono text-[11px] text-[var(--text-muted)]">
                    Grounded in {overview?.counts.source_posts ?? 0} real Reddit haircare signals
                  </p>
                </div>

                {/* Right: AI Replies Snapshot */}
                <div className="lg:col-span-7 lg:pl-8 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      {pilgrimMention ? (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-spruce)]">
                          <Check className="h-3 w-3" />
                          Pilgrim Recommended
                          {pilgrimMention.rank ? ` (#${pilgrimMention.rank})` : ""}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[var(--accent-terracotta)]">
                          <X className="h-3 w-3" />
                          Pilgrim Missed
                        </span>
                      )}
                      {otherBrands.map((b) => (
                        <span
                          key={b.brand}
                          className="rounded-full border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--text-secondary)]"
                        >
                          {b.brand}
                        </span>
                      ))}
                    </div>
                    <Link
                      href="/citations"
                      className="inline-flex items-center gap-1 font-mono text-[10.5px] font-medium text-[var(--accent-spruce)] hover:underline underline-offset-4"
                    >
                      Inspect Full Answer <ArrowUpRight className="h-3 w-3" />
                    </Link>
                  </div>

                  <p className="text-[13.5px] leading-relaxed text-[var(--text-secondary)]">
                    {excerpt}…
                  </p>

                  {current.citations.length > 0 && (
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="inline-flex items-center gap-1 font-mono text-[10px] uppercase tracking-[0.08em] text-[var(--text-muted)]">
                        <Link2 className="h-3 w-3" /> Sources:
                      </span>
                      {current.citations.slice(0, 3).map((c) => (
                        <a
                          key={c.url}
                          href={c.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="rounded border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2 py-0.5 font-mono text-[10px] text-[var(--accent-spruce)] hover:border-[var(--accent-spruce)] transition-colors"
                        >
                          {c.domain || c.url}
                        </a>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            );
          })() : (
            <div className="border-y border-[var(--border-hairline)] py-8 font-mono text-xs text-[var(--text-muted)]">
              Loading live AI replay from Supabase…
            </div>
          )}

          {/* Animated 4-Step Live Pipeline Counter Bar */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-[1fr_auto_1fr_auto_1fr_auto_1fr] items-center gap-5 lg:gap-2">
            {[
              {
                icon: MessageSquareText,
                count: overview ? overview.counts.source_posts.toString() : "—",
                label: "Customer Posts",
                sub: "Reddit threads",
                href: "/questions",
                accent: false,
              },
              {
                icon: Layers,
                count: overview ? overview.counts.question_clusters.toString() : "—",
                label: "Buyer Questions",
                sub: "Grouped themes",
                href: "/questions",
                accent: false,
              },
              {
                icon: Sparkles,
                count: overview ? overview.counts.model_answers.toString() : "—",
                label: "Live AI Answers",
                sub: "Gemini & Nemotron",
                href: "/sov",
                accent: true,
              },
              {
                icon: BookOpenCheck,
                count: overview ? overview.counts.content_drafts.toString() : "—",
                label: "Verified Guides",
                sub: "Ready to publish",
                href: "/content",
                accent: true,
              },
            ].map((node, idx) => {
              const Icon = node.icon;
              return (
                <React.Fragment key={node.label}>
                  <Link
                    href={node.href}
                    className="group flex items-center gap-3 py-1 hover:opacity-85 transition-opacity"
                  >
                    <div
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full border transition-colors ${
                        node.accent
                          ? "border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)]"
                          : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)]"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p
                        className={`font-mono text-[22px] font-semibold leading-none tracking-tight tabular-nums ${
                          node.accent
                            ? "text-[var(--accent-spruce)]"
                            : "text-[var(--text-primary)]"
                        }`}
                      >
                        {node.count}
                      </p>
                      <p className="mt-0.5 text-[12px] font-semibold text-[var(--text-primary)] group-hover:text-[var(--accent-spruce)] transition-colors">
                        {node.label}
                      </p>
                    </div>
                  </Link>
                  {idx < 3 && (
                    <div className="hidden lg:flex items-center justify-center px-1 text-[var(--accent-spruce)]" aria-hidden="true">
                      <svg width="38" height="14" viewBox="0 0 38 14" fill="none">
                        <path
                          d="M1 7H32"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          className="flow-dash"
                          opacity="0.7"
                        />
                        <path
                          d="M28 2.5L33.5 7L28 11.5"
                          stroke="currentColor"
                          strokeWidth="1.5"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        />
                      </svg>
                    </div>
                  )}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </section>

      {/* Architectural Hairline Metric Strip */}
      <section className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)]">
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

          <div className="lg:col-span-7 border-y border-[var(--border-hairline)] divide-y divide-[var(--border-hairline)]">
            {comparisonRows.length === 0 ? (
              <div className="py-8 font-mono text-xs text-[var(--text-muted)]">
                Loading live model benchmark comparison…
              </div>
            ) : (
              comparisonRows.map((row) => (
                <Link
                  key={row.brand}
                  href={`/sov?brand=${encodeURIComponent(row.brand)}`}
                  className={`group block px-4 py-4 transition-colors ${
                    row.isTarget
                      ? "bg-[var(--accent-spruce-tint)] hover:opacity-95"
                      : "hover:bg-[var(--bg-subtle-soft)]"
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
                </Link>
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
