"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  LayoutDashboard,
  BarChart2,
  HelpCircle,
  Users,
  Link2,
  Lightbulb,
  FileText,
  History,
  Settings,
  ChevronLeft,
  ChevronRight,
  Radar,
} from "lucide-react";

const navigation = [
  { name: "Overview", href: "/", icon: LayoutDashboard },
  { name: "Brand Visibility", href: "/visibility", icon: BarChart2 },
  { name: "Questions", href: "/questions", icon: HelpCircle },
  { name: "Competitors", href: "/competitors", icon: Users },
  { name: "Citations", href: "/citations", icon: Link2 },
  { name: "Opportunities", href: "/opportunities", icon: Lightbulb },
  { name: "Content Studio", href: "/content", icon: FileText },
  { name: "Run History", href: "/runs", icon: History },
  { name: "Settings", href: "/settings", icon: Settings },
] as const;

export function Sidebar({ collapsed = false, onToggle }: { collapsed?: boolean; onToggle: () => void }) {
  const pathname = usePathname();

  return (
    <aside
      className={cn(
        "fixed left-0 top-0 z-40 h-screen border-r bg-card transition-all duration-300 flex flex-col",
        collapsed ? "w-16" : "w-64"
      )}
      aria-label="Main navigation"
    >
      <div className="flex h-16 items-center justify-between border-b px-4">
        {!collapsed && (
          <Link href="/" className="flex items-center gap-2 font-semibold text-lg text-foreground">
            <Radar className="h-5 w-5 text-primary" />
            <span>GEO Radar</span>
          </Link>
        )}
        <button
          onClick={onToggle}
          className="flex h-9 w-9 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight className="h-4 w-4" /> : <ChevronLeft className="h-4 w-4" />}
        </button>
      </div>

      <ScrollArea className="flex-1 py-4">
        <nav className={cn("px-2 space-y-1", collapsed && "px-1")} aria-label="Sidebar navigation">
          {navigation.map((item) => {
            const isActive = pathname === item.href || (item.href !== "/" && pathname.startsWith(item.href));
            const Icon = item.icon;
            return (
              <Link
                key={item.name}
                href={item.href}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                  collapsed && "justify-center"
                )}
                aria-current={isActive ? "page" : undefined}
                title={collapsed ? item.name : undefined}
              >
                <Icon className="h-5 w-5 flex-shrink-0" aria-hidden="true" />
                {!collapsed && <span>{item.name}</span>}
              </Link>
            );
          })}
        </nav>
      </ScrollArea>

      <div className="border-t p-4">
        {!collapsed && (
          <div className="text-xs text-muted-foreground text-center">
            GEO Radar v1.0.0
          </div>
        )}
      </div>
    </aside>
  );
}