"use client";

import * as React from "react";
import { Shuffle, X } from "lucide-react";
import { useTheme } from "@/components/ui/theme-provider";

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

interface PhysicsBody {
  theme: string;
  mentions: number;
  pctOfSignals: number;
  sampleQuestion: string;
  questionCount: number;
  color: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
}

const PALETTE_LIGHT = ["#00767A", "#C5832B", "#CE5A48", "#3B5F66", "#5C767A", "#8C7758", "#2B6C70"];
const PALETTE_DARK = ["#26C6C1", "#E8AC54", "#E87A68", "#5A8A91", "#3B5F66", "#A9926E", "#41B6B2"];

function splitLabel(text: string): [string, string] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length <= 2) {
    const l1 = words.join(" ");
    return [l1.length > 16 ? `${l1.slice(0, 15)}…` : l1, ""];
  }
  const mid = Math.ceil(words.length / 2);
  const l1 = words.slice(0, mid).join(" ");
  const l2 = words.slice(mid).join(" ");
  return [
    l1.length > 15 ? `${l1.slice(0, 14)}…` : l1,
    l2.length > 15 ? `${l2.slice(0, 14)}…` : l2,
  ];
}

export function TopicBubbleMap({
  topics,
  selectedTheme,
  onSelectTheme,
}: TopicBubbleMapProps) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  const stageRef = React.useRef<HTMLDivElement | null>(null);
  const bodiesRef = React.useRef<PhysicsBody[]>([]);
  const nodeRefs = React.useRef<Map<string, HTMLDivElement>>(new Map());
  const stageSizeRef = React.useRef<{ w: number; h: number }>({ w: 800, h: 360 });
  const dragRef = React.useRef<{
    theme: string;
    pointerId: number;
    startX: number;
    startY: number;
    lastX: number;
    lastY: number;
    moved: boolean;
  } | null>(null);
  const hoverThemeRef = React.useRef<string | null>(null);

  const [hoveredTopic, setHoveredTopic] = React.useState<TopicBubbleDatum | null>(null);
  const [draggingTheme, setDraggingTheme] = React.useState<string | null>(null);

  const topicsKey = React.useMemo(
    () => topics.map((t) => `${t.theme}:${t.mentions}`).join("|") + `|dark:${isDark}`,
    [topics, isDark]
  );

  // Initialize deterministic positions scaled to current stage dimensions
  const seedBodies = React.useCallback(
    (w: number, h: number) => {
      if (topics.length === 0) {
        bodiesRef.current = [];
        return;
      }
      const pal = isDark ? PALETTE_DARK : PALETTE_LIGHT;
      const maxMentions = Math.max(...topics.map((t) => t.mentions), 1);
      const isMobile = w < 540;
      const minR = isMobile ? 34 : 44;
      const maxR = isMobile ? 60 : 78;
      const cx = w / 2;
      const cy = h / 2;

      bodiesRef.current = topics.map((t, idx) => {
        const r = Math.round(minR + Math.sqrt(t.mentions / maxMentions) * (maxR - minR));
        const angle = idx * 2.399963229728653;
        const spreadX = Math.min(w * 0.34, idx === 0 ? 0 : 80 + idx * 26);
        const spreadY = Math.min(h * 0.28, idx === 0 ? 0 : 48 + (idx % 3) * 20);
        return {
          ...t,
          color: pal[idx % pal.length],
          x: cx + Math.cos(angle) * spreadX,
          y: cy + Math.sin(angle) * spreadY,
          vx: 0,
          vy: 0,
          r,
          phase: idx * 1.37,
        };
      });
    },
    [topics, isDark]
  );

  // Sync DOM element positions directly at 60fps (zero React re-renders per frame)
  const applyTransforms = React.useCallback(() => {
    bodiesRef.current.forEach((b) => {
      const el = nodeRefs.current.get(b.theme);
      if (!el) return;
      el.style.transform = `translate3d(${b.x - b.r}px, ${b.y - b.r}px, 0)`;
    });
  }, []);

  React.useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;

    const w = stage.clientWidth || 800;
    const h = stage.clientHeight || 360;
    stageSizeRef.current = { w, h };
    seedBodies(w, h);
    applyTransforms();

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let isVisible = true;
    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries.some((entry) => entry.isIntersecting);
      },
      { threshold: 0.05 }
    );
    io.observe(stage);

    const ro = new ResizeObserver(() => {
      const nw = stage.clientWidth || 400;
      const nh = stage.clientHeight || 320;
      const old = stageSizeRef.current;
      if (Math.abs(nw - old.w) > 8 || Math.abs(nh - old.h) > 8) {
        const scaleX = nw / Math.max(old.w, 1);
        const scaleY = nh / Math.max(old.h, 1);
        stageSizeRef.current = { w: nw, h: nh };
        bodiesRef.current.forEach((b) => {
          b.x *= scaleX;
          b.y *= scaleY;
        });
        applyTransforms();
      }
    });
    ro.observe(stage);

    let rafId = 0;
    let time = 0;

    const tick = () => {
      rafId = requestAnimationFrame(tick);
      if (!isVisible || prefersReduced) return;

      time += 0.016;
      const { w: sw, h: sh } = stageSizeRef.current;
      const cx = sw / 2;
      const cy = sh / 2;
      const bodies = bodiesRef.current;
      const dragged = dragRef.current?.theme ?? null;
      const hovered = hoverThemeRef.current;

      // Soft elliptical center attraction + organic buoyancy drift
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.theme === dragged) continue;

        const dxC = cx - b.x;
        const dyC = cy - b.y;
        b.vx += dxC * 0.0026;
        b.vy += dyC * 0.0044;

        // Gentle continuous breathing/floating motion
        b.vx += Math.cos(time * 0.65 + b.phase) * 0.022;
        b.vy += Math.sin(time * 0.78 + b.phase * 1.1) * 0.022;
      }

      // Pairwise elastic collision + hover repel wave
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const a = bodies[i];
          const b = bodies[j];
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const dist = Math.hypot(dx, dy) || 0.001;

          let extraPad = 10;
          if (hovered && (a.theme === hovered || b.theme === hovered)) {
            extraPad = 24;
          }
          const minDist = a.r + b.r + extraPad;

          if (dist < minDist) {
            const nx = dx / dist;
            const ny = dy / dist;
            const overlap = minDist - dist;
            const push = overlap * 0.12;

            if (a.theme !== dragged) {
              a.vx -= nx * push;
              a.vy -= ny * push;
            }
            if (b.theme !== dragged) {
              b.vx += nx * push;
              b.vy += ny * push;
            }
          }
        }
      }

      // Integrate velocity + damping + soft boundary cushions
      for (let i = 0; i < bodies.length; i++) {
        const b = bodies[i];
        if (b.theme === dragged) continue;

        b.vx *= 0.89;
        b.vy *= 0.89;
        b.x += b.vx;
        b.y += b.vy;

        const pad = 10;
        if (b.x - b.r < pad) {
          b.x = b.r + pad;
          b.vx = Math.abs(b.vx) * 0.55;
        } else if (b.x + b.r > sw - pad) {
          b.x = sw - b.r - pad;
          b.vx = -Math.abs(b.vx) * 0.55;
        }

        if (b.y - b.r < pad) {
          b.y = b.r + pad;
          b.vy = Math.abs(b.vy) * 0.55;
        } else if (b.y + b.r > sh - pad) {
          b.y = sh - b.r - pad;
          b.vy = -Math.abs(b.vy) * 0.55;
        }
      }

      applyTransforms();
    };

    rafId = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      ro.disconnect();
    };
  }, [topicsKey, seedBodies, applyTransforms]);

  const handleRescatter = () => {
    const { w, h } = stageSizeRef.current;
    const cx = w / 2;
    const cy = h / 2;
    bodiesRef.current.forEach((b, idx) => {
      const angle = Math.atan2(b.y - cy, b.x - cx) || idx * 1.1;
      const impulse = 14 + (idx % 3) * 4;
      b.vx += Math.cos(angle) * impulse;
      b.vy += Math.sin(angle) * impulse;
    });
  };

  const handlePointerDown = (e: React.PointerEvent, bTheme: string) => {
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = {
      theme: bTheme,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      lastX: e.clientX,
      lastY: e.clientY,
      moved: false,
    };
    setDraggingTheme(bTheme);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== e.pointerId) return;

    const dx = e.clientX - drag.lastX;
    const dy = e.clientY - drag.lastY;
    drag.lastX = e.clientX;
    drag.lastY = e.clientY;

    if (Math.hypot(e.clientX - drag.startX, e.clientY - drag.startY) > 6) {
      drag.moved = true;
    }

    const body = bodiesRef.current.find((b) => b.theme === drag.theme);
    if (body) {
      const { w, h } = stageSizeRef.current;
      body.x = Math.max(body.r + 6, Math.min(w - body.r - 6, body.x + dx));
      body.y = Math.max(body.r + 6, Math.min(h - body.r - 6, body.y + dy));
      body.vx = dx * 0.65;
      body.vy = dy * 0.65;
      applyTransforms();
    }
  };

  const handlePointerUp = (e: React.PointerEvent, bTheme: string) => {
    const drag = dragRef.current;
    if (!drag) return;
    e.currentTarget.releasePointerCapture?.(e.pointerId);
    const wasClick = !drag.moved;
    dragRef.current = null;
    setDraggingTheme(null);

    if (wasClick) {
      onSelectTheme(selectedTheme === bTheme ? null : bTheme);
    }
  };

  const pal = isDark ? PALETTE_DARK : PALETTE_LIGHT;

  return (
    <section className="border-b border-[var(--border-hairline)] pb-7">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-medium tracking-[-0.02em] text-[var(--text-primary)]">
            Customer Pain Bubble Map
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Drag &amp; toss any bubble · click to filter questions below
          </p>
        </div>

        <div className="flex items-center gap-2">
          {selectedTheme && (
            <button
              type="button"
              onClick={() => onSelectTheme(null)}
              className="inline-flex items-center gap-1 rounded-full border border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] px-3 py-1 font-mono text-[10.5px] font-medium text-[var(--accent-spruce)]"
            >
              All Topics · Reset <X className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={handleRescatter}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 py-1 font-mono text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--accent-spruce)] hover:text-[var(--accent-spruce)] transition-colors"
            title="Scatter and re-pack bubbles"
          >
            <Shuffle className="h-3 w-3" />
            Re-scatter
          </button>
        </div>
      </div>

      {/* Interactive Physics Stage */}
      <div
        ref={stageRef}
        className="relative h-[320px] sm:h-[380px] w-full overflow-hidden rounded-lg bg-[var(--bg-subtle-soft)] select-none"
      >
        {topics.map((t, idx) => {
          const maxMentions = Math.max(...topics.map((x) => x.mentions), 1);
          const rGuess = Math.round(44 + Math.sqrt(t.mentions / maxMentions) * 34);
          const color = pal[idx % pal.length];
          const isSelected = selectedTheme === t.theme;
          const isHovered = hoveredTopic?.theme === t.theme;
          const isDragging = draggingTheme === t.theme;
          const dimmed =
            (selectedTheme !== null && !isSelected && !isHovered) ||
            (hoveredTopic !== null && !isHovered && selectedTheme === null);
          const [line1, line2] = splitLabel(t.theme);

          return (
            <div
              key={t.theme}
              ref={(el) => {
                if (el) {
                  nodeRefs.current.set(t.theme, el);
                  const body = bodiesRef.current.find((b) => b.theme === t.theme);
                  if (body) {
                    el.style.width = `${body.r * 2}px`;
                    el.style.height = `${body.r * 2}px`;
                    el.style.transform = `translate3d(${body.x - body.r}px, ${body.y - body.r}px, 0)`;
                  }
                } else {
                  nodeRefs.current.delete(t.theme);
                }
              }}
              onPointerDown={(e) => handlePointerDown(e, t.theme)}
              onPointerMove={handlePointerMove}
              onPointerUp={(e) => handlePointerUp(e, t.theme)}
              onPointerEnter={() => {
                hoverThemeRef.current = t.theme;
                setHoveredTopic(t);
              }}
              onPointerLeave={() => {
                hoverThemeRef.current = null;
                setHoveredTopic((prev) => (prev?.theme === t.theme ? null : prev));
              }}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelectTheme(selectedTheme === t.theme ? null : t.theme);
                }
              }}
              aria-pressed={isSelected}
              aria-label={`${t.theme}: ${t.mentions} posts`}
              style={{
                width: `${rGuess * 2}px`,
                height: `${rGuess * 2}px`,
                touchAction: "none",
                cursor: isDragging ? "grabbing" : "grab",
                opacity: dimmed ? 0.32 : 1,
                zIndex: isDragging || isHovered ? 20 : isSelected ? 15 : 10,
                transition: "opacity 180ms ease",
              }}
              className="absolute left-0 top-0 flex items-center justify-center rounded-full focus:outline-none"
            >
              {/* Active / Hover Pulsing Halo Ring */}
              {(isSelected || isHovered) && (
                <span
                  aria-hidden="true"
                  className="pulse-ring pointer-events-none absolute -inset-1.5 rounded-full border-2"
                  style={{ borderColor: color }}
                />
              )}

              {/* Bubble Body */}
              <div
                className="flex h-full w-full flex-col items-center justify-center rounded-full px-2 text-center shadow-sm transition-transform duration-150"
                style={{
                  backgroundColor: color,
                  transform: isHovered || isDragging ? "scale(1.07)" : isSelected ? "scale(1.04)" : "scale(1)",
                  boxShadow: isSelected || isHovered
                    ? isDark
                      ? `0 0 0 2px #081113, 0 0 0 4px ${color}`
                      : `0 0 0 2px #F3F0EA, 0 0 0 4px ${color}`
                    : "none",
                }}
              >
                <span
                  className="text-[10.5px] sm:text-[11.5px] font-semibold leading-tight"
                  style={{ color: isDark ? "#081113" : "#FFFFFF" }}
                >
                  {line1}
                  {line2 && (
                    <>
                      <br />
                      {line2}
                    </>
                  )}
                </span>
                <span
                  className="mt-1 font-mono text-[9.5px] sm:text-[10px] font-medium tabular-nums opacity-85"
                  style={{ color: isDark ? "#081113" : "#FFFFFF" }}
                >
                  {t.mentions} posts
                </span>
              </div>
            </div>
          );
        })}

        {/* Floating Editorial Readout Card */}
        {hoveredTopic && !draggingTheme && (
          <div
            className={`pointer-events-none absolute bottom-3 left-3 right-3 sm:right-auto sm:max-w-xs z-30 rounded-md border p-3 shadow-lg ${
              isDark
                ? "border-[#2C4A50] bg-[#0B1618] text-[#F1F6F5]"
                : "border-[#E0DAD0] bg-[#FFFFFF] text-[#0E2023]"
            }`}
          >
            <div className="flex items-baseline justify-between gap-3">
              <p className="text-xs font-semibold truncate">{hoveredTopic.theme}</p>
              <span className="font-mono text-[10.5px] text-[var(--accent-spruce)] shrink-0 tabular-nums">
                {hoveredTopic.pctOfSignals}% of signals
              </span>
            </div>
            <p className="mt-1 font-mono text-[10px] text-[var(--text-muted)] tabular-nums">
              {hoveredTopic.mentions} shopper posts · {hoveredTopic.questionCount} grouped questions
            </p>
            <p className="mt-1.5 text-[11.5px] text-[var(--text-secondary)] line-clamp-2 leading-snug">
              &ldquo;{hoveredTopic.sampleQuestion}&rdquo;
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

