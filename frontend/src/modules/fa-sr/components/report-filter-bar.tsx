"use client";

import { RotateCcw } from "lucide-react";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  REPORT_DATE_PRESETS,
  REPORT_FILTER_INPUT,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";
import { cn } from "@/lib/utils";

export type ReportBranchOption = {
  value: string;
  label: string;
  searchKeywords?: string;
};

export type ReportFilterBarProps = {
  branchId: string;
  fromDate: string;
  toDate: string;
  datePreset: ReportDatePresetKey | null;
  branchOptions: ReportBranchOption[];
  isBranchLocked: boolean;
  filtersActive: boolean;
  onBranchChange: (branchId: string) => void;
  onFromChange: (value: string) => void;
  onToChange: (value: string) => void;
  onPreset: (key: ReportDatePresetKey) => void;
  onReset: () => void;
};

export function ReportFilterBar({
  branchId,
  fromDate,
  toDate,
  datePreset,
  branchOptions,
  isBranchLocked,
  filtersActive,
  onBranchChange,
  onFromChange,
  onToChange,
  onPreset,
  onReset,
}: ReportFilterBarProps) {
  return (
    <FilterBar>
      <FilterField label="ဆိုင်အမှတ်" className="lg:col-span-3">
        <SearchableSelect
          value={branchId || "all"}
          onChange={(v) => onBranchChange(v === "all" ? "" : v)}
          options={branchOptions}
          placeholder="All Branches"
          searchThreshold={6}
          disabled={isBranchLocked}
        />
      </FilterField>
      <FilterField label="From" className="lg:col-span-2">
        <Input
          type="date"
          className={REPORT_FILTER_INPUT}
          value={fromDate}
          max={toDate}
          onChange={(e) => onFromChange(e.target.value)}
        />
      </FilterField>
      <FilterField label="To" className="lg:col-span-2">
        <Input
          type="date"
          className={REPORT_FILTER_INPUT}
          value={toDate}
          min={fromDate}
          onChange={(e) => onToChange(e.target.value)}
        />
      </FilterField>
      <div className="flex flex-wrap items-center gap-2 pt-1 lg:col-span-12">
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
            {preset.label}
          </button>
        ))}
        {filtersActive ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 shrink-0"
            onClick={onReset}
          >
            <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
            Reset
          </Button>
        ) : null}
      </div>
    </FilterBar>
  );
}
