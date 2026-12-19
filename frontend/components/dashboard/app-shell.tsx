"use client";

import * as React from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { cn } from "@/lib/utils";
import {
  api,
  BackendStatus,
  clearApiCache,
  peekHeaderStatus,
  prefetchAllTabs,
} from "@/lib/api";

interface AppShellProps {
  title: string;
  subtitle?: string;
  onRefresh?: () => void;
  isRefreshing?: boolean;
  children: React.ReactNode;
}

export function AppShell({
  title,
  subtitle,
  onRefresh,
  isRefreshing,
  children,
}: AppShellProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);
  const initialHeader = peekHeaderStatus();
  const [backendStatus, setBackendStatus] = React.useState<BackendStatus>(
    initialHeader.backendStatus
  );
  const [lastRunAt, setLastRunAt] = React.useState<string | null>(
    initialHeader.lastRunAt
  );

  React.useEffect(() => {
    let active = true;
    const poll = async () => {
      try {
        const health = await api.health();
        if (active) {
          setBackendStatus(
            health.database === "connected" ? "connected" : "disconnected"
          );
        }
      } catch {
        if (active) setBackendStatus("disconnected");
      }
      try {
        const runs = await api.pipelineRuns(1);
        if (active && runs.length > 0) {
          setLastRunAt(runs[0].started_at);
        }
      } catch {
        // retain previous timestamp
      }
    };
    poll();
    prefetchAllTabs();
    const id = setInterval(poll, 30000);
    return () => {
      active = false;
      clearInterval(id);
    };
  }, []);

  const handleRefresh = React.useCallback(() => {
    clearApiCache();
    onRefresh?.();
  }, [onRefresh]);

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <Header
        title={title}
        subtitle={subtitle}
        sidebarCollapsed={sidebarCollapsed}
        onMenuClick={() => setMobileOpen(true)}
        backendStatus={backendStatus}
        lastRunAt={lastRunAt}
        onRefresh={onRefresh ? handleRefresh : undefined}
        isRefreshing={isRefreshing}
      />

      <main
        className={cn(
          "pt-16 min-h-screen transition-all duration-200",
          sidebarCollapsed ? "lg:pl-[72px]" : "lg:pl-64"
        )}
      >
        <div className="mx-auto max-w-[1440px] p-4 lg:p-7 space-y-6">
          <div className="border-b border-[var(--border-hairline)] pb-4">
            <h1 className="font-display text-[28px] sm:text-[32px] font-medium leading-[1.12] tracking-[-0.025em] text-[var(--text-primary)]">
              {title}
            </h1>
            {subtitle && (
              <p className="mt-1.5 text-[13px] text-[var(--text-secondary)]">
                {subtitle}
              </p>
            )}
          </div>
          {children}
        </div>
      </main>
    </div>
  );
}
