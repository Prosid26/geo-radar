"use client";

import * as React from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Header } from "@/components/layout/header";
import { CommandPalette } from "@/components/ui/command-palette";
import { cn } from "@/lib/utils";
import {
  api,
  BackendStatus,
  clearApiCache,
  hydrateSessionCache,
  peekHeaderStatus,
  prefetchAllTabs,
  subscribeWakingBackend,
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
  const [commandOpen, setCommandOpen] = React.useState(false);

  const initialHeader = peekHeaderStatus();
  const [backendStatus, setBackendStatus] = React.useState<BackendStatus>(
    initialHeader.backendStatus
  );
  const [lastRunAt, setLastRunAt] = React.useState<string | null>(
    initialHeader.lastRunAt
  );
  const [isWaking, setIsWaking] = React.useState<boolean>(initialHeader.isWaking);

  React.useEffect(() => {
    const unsub = subscribeWakingBackend(setIsWaking);
    return unsub;
  }, []);

  React.useEffect(() => {
    hydrateSessionCache();
    const hydratedHeader = peekHeaderStatus();
    if (hydratedHeader.backendStatus !== "checking") {
      setBackendStatus(hydratedHeader.backendStatus);
    }
    if (hydratedHeader.lastRunAt) {
      setLastRunAt(hydratedHeader.lastRunAt);
    }

    let active = true;
    const poll = async () => {
      try {
        const health = await api.health();
        if (active) {
          setBackendStatus(
            health.status === "ok" ||
              health.status === "healthy" ||
              health.database === "connected" ||
              health.database === "ok"
              ? "connected"
              : "disconnected"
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
    <div className="min-h-screen overflow-x-clip bg-[var(--bg-canvas)] text-[var(--text-primary)]">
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
        isWaking={isWaking}
        lastRunAt={lastRunAt}
        onRefresh={onRefresh ? handleRefresh : undefined}
        isRefreshing={isRefreshing}
        onOpenCommand={() => setCommandOpen(true)}
      />

      <CommandPalette
        open={commandOpen}
        onOpenChange={setCommandOpen}
        onRefresh={onRefresh ? handleRefresh : undefined}
      />

      <main
        className={cn(
          "pt-14 min-h-screen min-w-0 transition-all duration-200",
          sidebarCollapsed ? "lg:pl-[72px]" : "lg:pl-64"
        )}
      >
        <div className="mx-auto min-w-0 max-w-[1440px] px-4 py-5 sm:px-6 lg:px-8 lg:py-8 space-y-8">
          <div className="border-b border-[var(--border-hairline)] pb-5">
            <h1 className="font-display text-[30px] sm:text-[34px] font-medium leading-[1.1] tracking-[-0.025em] text-[var(--text-primary)]">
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
