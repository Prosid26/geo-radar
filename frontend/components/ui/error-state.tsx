"use client";

import { AlertTriangle, RefreshCw } from "lucide-react";

export function ErrorState({
  title = "Unable to load live data",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div className="rounded-lg border border-[var(--accent-terracotta-border)] bg-[var(--accent-terracotta-tint)] p-6 text-center">
      <div className="mx-auto mb-3 flex h-9 w-9 items-center justify-center rounded-md border border-[var(--accent-terracotta-border)] bg-[var(--bg-surface)] text-[var(--accent-terracotta)]">
        <AlertTriangle className="h-4 w-4" />
      </div>
      <h3 className="text-sm font-semibold text-[var(--text-primary)]">{title}</h3>
      <p className="mt-1 font-mono text-xs text-[var(--text-secondary)] max-w-md mx-auto break-words">
        {message}
      </p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-4 inline-flex items-center gap-1.5 rounded-md bg-[var(--btn-primary-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--btn-primary-text)] hover:opacity-90 transition-opacity"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          Retry Request
        </button>
      )}
    </div>
  );
}
