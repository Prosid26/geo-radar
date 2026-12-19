"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutDashboard,
  MessageSquareQuote,
  BarChart3,
  Link2,
  FileCheck2,
  Activity,
  ChevronLeft,
  ChevronRight,
  Radar,
  X,
} from "lucide-react";

const NAVIGATION = [
  { name: "Overview", href: "/", icon: LayoutDashboard },
  { name: "Buyer Questions", href: "/questions", icon: MessageSquareQuote },
  { name: "Share of Voice", href: "/sov", icon: BarChart3 },
  { name: "Citations & Answers", href: "/citations", icon: Link2 },
  { name: "Content & Compliance", href: "/content", icon: FileCheck2 },
  { name: "Pipeline & Schedule", href: "/pipeline", icon: Activity },
] as const;

interface SidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  collapsed,
  onToggle,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const pathname = usePathname();

  return (
    <>
      {/* Mobile backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/70 backdrop-blur-sm lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "fixed left-0 top-0 z-50 flex h-screen flex-col border-r border-[#27272A] bg-[#0D0D10] transition-all duration-200",
          collapsed ? "lg:w-[72px]" : "lg:w-64",
          mobileOpen ? "translate-x-0 w-64" : "-translate-x-full lg:translate-x-0"
        )}
        aria-label="Main navigation"
      >
        <div className="flex h-16 items-center justify-between border-b border-[#27272A] px-4">
          <Link
            href="/"
            onClick={onCloseMobile}
            className="flex items-center gap-2.5 overflow-hidden"
          >
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-600/20 border border-violet-500/40 text-violet-400">
              <Radar className="h-4 w-4" />
            </div>
            {(!collapsed || mobileOpen) && (
              <div className="flex flex-col leading-tight">
                <span className="text-sm font-semibold tracking-tight text-zinc-100">
                  GEO Radar
                </span>
                <span className="text-[10px] font-medium text-zinc-500">
                  Pilgrim Visibility Engine
                </span>
              </div>
            )}
          </Link>

          <button
            onClick={onToggle}
            className="hidden lg:flex h-7 w-7 items-center justify-center rounded-md border border-[#27272A] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100 transition-colors"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? (
              <ChevronRight className="h-3.5 w-3.5" />
            ) : (
              <ChevronLeft className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            onClick={onCloseMobile}
            className="lg:hidden flex h-7 w-7 items-center justify-center rounded-md border border-[#27272A] text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Sidebar navigation">
          {NAVIGATION.map((item) => {
            const isActive =
              item.href === "/"
                ? pathname === "/"
                : pathname === item.href || pathname.startsWith(`${item.href}/`);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onCloseMobile}
                title={collapsed ? item.name : undefined}
                className={cn(
                  "group flex items-center gap-3 rounded-lg px-3 py-2.5 text-[13px] font-medium transition-colors border",
                  isActive
                    ? "bg-violet-600/15 border-violet-500/40 text-violet-200"
                    : "border-transparent text-zinc-400 hover:bg-zinc-900 hover:text-zinc-100",
                  collapsed && !mobileOpen && "lg:justify-center lg:px-2"
                )}
                aria-current={isActive ? "page" : undefined}
              >
                <Icon
                  className={cn(
                    "h-4 w-4 shrink-0 transition-colors",
                    isActive
                      ? "text-violet-400"
                      : "text-zinc-500 group-hover:text-zinc-300"
                  )}
                />
                {(!collapsed || mobileOpen) && (
                  <span className="truncate">{item.name}</span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-[#27272A] p-4">
          {!collapsed || mobileOpen ? (
            <div className="rounded-lg border border-[#27272A] bg-[#111114] p-3">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-300">
                  Target Brand
                </span>
                <span className="h-2 w-2 rounded-full bg-violet-500" />
              </div>
              <p className="mt-1 text-xs font-semibold text-zinc-100">Pilgrim</p>
              <p className="text-[10px] font-mono text-zinc-500">
                discoverpilgrim.com
              </p>
            </div>
          ) : (
            <div className="flex justify-center">
              <span
                className="h-2.5 w-2.5 rounded-full bg-violet-500"
                title="Pilgrim (discoverpilgrim.com)"
              />
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
