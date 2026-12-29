"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { lookupEmployees } from "@/modules/fa-sr/hooks";
import type { FaSrEmployeeLookup } from "@/modules/fa-sr/types";
import { cn } from "@/lib/utils";

/** HR position mapped to the "Key Account Sale" operation group. */
export const BRAND_AMBASSADOR_POSITION = "Brand Ambassador";

export interface EmployeeSearchSelectProps {
  /** Saved employee display name (cashier_name / branch_manager_name / sale_name). */
  value: string | null | undefined;
  onChange: (name: string | null) => void;
  /** Fires with the picked row (position etc.) so callers can auto-map related fields. */
  onPick?: (row: FaSrEmployeeLookup) => void;
  /** Restrict dropdown results to these positions (e.g. ["Brand Ambassador"]). */
  allowedPositions?: string[];
  /** Hide these positions from dropdown results. */
  excludedPositions?: string[];
  disabled?: boolean;
  placeholder?: string;
  className?: string;
  id?: string;
}

/**
 * Async searchable combobox for HR employees.
 * Searches by employee_code or English name via the backend proxy;
 * persists only the employee name into existing voucher/invoice columns.
 */
export function EmployeeSearchSelect({
  value,
  onChange,
  onPick,
  allowedPositions,
  excludedPositions,
  disabled = false,
  placeholder = "Search ID or name…",
  className,
  id,
}: EmployeeSearchSelectProps) {
  const listId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<FaSrEmployeeLookup[]>([]);
  const [loading, setLoading] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const reqSeq = useRef(0);

  // External value changes (edit load / invoice lookup) — drop stale code badge.
  useEffect(() => {
    setSelectedCode((prev) => {
      if (!value) return null;
      if (prev && results.some((r) => r.employee_code === prev && r.name === value)) {
        return prev;
      }
      return null;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only react to value
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const term = query.trim();
    if (!term) {
      setResults([]);
      setLoading(false);
      return;
    }
    const seq = ++reqSeq.current;
    setLoading(true);
    const timer = window.setTimeout(() => {
      void lookupEmployees(term).then((rows) => {
        if (seq !== reqSeq.current) return;
        setResults(rows);
        setHighlight(0);
        setLoading(false);
      });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query, open]);

  const pick = useCallback(
    (row: FaSrEmployeeLookup) => {
      setSelectedCode(row.employee_code || null);
      onChange(row.name || null);
      onPick?.(row);
      setOpen(false);
      setQuery("");
      setResults([]);
      inputRef.current?.blur();
    },
    [onChange, onPick],
  );

  const clear = useCallback(() => {
    setSelectedCode(null);
    onChange(null);
    setQuery("");
    setResults([]);
    setOpen(false);
  }, [onChange]);

  // Operation-group scoping: restrict which positions the dropdown may offer.
  const visibleResults = results.filter(
    (r) =>
      (!allowedPositions || allowedPositions.includes(r.position ?? "")) &&
      (!excludedPositions || !excludedPositions.includes(r.position ?? "")),
  );

  const showDropdown = open && !disabled;
  const emptyMsg =
    query.trim() === ""
      ? "Type employee ID or name"
      : loading
        ? "Searching…"
        : "No employees found";

  return (
    <div ref={rootRef} className={cn("relative w-full", className)}>
      <div
        className={cn(
          "flex h-9 items-center gap-1.5 rounded-md border border-input bg-card px-2 shadow-sm dark:bg-input/30",
          disabled && "cursor-not-allowed opacity-50",
          open && "border-blue-500 ring-2 ring-blue-500/20",
        )}
      >
        <Search className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        <input
          ref={inputRef}
          id={id}
          type="text"
          disabled={disabled}
          autoComplete="off"
          role="combobox"
          aria-expanded={showDropdown}
          aria-controls={listId}
          aria-autocomplete="list"
          placeholder={value ? undefined : placeholder}
          value={open ? query : value ?? ""}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!open) setOpen(true);
          }}
          onFocus={() => {
            if (disabled) return;
            setOpen(true);
            setQuery("");
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              setOpen(false);
              setQuery("");
              return;
            }
            if (!showDropdown || visibleResults.length === 0) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHighlight((h) => (h + 1) % visibleResults.length);
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHighlight((h) => (h - 1 + visibleResults.length) % visibleResults.length);
            } else if (e.key === "Enter") {
              e.preventDefault();
              const row = visibleResults[highlight];
              if (row) pick(row);
            }
          }}
          className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        />
        {loading && open ? <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-muted-foreground" /> : null}
        {!disabled && value ? (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Clear"
            className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            onMouseDown={(e) => e.preventDefault()}
            onClick={clear}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>

      {!open && value && selectedCode ? (
        <p className="mt-1 truncate text-[11px] text-muted-foreground">
          <span className="font-medium text-foreground/80">{selectedCode}</span>
        </p>
      ) : null}

      {showDropdown ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-[220] mt-1 max-h-64 w-full overflow-y-auto rounded-md border bg-popover py-1 text-popover-foreground shadow-md"
        >
          {visibleResults.length === 0 ? (
            <li className="px-3 py-4 text-center text-sm text-muted-foreground">{emptyMsg}</li>
          ) : (
            visibleResults.map((row, idx) => {
              const secondary = [row.position, row.branch].filter(Boolean).join(" · ");
              return (
                <li
                  key={`${row.employee_code}-${row.name}-${idx}`}
                  role="option"
                  aria-selected={idx === highlight}
                  className={cn(
                    "cursor-pointer px-3 py-2 text-sm",
                    idx === highlight ? "bg-accent text-accent-foreground" : "hover:bg-muted/60",
                  )}
                  onMouseEnter={() => setHighlight(idx)}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    pick(row);
                  }}
                >
                  <div className="font-medium leading-snug">
                    {row.employee_code ? (
                      <>
                        <span className="tabular-nums">{row.employee_code}</span>
                        <span className="text-muted-foreground"> — </span>
                      </>
                    ) : null}
                    {row.name || "—"}
                  </div>
                  {secondary ? (
                    <div className="mt-0.5 text-[11px] text-muted-foreground">{secondary}</div>
                  ) : null}
                </li>
              );
            })
          )}
        </ul>
      ) : null}
    </div>
  );
}
