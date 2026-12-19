import * as React from "react";
import { cn } from "@/lib/utils";

interface KpiCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  badge?: string;
  badgeTone?: "violet" | "emerald" | "amber" | "rose" | "zinc";
  icon?: React.ReactNode;
  highlight?: boolean;
}

const TONE_MAP = {
  violet: "bg-violet-500/15 text-violet-300 border-violet-500/30",
  emerald: "bg-emerald-500/15 text-emerald-300 border-emerald-500/30",
  amber: "bg-amber-500/15 text-amber-300 border-amber-500/30",
  rose: "bg-rose-500/15 text-rose-300 border-rose-500/30",
  zinc: "bg-zinc-800 text-zinc-300 border-zinc-700",
};

export function KpiCard({
  title,
  value,
  subtitle,
  badge,
  badgeTone = "violet",
  icon,
  highlight = false,
}: KpiCardProps) {
  return (
    <div
      className={cn(
        "rounded-xl border bg-[#111114] p-4 transition-colors",
        highlight
          ? "border-violet-500/40 shadow-[0_0_24px_-12px_rgba(124,58,237,0.55)]"
          : "border-[#27272A] hover:border-zinc-700"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <span className="text-xs font-medium text-zinc-400">{title}</span>
        {icon && <div className="text-zinc-500">{icon}</div>}
      </div>
      <div className="mt-2 flex items-baseline gap-2">
        <span className="text-2xl font-bold tracking-tight text-zinc-50 font-mono">
          {value}
        </span>
        {badge && (
          <span
            className={cn(
              "inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-medium",
              TONE_MAP[badgeTone]
            )}
          >
            {badge}
          </span>
        )}
      </div>
      {subtitle && (
        <p className="mt-1.5 text-[11px] text-zinc-400 truncate">{subtitle}</p>
      )}
    </div>
  );
}

