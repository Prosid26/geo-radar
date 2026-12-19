import * as React from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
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
  href?: string;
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
    "bg-[var(--bg-subtle-soft)] text-[var(--text-secondary)] border-[var(--border-hairline)]",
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
  href,
  children,
}: KpiCardProps) {
  const isAccent = highlight || hero;

  const inner = (
    <>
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
          <div className="flex items-center gap-1.5">
            {icon && (
              <span
                className={
                  isAccent
                    ? "text-[var(--accent-spruce)]"
                    : "text-[var(--text-muted)]"
                }
              >
                {icon}
              </span>
            )}
            {href && (
              <ArrowUpRight className="h-3.5 w-3.5 text-[var(--text-muted)] opacity-60 transition-all group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[var(--accent-spruce)] group-hover:opacity-100" />
            )}
          </div>
        </div>

        <div className={cn("flex flex-wrap items-baseline gap-2", hero ? "mt-2" : "mt-2.5")}>
          <span
            className={cn(
              "leading-none font-semibold tracking-tight tabular-nums",
              hero
                ? "font-display text-[32px] sm:text-[42px] font-medium tracking-[-0.03em] text-[var(--accent-spruce)]"
                : isAccent
                ? "font-mono text-2xl sm:text-[26px] text-[var(--accent-spruce)]"
                : "font-mono text-2xl sm:text-[26px] text-[var(--text-primary)]"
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
    </>
  );

  const cellClasses = cn(
    "group relative flex h-full flex-col justify-between px-4 py-5 transition-colors",
    hero && "lg:col-span-2 lg:px-6 bg-[var(--bg-subtle-soft)]",
    href && "hover:bg-[var(--bg-subtle-soft)] cursor-pointer"
  );

  if (href) {
    return (
      <Link href={href} className={cellClasses}>
        {inner}
      </Link>
    );
  }

  return <div className={cellClasses}>{inner}</div>;
}
