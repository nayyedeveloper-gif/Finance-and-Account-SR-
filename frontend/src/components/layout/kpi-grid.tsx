import type { ReactNode } from "react";

import { TruncatedText } from "@/components/ui/truncated-text";
import { cn } from "@/lib/utils";

export function KpiGrid({
  columns = 4,
  children,
  className,
}: {
  columns?: 4 | 5;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-3",
        columns === 5
          ? "grid-cols-2 sm:grid-cols-3 lg:grid-cols-5"
          : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
        className,
      )}
    >
      {children}
    </div>
  );
}

const TONES = {
  default: "text-slate-900 dark:text-slate-100",
  emerald: "text-emerald-600 dark:text-emerald-400",
  rose: "text-rose-600 dark:text-rose-400",
  blue: "text-primary",
  amber: "text-amber-600 dark:text-amber-400",
} as const;

export function KpiCard({
  label,
  value,
  unit,
  tone = "default",
}: {
  label: ReactNode;
  value: ReactNode;
  unit?: string;
  tone?: keyof typeof TONES;
}) {
  return (
    <div className="flex min-w-0 flex-col justify-between gap-2 overflow-hidden rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-xs dark:border-slate-800/80 dark:bg-slate-900/50 dark:shadow-none">
      <TruncatedText className="whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400">
        {label}
      </TruncatedText>
      <div className="flex min-w-0 items-baseline gap-1.5">
        <TruncatedText
          className={cn(
            "min-w-0 text-lg font-bold tabular-nums tracking-tight sm:text-xl",
            TONES[tone],
          )}
        >
          {value}
        </TruncatedText>
        {unit ? (
          <span className="shrink-0 text-xs font-medium text-slate-500 dark:text-slate-400">
            {unit}
          </span>
        ) : null}
      </div>
    </div>
  );
}
