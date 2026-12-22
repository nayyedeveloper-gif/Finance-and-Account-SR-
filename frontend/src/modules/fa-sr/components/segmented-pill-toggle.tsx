import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface SegmentedPillToggleOption {
  value: string;
  label: ReactNode;
}

interface SegmentedPillToggleProps {
  options: readonly SegmentedPillToggleOption[];
  value: string | null | undefined;
  onChange: (value: string) => void;
  disabled?: boolean;
  /**
   * compact — small pills for card headers / inline cells (NRC, Paid Type style).
   * wide    — full-width h-9 control matching input height (Online/Offline style).
   */
  variant?: "compact" | "wide";
  /** Stretch to the container width with equal-width segments. */
  fill?: boolean;
  /**
   * When nothing is stored, highlight the first option.
   * Turn off when an empty value means the user has not chosen yet.
   */
  selectFirstWhenEmpty?: boolean;
  className?: string;
}

/** Exclusive 2+ option pill toggle — one option always selected. */
export function SegmentedPillToggle({
  options,
  value,
  onChange,
  disabled = false,
  variant = "compact",
  fill = false,
  selectFirstWhenEmpty = true,
  className,
}: SegmentedPillToggleProps) {
  const wide = variant === "wide";
  // If nothing stored yet, highlight the first option (e.g. Operation Sale).
  const selected =
    value && options.some((o) => o.value === value)
      ? value
      : selectFirstWhenEmpty
        ? (options[0]?.value ?? "")
        : "";

  return (
    <div
      className={cn(
        "flex rounded-md border border-border/70 p-0.5",
        wide ? "h-9 w-full text-xs" : "text-[11px]",
        !wide && fill && "w-full",
        className,
      )}
      role="group"
    >
      {options.map((opt) => (
        <button
          key={opt.value}
          type="button"
          disabled={disabled}
          onClick={() => onChange(opt.value)}
          className={cn(
            "rounded font-medium transition-colors",
            wide ? "min-w-0 flex-1 px-1.5 text-center leading-tight sm:px-2" : "px-2 py-0.5",
            !wide && fill && "flex-1",
            selected === opt.value
              ? "bg-primary/15 text-primary"
              : "text-muted-foreground hover:bg-muted/50",
            disabled && "cursor-default",
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
