"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Wifi, WifiOff, Database, Server, RefreshCw, Clock } from "lucide-react";

interface HeaderProps {
  onMenuClick: () => void;
  backendStatus: "connected" | "disconnected" | "checking";
  lastRunAt: string | null;
  isLoading: boolean;
}

export function Header({ onMenuClick, backendStatus, lastRunAt, isLoading }: HeaderProps) {
  const getStatusConfig = () => {
    switch (backendStatus) {
      case "connected":
        return { icon: Wifi, label: "Connected", variant: "success" as const };
      case "disconnected":
        return { icon: WifiOff, label: "Disconnected", variant: "destructive" as const };
      default:
        return { icon: RefreshCw, label: "Checking...", variant: "warning" as const };
    }
  };

  const { icon: StatusIcon, label, variant } = getStatusConfig();

  return (
    <header className="fixed top-0 right-0 z-30 h-16 border-b bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/60 transition-all duration-300">
      <div className="flex h-full items-center justify-between px-4 lg:px-6 ml-16">
        <div className="flex items-center gap-4">
          <Button
            variant="ghost"
            size="icon"
            onClick={onMenuClick}
            className="lg:hidden"
            aria-label="Toggle menu"
          >
            <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </Button>
        </div>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2">
            <StatusIcon className={cn("h-4 w-4", variant === "success" && "text-green-400", variant === "destructive" && "text-red-400", variant === "warning" && "text-yellow-400")} aria-hidden="true" />
            <Badge variant={variant}>{label}</Badge>
          </div>

          <Separator orientation="vertical" className="h-6" />

          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Database className="h-4 w-4" aria-hidden="true" />
            <span>API: {process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}</span>
          </div>

          <Separator orientation="vertical" className="h-6" />

          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Clock className="h-4 w-4" aria-hidden="true" />
            <span>
              Last run: {lastRunAt ? new Date(lastRunAt).toLocaleString() : "Never"}
            </span>
          </div>

          {isLoading && (
            <Button variant="ghost" size="sm" disabled className="ml-2">
              <RefreshCw className="h-4 w-4 animate-spin mr-1" aria-hidden="true" />
              Loading...
            </Button>
          )}
        </div>
      </div>
    </header>
  );
}