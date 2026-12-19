"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Menu, RefreshCw, Clock, Database } from "lucide-react";
import { formatDateTime } from "@/lib/api";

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
  subtitle,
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
        "fixed top-0 right-0 z-30 flex h-16 items-center justify-between border-b border-[#27272A] bg-[#09090B]/90 px-4 lg:px-6 backdrop-blur-md transition-all duration-200 left-0",
        sidebarCollapsed ? "lg:left-[72px]" : "lg:left-64"
      )}
    >
      <div className="flex items-center gap-3 min-w-0">
        <button
          onClick={onMenuClick}
          className="lg:hidden flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#27272A] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          aria-label="Open menu"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="min-w-0">
          <h1 className="truncate text-sm lg:text-base font-semibold tracking-tight text-zinc-100">
            {title}
          </h1>
          {subtitle && (
            <p className="hidden sm:block truncate text-[11px] text-zinc-500">
              {subtitle}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0">
        <div className="hidden xl:flex items-center gap-1.5 rounded-full border border-[#27272A] bg-[#111114] px-2.5 py-1 text-[11px] text-zinc-400">
          <Clock className="h-3 w-3 text-zinc-500" />
          <span>Last run:</span>
          <span className="font-mono text-zinc-300">
            {lastRunAt ? formatDateTime(lastRunAt) : "—"}
          </span>
        </div>

        <div
          className={cn(
            "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium",
            backendStatus === "connected" &&
              "border-emerald-500/30 bg-emerald-500/10 text-emerald-300",
            backendStatus === "disconnected" &&
              "border-rose-500/30 bg-rose-500/10 text-rose-300",
            backendStatus === "checking" &&
              "border-amber-500/30 bg-amber-500/10 text-amber-300"
          )}
        >
          <Database className="h-3 w-3" />
          <span>
            {backendStatus === "connected"
              ? "Live Postgres"
              : backendStatus === "disconnected"
              ? "API Offline"
              : "Connecting"}
          </span>
        </div>

        {onRefresh && (
          <button
            onClick={onRefresh}
            disabled={isRefreshing}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#27272A] bg-[#111114] px-2.5 py-1.5 text-xs font-medium text-zinc-300 hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-50 transition-colors"
            title="Refresh live data"
          >
            <RefreshCw
              className={cn("h-3.5 w-3.5", isRefreshing && "animate-spin")}
            />
            <span className="hidden sm:inline">Refresh</span>
          </button>
        )}
      </div>
    </header>
  );
}
