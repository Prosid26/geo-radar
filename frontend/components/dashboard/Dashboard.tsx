"use client";

import * as React from "react";
import { DashboardLayout } from "@/components/layout/dashboard-layout";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import {
  BarChart2,
  Users,
  HelpCircle,
  Link2,
  Lightbulb,
  FileText,
  History,
  Settings,
  Database,
  Server,
  Clock,
  AlertCircle,
  CheckCircle,
  XCircle,
  Loader2,
  TrendingUp,
  Target,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface StatCardProps {
  title: string;
  value: string | number;
  description?: string;
  icon: React.ReactNode;
  trend?: { value: string; positive: boolean };
  variant?: "default" | "warning" | "success" | "destructive";
}

function StatCard({ title, value, description, icon, trend, variant = "default" }: StatCardProps) {
  const variants = {
    default: "border-border",
    warning: "border-yellow-500/30 bg-yellow-500/5",
    success: "border-green-500/30 bg-green-500/5",
    destructive: "border-red-500/30 bg-red-500/5",
  };

  return (
    <Card className={cn(variants[variant])}>
      <CardHeader className="flex flex-row items-start justify-between space-y-0 pb-2">
        <div className="space-y-1">
          <p className="text-sm font-medium text-muted-foreground">{title}</p>
          <p className="text-3xl font-bold tracking-tight">{value}</p>
        </div>
        <div className="text-muted-foreground">{icon}</div>
      </CardHeader>
      <CardContent>
        <div className="flex items-center justify-between">
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
          {trend && (
            <div
              className={cn(
                "flex items-center gap-1 text-xs font-medium",
                trend.positive ? "text-green-400" : "text-red-400"
              )}
            >
              <TrendingUp className={cn("h-3 w-3", !trend.positive && "rotate-180")} aria-hidden="true" />
              {trend.value}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

interface NavCardProps {
  title: string;
  description: string;
  href: string;
  icon: React.ReactNode;
  status?: "ready" | "empty" | "error";
  count?: number;
}

function NavCard({ title, description, href, icon, status = "empty", count = 0 }: NavCardProps) {
  const statusConfig = {
    ready: { icon: CheckCircle, label: "Ready", color: "text-green-400", bg: "bg-green-500/10" },
    empty: { icon: Database, label: "No data", color: "text-muted-foreground", bg: "bg-muted" },
    error: { icon: AlertCircle, label: "Error", color: "text-red-400", bg: "bg-red-500/10" },
  };

  const { icon: StatusIcon, label, color, bg } = statusConfig[status];

  return (
    <Card className="h-full transition-all hover:border-primary/50">
      <CardContent className="p-6">
        <div className="flex items-start justify-between">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-primary/10 text-primary">{icon}</div>
              <h3 className="font-semibold text-lg">{title}</h3>
            </div>
            <p className="text-sm text-muted-foreground">{description}</p>
            <div className="flex items-center gap-2 mt-4">
              <span className={cn("px-2 py-0.5 rounded-full text-xs font-medium", bg, color)}>
                <StatusIcon className="h-3 w-3 mr-1" aria-hidden="true" />
                {label}
              </span>
              {count > 0 && (
                <span className="px-2 py-0.5 rounded-full text-xs font-medium bg-primary/10 text-primary">
                  {count} items
                </span>
              )}
            </div>
          </div>
        </div>
        <a
          href={href}
          className="mt-4 w-full inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
        >
          View {title} →
        </a>
      </CardContent>
    </Card>
  );
}

export function Dashboard() {
  const [backendStatus, setBackendStatus] = React.useState<"connected" | "disconnected" | "checking">("checking");
  const [lastRunAt, setLastRunAt] = React.useState<string | null>(null);
  const [isLoading, setIsLoading] = React.useState(true);

  React.useEffect(() => {
    const checkBackend = async () => {
      try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/health`);
        if (response.ok) {
          const data = await response.json();
          setBackendStatus(data.database === "connected" ? "connected" : "disconnected");
        } else {
          setBackendStatus("disconnected");
        }
      } catch {
        setBackendStatus("disconnected");
      } finally {
        setIsLoading(false);
      }
    };

    const fetchLastRun = async () => {
      try {
        const response = await fetch(`${process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"}/api/pipeline-runs?limit=1`);
        if (response.ok) {
          const data = await response.json();
          if (data.length > 0) {
            setLastRunAt(data[0].started_at);
          }
        }
      } catch {
        // Ignore errors
      }
    };

    checkBackend();
    fetchLastRun();

    const interval = setInterval(() => {
      checkBackend();
      fetchLastRun();
    }, 30000);

    return () => clearInterval(interval);
  }, []);

  const stats = [
    {
      title: "Total Questions",
      value: "0",
      description: "Tracked across all sources",
      icon: <HelpCircle className="h-6 w-6" />,
      variant: "default" as const,
    },
    {
      title: "Brand Visibility",
      value: "0%",
      description: "Pilgrim share of voice",
      icon: <Target className="h-6 w-6" />,
      variant: "default" as const,
    },
    {
      title: "Active Clusters",
      value: "0",
      description: "Distinct question clusters",
      icon: <BarChart2 className="h-6 w-6" />,
      variant: "default" as const,
    },
    {
      title: "Pipeline Runs",
      value: "0",
      description: "Completed executions",
      icon: <History className="h-6 w-6" />,
      variant: "default" as const,
    },
  ];

  const navCards = [
    {
      title: "Brand Visibility",
      description: "Track Pilgrim and competitor mentions across AI models",
      href: "/visibility",
      icon: <BarChart2 className="h-5 w-5" />,
      status: "empty" as const,
    },
    {
      title: "Questions",
      description: "Explore clustered buyer questions from Reddit",
      href: "/questions",
      icon: <HelpCircle className="h-5 w-5" />,
      status: "empty" as const,
    },
    {
      title: "Competitors",
      description: "Monitor Minimalist, Mamaearth, The Derma Co, Plum, WOW",
      href: "/competitors",
      icon: <Users className="h-5 w-5" />,
      status: "empty" as const,
    },
    {
      title: "Citations",
      description: "Analyze sources cited in AI-generated answers",
      href: "/citations",
      icon: <Link2 className="h-5 w-5" />,
      status: "empty" as const,
    },
    {
      title: "Opportunities",
      description: "Find high-demand questions where Pilgrim is missing",
      href: "/opportunities",
      icon: <Lightbulb className="h-5 w-5" />,
      status: "empty" as const,
    },
    {
      title: "Content Studio",
      description: "Generate FAQ, blog, and comparison drafts",
      href: "/content",
      icon: <FileText className="h-5 w-5" />,
      status: "empty" as const,
    },
    {
      title: "Run History",
      description: "View pipeline execution history and logs",
      href: "/runs",
      icon: <History className="h-5 w-5" />,
      status: "empty" as const,
    },
    {
      title: "Settings",
      description: "Configure API keys, brands, and benchmark questions",
      href: "/settings",
      icon: <Settings className="h-5 w-5" />,
      status: "ready" as const,
    },
  ];

  return (
    <DashboardLayout
      backendStatus={backendStatus}
      lastRunAt={lastRunAt}
      isLoading={isLoading}
    >
      <div className="space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-3xl font-bold tracking-tight">GEO Radar</h1>
            <p className="text-muted-foreground mt-1">
              Generative Engine Optimization visibility intelligence for Pilgrim
            </p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant={backendStatus === "connected" ? "success" : backendStatus === "disconnected" ? "destructive" : "warning"}>
              {backendStatus === "connected" && <CheckCircle className="h-3 w-3 mr-1" />}
              {backendStatus === "disconnected" && <XCircle className="h-3 w-3 mr-1" />}
              {backendStatus === "checking" && <Loader2 className="h-3 w-3 mr-1 animate-spin" />}
              {backendStatus.charAt(0).toUpperCase() + backendStatus.slice(1)}
            </Badge>
          </div>
        </div>

        <Separator />

        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          {stats.map((stat, index) => (
            <StatCard key={index} {...stat} />
          ))}
        </div>

        <Separator />

        <div>
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-semibold">Modules</h2>
            <p className="text-sm text-muted-foreground">
              Connect data sources and configure pipeline to populate modules
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-4">
            {navCards.map((card, index) => (
              <NavCard key={index} {...card} />
            ))}
          </div>
        </div>

        <Separator />

        <Card>
          <CardHeader>
            <CardTitle>Getting Started</CardTitle>
            <CardDescription>
              Set up your data pipeline to start tracking GEO visibility
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="p-4 rounded-lg border bg-muted/50">
                <Server className="h-6 w-6 text-primary mb-2" />
                <h4 className="font-medium mb-1">1. Configure Backend</h4>
                <p className="text-sm text-muted-foreground">
                  Add DATABASE_URL, GEMINI_API_KEY, and Reddit credentials to backend/.env
                </p>
              </div>
              <div className="p-4 rounded-lg border bg-muted/50">
                <Database className="h-6 w-6 text-primary mb-2" />
                <h4 className="font-medium mb-1">2. Run Migrations</h4>
                <p className="text-sm text-muted-foreground">
                  Execute alembic upgrade head to create database schema
                </p>
              </div>
              <div className="p-4 rounded-lg border bg-muted/50">
                <Clock className="h-6 w-6 text-primary mb-2" />
                <h4 className="font-medium mb-1">3. Start Pipeline</h4>
                <p className="text-sm text-muted-foreground">
                  Trigger ingestion, clustering, and visibility analysis via API
                </p>
              </div>
            </div>
            <div className="pt-4 border-t flex gap-2">
              <a
                href="/settings"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
              >
                Open Settings
              </a>
              <a
                href="https://github.com"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-accent hover:text-accent-foreground transition-colors"
              >
                View Documentation
              </a>
            </div>
          </CardContent>
        </Card>
      </div>
    </DashboardLayout>
  );
}