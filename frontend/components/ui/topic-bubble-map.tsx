"use client";

import * as React from "react";
import { X } from "lucide-react";

export interface TopicBubbleDatum {
  theme: string;
  mentions: number;
  pctOfSignals: number;
  sampleQuestion: string;
  questionCount: number;
}

interface TopicBubbleMapProps {
  topics: TopicBubbleDatum[];
  selectedTheme: string | null;
  onSelectTheme: (theme: string | null) => void;
}

const TILE_LAYOUTS = [
  {
    span: "col-span-2 sm:col-span-1 lg:col-span-5 lg:row-span-2 min-h-[172px] lg:min-h-[280px]",
    bg: "bg-[var(--accent-spruce-tint)]",
    accentText: "text-[var(--accent-spruce)]",
    barColor: "var(--accent-spruce)",
    titleSize: "text-[20px] sm:text-[24px] lg:text-[28px]",
  },
  {
    span: "col-span-1 lg:col-span-4 min-h-[136px]",
    bg: "bg-[var(--accent-ochre-tint)]",
    accentText: "text-[var(--accent-ochre)]",
    barColor: "var(--accent-ochre)",
    titleSize: "text-[16px] sm:text-[18px] lg:text-[20px]",
  },
  {
    span: "col-span-1 lg:col-span-3 min-h-[136px]",
    bg: "bg-[var(--accent-terracotta-tint)]",
    accentText: "text-[var(--accent-terracotta)]",
    barColor: "var(--accent-terracotta)",
    titleSize: "text-[15px] sm:text-[17px]",
  },
  {
    span: "col-span-1 lg:col-span-2 min-h-[136px]",
    bg: "bg-[var(--bg-subtle-soft)]",
    accentText: "text-[var(--text-secondary)]",
    barColor: "var(--text-secondary)",
    titleSize: "text-[14px] sm:text-[15px]",
  },
  {
    span: "col-span-1 lg:col-span-2 min-h-[136px]",
    bg: "bg-[var(--bg-subtle-soft)]",
    accentText: "text-[var(--text-secondary)]",
    barColor: "var(--text-secondary)",
    titleSize: "text-[14px] sm:text-[15px]",
  },
  {
    span: "col-span-2 sm:col-span-1 lg:col-span-3 min-h-[136px]",
    bg: "bg-[var(--bg-subtle-soft)]",
    accentText: "text-[var(--text-secondary)]",
    barColor: "var(--text-muted)",
    titleSize: "text-[14px] sm:text-[16px]",
  },
] as const;

export function TopicBubbleMap({
  topics,
  selectedTheme,
  onSelectTheme,
}: TopicBubbleMapProps) {
  const visibleTopics = React.useMemo(() => topics.slice(0, 6), [topics]);
  const [hoveredTheme, setHoveredTheme] = React.useState<string | null>(null);

  const maxMentions = React.useMemo(
    () => Math.max(...visibleTopics.map((t) => t.mentions), 1),
    [visibleTopics]
  );

  const activeDatum = React.useMemo(() => {
    const key = hoveredTheme ?? selectedTheme;
    if (!key) return null;
    return visibleTopics.find((t) => t.theme === key) ?? null;
  }, [hoveredTheme, selectedTheme, visibleTopics]);

  return (
    <section className="border-b border-[var(--border-hairline)] pb-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
            Haircare Topics at a Glance
          </h2>
          <p className="mt-0.5 text-xs text-[var(--text-muted)]">
            Proportional share of shopper posts — click any tile to filter questions below
          </p>
        </div>

        {selectedTheme && (
          <button
            type="button"
            onClick={() => onSelectTheme(null)}
            className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-3 py-1 font-mono text-[10.5px] font-medium text-[var(--accent-spruce)] hover:opacity-90 transition-opacity"
          >
            All Topics · Reset <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Mobile (< sm): Full-Width Proportional Clickable Theme Rows */}
      <div className="sm:hidden divide-y divide-[var(--border-hairline)] border-y border-[var(--border-hairline)]">
        {visibleTopics.map((item, idx) => {
          const layout = TILE_LAYOUTS[idx] ?? TILE_LAYOUTS[TILE_LAYOUTS.length - 1];
          const isSelected = selectedTheme === item.theme;
          const fillPct = Math.max(8, Math.round((item.mentions / maxMentions) * 100));
          const rankLabel = String(idx + 1).padStart(2, "0");
          return (
            <button
              key={`mob-${item.theme}`}
              type="button"
              onClick={() =>
                onSelectTheme(selectedTheme === item.theme ? null : item.theme)
              }
              className={`flex min-h-[48px] w-full flex-col gap-2 py-3.5 px-2 text-left transition-colors ${
                isSelected ? "bg-[var(--accent-spruce-tint)]" : ""
              }`}
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-[13.5px] font-medium text-[var(--text-primary)] truncate">
                  <span className={`mr-2 font-mono text-[10.5px] ${layout.accentText}`}>
                    {rankLabel}
                  </span>
                  {item.theme}
                </span>
                <span className="shrink-0 font-mono text-[10.5px] text-[var(--text-secondary)] tabular-nums">
                  {item.mentions} · {item.pctOfSignals}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${fillPct}%`, backgroundColor: layout.barColor }}
                />
              </div>
            </button>
          );
        })}
      </div>

      {/* Desktop (sm+): Asymmetric Proportional Editorial Treemap (1px hairline grid) */}
      <div className="hidden sm:grid sm:grid-cols-2 lg:grid-cols-12 gap-px bg-[var(--border-hairline)] border border-[var(--border-hairline)] min-h-[260px]">
        {visibleTopics.map((item, idx) => {
          const layout = TILE_LAYOUTS[idx] ?? TILE_LAYOUTS[TILE_LAYOUTS.length - 1];
          const isSelected = selectedTheme === item.theme;
          const isHovered = hoveredTheme === item.theme;
          const dimmed = selectedTheme !== null && !isSelected && !isHovered;
          const fillPct = Math.max(8, Math.round((item.mentions / maxMentions) * 100));
          const rankLabel = String(idx + 1).padStart(2, "0");

          return (
            <button
              key={item.theme}
              type="button"
              onClick={() =>
                onSelectTheme(selectedTheme === item.theme ? null : item.theme)
              }
              onMouseEnter={() => setHoveredTheme(item.theme)}
              onMouseLeave={() =>
                setHoveredTheme((prev) => (prev === item.theme ? null : prev))
              }
              aria-pressed={isSelected}
              className={`group relative flex flex-col justify-between p-4 sm:p-5 text-left transition-all focus:outline-none ${layout.span} ${layout.bg} ${
                dimmed ? "opacity-55 hover:opacity-100" : "opacity-100"
              } ${
                isSelected
                  ? "z-10 ring-2 ring-inset ring-[var(--accent-spruce)]"
                  : "hover:ring-1 hover:ring-inset hover:ring-[var(--border-hover)]"
              }`}
            >
              {/* Top: Monospace rank + % share */}
              <div className="flex items-center justify-between gap-2 font-mono text-[10.5px] tabular-nums">
                <span className={`font-semibold tracking-[0.06em] ${layout.accentText}`}>
                  {rankLabel} · {item.pctOfSignals}%
                </span>
                {isSelected && (
                  <span className="h-2 w-2 rounded-full bg-[var(--accent-spruce)]" />
                )}
              </div>

              {/* Center: Clean plain-English theme title */}
              <p
                className={`my-3 font-display font-medium leading-[1.15] tracking-[-0.02em] text-[var(--text-primary)] ${layout.titleSize}`}
              >
                {item.theme}
              </p>

              {/* Bottom: Post count + subtle 2px proportional fill bar */}
              <div className="space-y-2">
                <p className="font-mono text-[10.5px] text-[var(--text-secondary)] tabular-nums">
                  {item.mentions} posts
                </p>
                <div className="h-[2px] w-full bg-[var(--border-hairline)] overflow-hidden">
                  <div
                    className="h-full transition-all duration-300"
                    style={{
                      width: `${fillPct}%`,
                      backgroundColor: layout.barColor,
                    }}
                  />
                </div>
              </div>
            </button>
          );
        })}
      </div>

      {/* Single-Line Hairline Readout Strip Below the Treemap */}
      <div className="mt-3.5 flex min-h-[28px] flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs">
        {activeDatum ? (
          <>
            <p className="min-w-0 flex-1 truncate text-[var(--text-secondary)]">
              <span className="font-semibold text-[var(--text-primary)]">
                {activeDatum.theme}
              </span>
              <span className="mx-2 text-[var(--border-hover)]">·</span>
              <span>&ldquo;{activeDatum.sampleQuestion}&rdquo;</span>
            </p>
            <span className="shrink-0 font-mono text-[10.5px] text-[var(--accent-spruce)] tabular-nums">
              {activeDatum.mentions} posts · {activeDatum.pctOfSignals}% share
            </span>
          </>
        ) : (
          <p className="font-mono text-[11px] text-[var(--text-muted)]">
            Hover any tile to preview a real shopper question, or click to filter the list below.
          </p>
        )}
      </div>
    </section>
  );
}
