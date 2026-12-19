"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import {
  LayoutGrid,
  MessageSquareText,
  BarChart2,
  Link2,
  BookOpenCheck,
  TerminalSquare,
  ChevronLeft,
  ChevronRight,
  X,
} from "lucide-react";

const SECTIONS = [
  {
    label: "Intelligence",
    items: [
      { name: "Overview", href: "/overview", icon: LayoutGrid },
      { name: "Buyer Questions", href: "/questions", icon: MessageSquareText },
      { name: "Share of Voice", href: "/sov", icon: BarChart2 },
      { name: "Citations & Answers", href: "/citations", icon: Link2 },
    ],
  },
  {
    label: "Execution",
    items: [
      { name: "Content & Compliance", href: "/content", icon: BookOpenCheck },
      { name: "Pipeline & Schedule", href: "/pipeline", icon: TerminalSquare },
    ],
  },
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

  // Auto-close mobile drawer on route change
  React.useEffect(() => {
    onCloseMobile();
  }, [pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {mobileOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/45 lg:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={cn(
          "fixed left-0 top-0 z-50 flex h-screen flex-col border-r border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-all duration-200",
          collapsed ? "lg:w-[72px]" : "lg:w-64",
          mobileOpen ? "translate-x-0 w-64" : "-translate-x-full lg:translate-x-0"
        )}
        aria-label="Workspace navigation"
      >
        <div className="flex h-16 items-center justify-between border-b border-[var(--border-hairline)] px-5">
          <Link
            href="/"
            onClick={onCloseMobile}
            className="flex items-center gap-2 overflow-hidden"
          >
            {!collapsed || mobileOpen ? (
              <div className="flex flex-col leading-none">
                <span className="font-display text-[20px] font-medium tracking-[-0.025em] text-[var(--text-primary)]">
                  GEO Radar
                </span>
                <span className="mt-0.5 font-mono text-[9.5px] uppercase tracking-[0.09em] text-[var(--text-muted)]">
                  Apothecary Intel
                </span>
              </div>
            ) : (
              <span className="font-display text-[20px] font-semibold text-[var(--accent-spruce)]">
                G
              </span>
            )}
          </Link>

          <button
            onClick={onToggle}
            className="hidden lg:flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] transition-colors"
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
            className="lg:hidden flex h-7 w-7 items-center justify-center rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav
          className="flex-1 overflow-y-auto px-3 py-5 space-y-6"
          aria-label="Sidebar navigation"
        >
          {SECTIONS.map((section) => (
            <div key={section.label} className="space-y-1">
              {(!collapsed || mobileOpen) && (
                <p className="px-3 pb-1.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                  {section.label}
                </p>
              )}
              {section.items.map((item) => {
                const isActive =
                  pathname === item.href || pathname.startsWith(`${item.href}/`);
                const Icon = item.icon;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onCloseMobile}
                    title={collapsed ? item.name : undefined}
                    className={cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 text-[13px] font-medium transition-colors",
                      isActive
                        ? "bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)]"
                        : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]",
                      collapsed && !mobileOpen && "lg:justify-center lg:px-2"
                    )}
                    aria-current={isActive ? "page" : undefined}
                  >
                    <Icon
                      className={cn(
                        "h-4 w-4 shrink-0",
                        isActive
                          ? "text-[var(--accent-spruce)]"
                          : "text-[var(--text-muted)]"
                      )}
                    />
                    {(!collapsed || mobileOpen) && (
                      <span className="truncate">{item.name}</span>
                    )}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>

        <div className="border-t border-[var(--border-hairline)] p-4">
          {!collapsed || mobileOpen ? (
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5">
                <span className="h-1.5 w-1.5 rounded-full bg-[var(--accent-spruce)]" />
                <span className="font-mono text-[9.5px] uppercase tracking-[0.1em] text-[var(--text-muted)]">
                  Target Brand
                </span>
              </div>
              <p className="text-xs font-semibold text-[var(--text-primary)]">
                Pilgrim
              </p>
              <p className="font-mono text-[10.5px] text-[var(--text-muted)]">
                discoverpilgrim.com
              </p>
            </div>
          ) : (
            <div className="flex justify-center">
              <span
                className="h-2 w-2 rounded-full bg-[var(--accent-spruce)]"
                title="Target: Pilgrim (discoverpilgrim.com)"
              />
            </div>
          )}
        </div>
      </aside>
    </>
  );
}
