import * as React from "react";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  badge?: string;
  badgeTone?: "spruce" | "terracotta" | "ochre" | "neutral";
  icon?: React.ReactNode;
  highlight?: boolean;
  hero?: boolean;
  children?: React.ReactNode;
}

const TONE_MAP = {
  spruce:
    "bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)] border-[var(--accent-spruce-border)]",
  terracotta:
    "bg-[var(--accent-terracotta-tint)] text-[var(--accent-terracotta)] border-[var(--accent-terracotta-border)]",
  ochre:
    "bg-[var(--accent-ochre-tint)] text-[var(--accent-ochre)] border-[var(--accent-ochre-border)]",
  neutral:
    "bg-[var(--bg-subtle)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
};

export function KpiCard({
  title,
  value,
  subtitle,
  badge,
  badgeTone = "neutral",
  icon,
  highlight = false,
  hero = false,
  children,
}: KpiCardProps) {
  const isAccent = highlight || hero;

  return (
    <div
      className={cn(
        "relative flex flex-col justify-between overflow-hidden rounded-lg border p-4 transition-colors apothecary-card",
        hero
          ? "border-[var(--accent-spruce-border-strong)] lg:col-span-2 p-5"
          : isAccent
          ? "border-[var(--accent-spruce-border-strong)]"
          : "hover:border-[var(--border-hover)]"
      )}
    >
      {hero && (
        <span
          aria-hidden="true"
          className="absolute inset-x-0 top-0 h-[2px] bg-[var(--accent-spruce)]"
        />
      )}

      <div>
        <div className="flex items-start justify-between gap-2">
          <span
            className={cn(
              "font-mono text-[10px] font-medium uppercase tracking-[0.09em]",
              hero ? "text-[var(--accent-spruce)]" : "text-[var(--text-muted)]"
            )}
          >
            {title}
          </span>
          {icon && (
            <div
              className={
                isAccent
                  ? "text-[var(--accent-spruce)]"
                  : "text-[var(--text-muted)]"
              }
            >
              {icon}
            </div>
          )}
        </div>

        <div className={cn("flex flex-wrap items-baseline gap-2.5", hero ? "mt-2" : "mt-2.5")}>
          <span
            className={cn(
              "leading-none font-semibold tracking-tight tabular-nums",
              hero
                ? "font-display text-[36px] sm:text-[40px] font-medium tracking-[-0.03em] text-[var(--accent-spruce)]"
                : isAccent
                ? "font-mono text-[26px] text-[var(--accent-spruce)]"
                : "font-mono text-[25px] text-[var(--text-primary)]"
            )}
          >
            {value}
          </span>
          {badge && (
            <span
              className={cn(
                "inline-flex items-center rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium leading-none",
                TONE_MAP[badgeTone]
              )}
            >
              {badge}
            </span>
          )}
        </div>
      </div>

      {children}

      {subtitle && (
        <p className="mt-2.5 truncate text-[11.5px] text-[var(--text-secondary)]">
          {subtitle}
        </p>
      )}
    </div>
  );
}
