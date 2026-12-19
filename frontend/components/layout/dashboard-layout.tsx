"use client";

import * as React from "react";
import { Sidebar } from "./sidebar";
import { Header } from "./header";
import { cn } from "@/lib/utils";

interface DashboardLayoutProps {
  children: React.ReactNode;
  backendStatus: "connected" | "disconnected" | "checking";
  lastRunAt: string | null;
  isLoading: boolean;
}

export function DashboardLayout({ children, backendStatus, lastRunAt, isLoading }: DashboardLayoutProps) {
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = React.useState(false);

  return (
    <div className="min-h-screen bg-background">
      <Sidebar
        collapsed={sidebarCollapsed}
        onToggle={() => setSidebarCollapsed(!sidebarCollapsed)}
      />

      <Header
        onMenuClick={() => setMobileSidebarOpen(!mobileSidebarOpen)}
        backendStatus={backendStatus}
        lastRunAt={lastRunAt}
        isLoading={isLoading}
      />

      <main
        className={cn(
          "pt-16 min-h-screen transition-all duration-300",
          sidebarCollapsed ? "ml-16" : "ml-64"
        )}
      >
        <div className="p-4 lg:p-6">
          {children}
        </div>
      </main>

      {mobileSidebarOpen && (
        <div
          className="fixed inset-0 z-50 bg-background/80 lg:hidden"
          onClick={() => setMobileSidebarOpen(false)}
          aria-hidden="true"
        />
      )}
    </div>
  );
}