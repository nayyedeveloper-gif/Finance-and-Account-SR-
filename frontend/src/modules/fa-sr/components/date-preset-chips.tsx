"use client";

import {
  REPORT_DATE_PRESETS,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";
import { trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

export function DatePresetChips({
  datePreset,
  onPreset,
  className,
}: {
  datePreset: ReportDatePresetKey | null;
  onPreset: (key: ReportDatePresetKey) => void;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-wrap items-center gap-2", className)}>
      {REPORT_DATE_PRESETS.map((preset) => (
        <button
          key={preset.key}
          type="button"
          onClick={() => onPreset(preset.key)}
          className={cn(
            "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
            datePreset === preset.key
              ? "border-primary bg-primary/10 text-primary"
              : "border-border/80 bg-background text-muted-foreground hover:bg-accent hover:text-foreground",
          )}
        >
          {trField(preset.label)}
        </button>
      ))}
    </div>
  );
}
