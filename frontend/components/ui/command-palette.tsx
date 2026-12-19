"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  LayoutGrid,
  MessageSquareText,
  BarChart2,
  Link2,
  BookOpenCheck,
  TerminalSquare,
  Home,
  Sun,
  Moon,
  RefreshCw,
  ArrowRight,
  X,
} from "lucide-react";
import { useTheme } from "@/components/ui/theme-provider";
import { clearApiCache } from "@/lib/api";

interface CommandItem {
  id: string;
  label: string;
  group: "Navigate" | "Actions";
  shortcut: string;
  icon: React.ComponentType<{ className?: string }>;
  keywords: string;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRefresh?: () => void;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName.toLowerCase();
  return (
    tag === "input" ||
    tag === "textarea" ||
    tag === "select" ||
    target.isContentEditable
  );
}

export function CommandPalette({
  open,
  onOpenChange,
  onRefresh,
}: CommandPaletteProps) {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement | null>(null);
  const gChordRef = React.useRef<number | null>(null);

  const items = React.useMemo<CommandItem[]>(
    () => [
      {
        id: "home",
        label: "Editorial Landing",
        group: "Navigate",
        shortcut: "—",
        icon: Home,
        keywords: "home landing showcase 3d monoliths",
        action: () => router.push("/"),
      },
      {
        id: "overview",
        label: "Overview",
        group: "Navigate",
        shortcut: "G O",
        icon: LayoutGrid,
        keywords: "dashboard radar overview summary kpi",
        action: () => router.push("/overview"),
      },
      {
        id: "questions",
        label: "Buyer Questions",
        group: "Navigate",
        shortcut: "G Q",
        icon: MessageSquareText,
        keywords: "reddit questions clusters demand threads",
        action: () => router.push("/questions"),
      },
      {
        id: "sov",
        label: "Share of Voice",
        group: "Navigate",
        shortcut: "G S",
        icon: BarChart2,
        keywords: "sov share voice brands pilgrim minimalist scoreboard trend",
        action: () => router.push("/sov"),
      },
      {
        id: "citations",
        label: "Citations & Answers",
        group: "Navigate",
        shortcut: "G C",
        icon: Link2,
        keywords: "citations domains urls inspector answers",
        action: () => router.push("/citations"),
      },
      {
        id: "content",
        label: "Content & Compliance",
        group: "Navigate",
        shortcut: "G D",
        icon: BookOpenCheck,
        keywords: "drafts markdown compliance faq blog opportunities",
        action: () => router.push("/content"),
      },
      {
        id: "pipeline",
        label: "Pipeline & Schedule",
        group: "Navigate",
        shortcut: "G P",
        icon: TerminalSquare,
        keywords: "pipeline runs cron schedule ingest trigger audit",
        action: () => router.push("/pipeline"),
      },
      {
        id: "theme",
        label: theme === "dark" ? "Switch to Light Theme" : "Switch to Dark Theme",
        group: "Actions",
        shortcut: "T",
        icon: theme === "dark" ? Sun : Moon,
        keywords: "theme dark light mode appearance color",
        action: () => toggleTheme(),
      },
      {
        id: "refresh",
        label: "Refresh Live Postgres Data",
        group: "Actions",
        shortcut: "R",
        icon: RefreshCw,
        keywords: "refresh reload clear cache sync supabase",
        action: () => {
          clearApiCache();
          if (onRefresh) {
            onRefresh();
          } else {
            router.refresh();
          }
        },
      },
    ],
    [router, theme, toggleTheme, onRefresh]
  );

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.keywords.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  React.useEffect(() => {
    if (open) {
      setQuery("");
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  // Global keyboard shortcuts: Cmd/Ctrl+K, G+<key> chords, T (theme), R (refresh)
  React.useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        onOpenChange(!open);
        return;
      }

      if (open) {
        if (e.key === "Escape") {
          e.preventDefault();
          onOpenChange(false);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
        } else if (e.key === "ArrowUp") {
          e.preventDefault();
          setActiveIndex((prev) =>
            filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
          );
        } else if (e.key === "Enter" && filtered[activeIndex]) {
          e.preventDefault();
          filtered[activeIndex].action();
          onOpenChange(false);
        }
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey || isEditableTarget(e.target)) {
        return;
      }

      const key = e.key.toLowerCase();
      if (gChordRef.current !== null && Date.now() - gChordRef.current < 1200) {
        const navMap: Record<string, string> = {
          o: "/overview",
          q: "/questions",
          s: "/sov",
          c: "/citations",
          d: "/content",
          p: "/pipeline",
        };
        gChordRef.current = null;
        if (navMap[key]) {
          e.preventDefault();
          router.push(navMap[key]);
          return;
        }
      }

      if (key === "g") {
        gChordRef.current = Date.now();
        return;
      }
      if (key === "t") {
        e.preventDefault();
        toggleTheme();
        return;
      }
      if (key === "r") {
        e.preventDefault();
        clearApiCache();
        if (onRefresh) {
          onRefresh();
        } else {
          router.refresh();
        }
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onOpenChange, filtered, activeIndex, router, toggleTheme, onRefresh]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[70] flex items-start justify-center pt-[12vh] px-4"
      role="dialog"
      aria-modal="true"
      aria-label="Quick-jump command palette"
    >
      <div
        className="fixed inset-0 bg-black/45"
        onClick={() => onOpenChange(false)}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-lg overflow-hidden rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] shadow-2xl">
        <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] px-4 py-3">
          <Search className="h-4 w-4 shrink-0 text-[var(--text-muted)]" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to route or run action…"
            className="w-full bg-transparent text-[13px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
          />
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="flex h-6 w-6 items-center justify-center rounded text-[var(--text-muted)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
            aria-label="Close command palette"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>

        <div className="max-h-[340px] overflow-y-auto py-2">
          {filtered.length === 0 ? (
            <p className="px-4 py-8 text-center font-mono text-xs text-[var(--text-muted)]">
              No matching routes or actions.
            </p>
          ) : (
            (["Navigate", "Actions"] as const).map((groupName) => {
              const groupItems = filtered.filter((i) => i.group === groupName);
              if (groupItems.length === 0) return null;
              return (
                <div key={groupName} className="mb-1">
                  <p className="px-4 py-1.5 font-mono text-[9.5px] font-medium uppercase tracking-[0.12em] text-[var(--text-muted)]">
                    {groupName}
                  </p>
                  {groupItems.map((item) => {
                    const globalIdx = filtered.indexOf(item);
                    const isActive = globalIdx === activeIndex;
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onMouseEnter={() => setActiveIndex(globalIdx)}
                        onClick={() => {
                          item.action();
                          onOpenChange(false);
                        }}
                        className={`flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left text-[13px] transition-colors ${
                          isActive
                            ? "bg-[var(--accent-spruce-tint)] text-[var(--accent-spruce)]"
                            : "text-[var(--text-primary)] hover:bg-[var(--bg-subtle)]"
                        }`}
                      >
                        <span className="flex items-center gap-3 min-w-0">
                          <Icon
                            className={`h-4 w-4 shrink-0 ${
                              isActive
                                ? "text-[var(--accent-spruce)]"
                                : "text-[var(--text-muted)]"
                            }`}
                          />
                          <span className="truncate font-medium">{item.label}</span>
                        </span>
                        <span className="flex items-center gap-2 shrink-0">
                          {item.shortcut !== "—" && (
                            <kbd className="rounded border border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-1.5 py-0.5 font-mono text-[10px] text-[var(--text-muted)]">
                              {item.shortcut}
                            </kbd>
                          )}
                          <ArrowRight
                            className={`h-3.5 w-3.5 transition-opacity ${
                              isActive ? "opacity-100" : "opacity-0"
                            }`}
                          />
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-[var(--border-hairline)] bg-[var(--bg-subtle-soft)] px-4 py-2 font-mono text-[10px] text-[var(--text-muted)]">
          <span>↑↓ Navigate · ↵ Select · Esc Close</span>
          <span>G + O/Q/S/C/D/P · T Theme · R Refresh</span>
        </div>
      </div>
    </div>
  );
}

