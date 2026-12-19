"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Menu, RefreshCw, Clock, Search, Loader2 } from "lucide-react";
import { formatDateTime } from "@/lib/api";
import { ThemeToggle } from "@/components/ui/theme-provider";

interface HeaderProps {
  title: string;
  subtitle?: string;
  sidebarCollapsed: boolean;
  onMenuClick: () => void;
  backendStatus: "connected" | "disconnected" | "checking";
  isWaking?: boolean;
  lastRunAt: string | null;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  onOpenCommand?: () => void;
}

export function Header({
  title,
  sidebarCollapsed,
  onMenuClick,
  backendStatus,
  isWaking = false,
  lastRunAt,
  onRefresh,
  isRefreshing,
  onOpenCommand,
}: HeaderProps) {
  return (
    <header
      className={cn(
        "fixed top-0 right-0 z-30 flex h-14 items-center justify-between border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 lg:px-8 transition-all duration-200 left-0",
        sidebarCollapsed ? "lg:left-[72px]" : "lg:left-64"
      )}
    >
      <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 pr-2">
        <button
          onClick={onMenuClick}
          className="lg:hidden flex h-10 w-10 shrink-0 items-center justify-center border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] rounded-md"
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

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {onOpenCommand && (
          <button
            type="button"
            onClick={onOpenCommand}
            className="inline-flex h-8 w-8 sm:w-auto items-center justify-center gap-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] sm:px-2.5 font-mono text-[10.5px] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] transition-colors"
            title="Quick jump (Ctrl/Cmd + K)"
            aria-label="Open quick jump command palette"
          >
            <Search className="h-3.5 w-3.5 sm:h-3 sm:w-3 text-[var(--text-muted)]" />
            <span className="hidden md:inline">Jump…</span>
            <kbd className="hidden sm:inline rounded border border-[var(--border-hairline)] bg-[var(--bg-subtle-soft)] px-1 py-0.5 text-[9.5px] leading-none text-[var(--text-muted)]">
              ⌘K
            </kbd>
          </button>
        )}

        <div className="hidden xl:flex items-center gap-1.5 border-l border-[var(--border-hairline)] pl-3 pr-1 font-mono text-[10.5px] text-[var(--text-secondary)]">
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
            "inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1 font-mono text-[10.5px] font-medium",
            isWaking &&
              "border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-tint)] text-[var(--accent-ochre)]",
            !isWaking &&
              backendStatus === "connected" &&
              "border-[var(--accent-spruce-border)] bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)]",
            !isWaking &&
              backendStatus === "disconnected" &&
              "border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] text-[var(--accent-terracotta)]",
            !isWaking &&
              backendStatus === "checking" &&
              "border-[var(--accent-ochre-border)] bg-[var(--accent-ochre-tint)] text-[var(--accent-ochre)]"
          )}
        >
          {isWaking ? (
            <Loader2 className="h-2.5 w-2.5 animate-spin" />
          ) : (
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                backendStatus === "connected" && "bg-[var(--accent-spruce)]",
                backendStatus === "disconnected" && "bg-[var(--accent-terracotta)]",
                backendStatus === "checking" && "bg-[var(--accent-ochre)]"
              )}
            />
          )}
          <span className="hidden sm:inline">
            {isWaking
              ? "Waking API…"
              : backendStatus === "connected"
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
            className="inline-flex h-8 w-8 sm:w-auto items-center justify-center gap-1.5 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] sm:px-2.5 text-[11.5px] font-medium text-[var(--text-primary)] hover:border-[var(--text-primary)] disabled:opacity-50 transition-colors"
            title="Clear cache and refresh live data (R)"
            aria-label="Refresh live data"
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
