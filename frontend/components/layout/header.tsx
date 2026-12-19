"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Menu, RefreshCw, Clock } from "lucide-react";
import { formatDateTime } from "@/lib/api";
import { ThemeToggle } from "@/components/ui/theme-provider";

interface HeaderProps {
  title: string;
  subtitle?: string;
  sidebarCollapsed: boolean;
  onMenuClick: () => void;
  backendStatus: "connected" | "disconnected" | "checking";
  lastRunAt: string | null;
  onRefresh?: () => void;
  isRefreshing?: boolean;
}

export function Header({
  title,
  sidebarCollapsed,
  onMenuClick,
  backendStatus,
  lastRunAt,
  onRefresh,
  isRefreshing,
}: HeaderProps) {
  return (
    <header
      className={cn(
        "fixed top-0 right-0 z-30 flex h-16 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 lg:px-7 transition-all duration-200 left-0",
        sidebarCollapsed ? "lg:left-[72px]" : "lg:left-64"
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="min-w-0 flex items-center gap-2 font-mono text-[10.5px] uppercase tracking-[0.08em]">
          <span className="hidden sm:inline text-[var(--text-muted)]">
            GEO Radar
          </span>
          <span className="hidden sm:inline text-[var(--border-hairline)]">/</span>
          <span className="truncate font-medium text-[var(--text-primary)]">
            {title}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <div className="hidden xl:flex items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-subtle)] px-2.5 py-1.5 font-mono text-[10.5px] text-[var(--text-secondary)]">
          <Clock className="h-3 w-3 text-[var(--text-muted)]" />
          <span className="uppercase text-[9.5px] tracking-[0.05em] text-[var(--text-muted)]">
            Last run
          </span>
          <span className="text-[var(--text-primary)] tabular-nums">
            {lastRunAt ? formatDateTime(lastRunAt) : "—"}
          </span>
        </div>

        <div
          className={cn(
            "inline-flex items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-[10.5px] font-medium",
            backendStatus === "connected" &&
              "border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)]",
            backendStatus === "disconnected" &&
              "border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] text-[var(--accent-terracotta)]",
            backendStatus === "checking" &&
              "border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-tint)] text-[var(--accent-ochre)]"
          )}
        >
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              backendStatus === "connected" && "bg-[var(--accent-spruce)]",
              backendStatus === "disconnected" && "bg-[var(--accent-terracotta)]",
              backendStatus === "checking" && "bg-[var(--accent-ochre)]"
            )}
          />
          <span className="hidden sm:inline">
            {backendStatus === "connected"
              ? "Live Postgres"
              : backendStatus === "disconnected"
              ? "API Offline"
              : "Connecting"}
          </span>
        </div>

        <ThemeToggle />

        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-2.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:border-[var(--text-primary)] hover:bg-[var(--bg-subtle)] disabled:opacity-50 transition-colors"
            title="Clear cache and refresh live data"
          >
            <RefreshCw
              className={cn("h-3 w-3", isRefreshing && "animate-spin")}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        )}
      </div>
    </header>
  );
}
