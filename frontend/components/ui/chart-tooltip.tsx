"use client";

import * as React from "react";
import { useTheme } from "@/components/ui/theme-provider";

export interface TooltipPayloadItem {
  name?: string | number;
  value?: string | number | Array<string | number>;
  color?: string;
  dataKey?: string | number;
  payload?: Record<string, unknown>;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  label?: string | number;
  labelFormatter?: (label: string | number | undefined, payload: TooltipPayloadItem[]) => React.ReactNode;
  valueFormatter?: (value: number, name: string, item: TooltipPayloadItem) => string;
  metaFormatter?: (payload: Record<string, unknown>) => React.ReactNode;
}

export function ChartTooltip({
  active,
  payload,
  label,
  labelFormatter,
  valueFormatter,
  metaFormatter,
}: ChartTooltipProps) {
  const { theme } = useTheme();
  const isDark = theme === "dark";

  if (!active || !payload || payload.length === 0) {
    return null;
  }

  const firstPayload = payload[0]?.payload || {};
  const header = labelFormatter ? labelFormatter(label, payload) : label;
  const meta = metaFormatter ? metaFormatter(firstPayload) : null;

  return (
    <div
      className={`min-w-[168px] rounded-md border px-3 py-2.5 shadow-lg ${
        isDark
          ? "border-[#2C4A50] bg-[#0B1618] text-[#F1F6F5]"
          : "border-[#E0DAD0] bg-[#FFFFFF] text-[#0E2023]"
      }`}
    >
      {header !== undefined && header !== null && header !== "" && (
        <div
          className={`mb-1.5 border-b pb-1.5 text-[11.5px] font-semibold tracking-tight ${
            isDark
              ? "border-[#1E3439] text-[#F1F6F5]"
              : "border-[#E0DAD0] text-[#0E2023]"
          }`}
        >
          {header}
        </div>
      )}

      <div className="space-y-1">
        {payload.map((item, idx) => {
          const rawVal = Array.isArray(item.value) ? item.value[0] : item.value;
          const numVal = typeof rawVal === "number" ? rawVal : Number(rawVal);
          const displayName = String(item.name ?? item.dataKey ?? "");
          const displayVal =
            valueFormatter && !Number.isNaN(numVal)
              ? valueFormatter(numVal, displayName, item)
              : typeof rawVal === "number"
              ? `${rawVal.toFixed(1)}`
              : String(rawVal ?? "—");

          return (
            <div
              key={`${displayName}-${idx}`}
              className="flex items-center justify-between gap-4 font-mono text-[11.5px] tabular-nums"
            >
              <span className="inline-flex items-center gap-1.5 min-w-0">
                <span
                  className="h-2 w-2 shrink-0 rounded-full"
                  style={{
                    backgroundColor:
                      item.color || (isDark ? "#26C6C1" : "#00767A"),
                  }}
                />
                <span
                  className={`truncate ${
                    isDark ? "text-[#9DB3B6]" : "text-[#475B5E]"
                  }`}
                >
                  {displayName}
                </span>
              </span>
              <span
                className={`font-semibold ${
                  isDark ? "text-[#F1F6F5]" : "text-[#0E2023]"
                }`}
              >
                {displayVal}
              </span>
            </div>
          );
        })}
      </div>

      {meta && (
        <div
          className={`mt-2 border-t pt-1.5 font-mono text-[10px] tabular-nums ${
            isDark
              ? "border-[#1E3439] text-[#9DB3B6]"
              : "border-[#E0DAD0] text-[#738588]"
          }`}
        >
          {meta}
        </div>
      )}
    </div>
  );
}

