"use client";

import * as React from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { CalendarIcon, ChevronLeftIcon, ChevronRightIcon, XIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { ymdToDmy, dmyToYmd } from "@/lib/format";

// Parse "YYYY-MM-DD" as a local date (new Date("YYYY-MM-DD") is UTC midnight
// and shifts a day in negative-offset timezones).
function parseYmdLocal(v: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d;
}

const WEEKDAYS = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"];
const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
];

export interface DatePickerProps {
  /** ISO date value (YYYY-MM-DD). Empty string means no date selected. */
  value?: string;
  /** Called with a YYYY-MM-DD string (or "" when cleared). */
  onChange: (value: string) => void;
  /** Optional placeholder for the text input. */
  placeholder?: string;
  /** Disable the input + picker. */
  disabled?: boolean;
  /** Extra classes for the text input. */
  className?: string;
  /** aria-label for the input. */
  "aria-label"?: string;
  /** id forwarded to the text input. */
  id?: string;
  /** name forwarded to the text input. */
  name?: string;
}

/**
 * DatePicker — a date input that displays the value as DD/MM/YYYY while
 * keeping the underlying value as YYYY-MM-DD (compatible with the backend
 * and existing state shapes).
 *
 * Users can either type the date as DD/MM/YYYY or pick from a calendar
 * popover.
 */
export function DatePicker({
  value,
  onChange,
  placeholder = "dd/mm/yyyy",
  disabled,
  className,
  id,
  name,
  ...rest
}: DatePickerProps) {
  const [open, setOpen] = React.useState(false);
  // The text shown in the input. Kept in DD/MM/YYYY form; synced from `value`.
  const [text, setText] = React.useState(() => ymdToDmy(value));
  // The month shown in the calendar popover.
  const today = React.useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  const [viewYear, setViewYear] = React.useState(today.getFullYear());
  const [viewMonth, setViewMonth] = React.useState(today.getMonth());
  const [viewMode, setViewMode] = React.useState<"days" | "months" | "years">("days");
  const [yearCursor, setYearCursor] = React.useState(viewYear - 5);

  React.useEffect(() => {
    if (open) setViewMode("days");
  }, [open]);

  React.useEffect(() => {
    if (viewMode === "years") setYearCursor(viewYear - 5);
  }, [viewMode, viewYear]);

  React.useEffect(() => {
    setText(ymdToDmy(value));
    // When a real value exists, jump the calendar to its month.
    if (value) {
      const d = parseYmdLocal(value);
      if (d) {
        setViewYear(d.getFullYear());
        setViewMonth(d.getMonth());
      }
    }
  }, [value]);

  const commitText = (raw: string) => {
    const ymd = dmyToYmd(raw);
    if (ymd) {
      onChange(ymd);
    } else if (raw.trim() === "") {
      onChange("");
    } else {
      // Invalid — revert to last valid value.
      setText(ymdToDmy(value));
    }
  };

  const selectedDate = React.useMemo(() => {
    if (!value) return null;
    return parseYmdLocal(value);
  }, [value]);

  const days = React.useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startWeekday = first.getDay();
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const cells: (Date | null)[] = [];
    for (let i = 0; i < startWeekday; i++) cells.push(null);
    for (let d = 1; d <= daysInMonth; d++) cells.push(new Date(viewYear, viewMonth, d));
    return cells;
  }, [viewYear, viewMonth]);

  const prevMonth = () => {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  };
  const nextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  };
  const prevYear = () => setViewYear((y) => y - 1);
  const nextYear = () => setViewYear((y) => y + 1);

  const pickDay = (d: Date) => {
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const ymd = `${yyyy}-${mm}-${dd}`;
    onChange(ymd);
    setOpen(false);
  };

  const isSameDay = (a: Date | null, b: Date | null) =>
    !!a && !!b &&
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  const yearOptions = React.useMemo(() => {
    return Array.from({ length: 12 }, (_, i) => yearCursor + i);
  }, [yearCursor]);

  const handlePickYear = (y: number) => {
    setViewYear(y);
    setViewMode("months");
  };

  const handlePickMonth = (m: number) => {
    setViewMonth(m);
    setViewMode("days");
  };

  return (
    <PopoverPrimitive.Root open={open} onOpenChange={setOpen}>
      <div className="relative flex items-center">
        <input
          id={id}
          name={name}
          type="text"
          inputMode="numeric"
          disabled={disabled}
          placeholder={placeholder}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={(e) => commitText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              (e.target as HTMLInputElement).blur();
            }
          }}
          aria-label={(rest as any)["aria-label"]}
          className={cn(
            "h-9 w-full min-w-0 rounded-lg border border-input bg-transparent px-3 py-1 pr-8 text-base transition-colors outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 md:text-sm dark:bg-input/30",
            className
          )}
        />
        <PopoverPrimitive.Trigger
          disabled={disabled}
          aria-label="Open calendar"
          className="absolute right-1.5 inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-50"
        >
          <CalendarIcon className="h-4 w-4" />
        </PopoverPrimitive.Trigger>
        {text && !disabled && (
          <button
            type="button"
            tabIndex={-1}
            aria-label="Clear date"
            onClick={() => {
              onChange("");
              setText("");
            }}
            className="absolute right-8 inline-flex h-6 w-6 items-center justify-center rounded text-muted-foreground hover:text-foreground"
          >
            <XIcon className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Positioner side="bottom" align="end" sideOffset={4} className="z-[200]">
          <PopoverPrimitive.Popup
            className="z-[200] w-64 origin-(--transform-origin) rounded-lg border border-input bg-popover p-3 text-popover-foreground shadow-md outline-none data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95"
          >
            {viewMode === "days" ? (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={prevMonth}
                    className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-muted"
                    aria-label="Previous month"
                  >
                    <ChevronLeftIcon className="h-4 w-4" />
                  </button>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setViewMode("months")}
                      className="text-sm font-medium hover:underline"
                    >
                      {MONTHS[viewMonth]}
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewMode("years")}
                      className="text-sm font-medium hover:underline"
                    >
                      {viewYear}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={nextMonth}
                    className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-muted"
                    aria-label="Next month"
                  >
                    <ChevronRightIcon className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-7 gap-0.5 text-center text-xs text-muted-foreground">
                  {WEEKDAYS.map((w) => (
                    <div key={w} className="py-1 font-medium">{w}</div>
                  ))}
                </div>
                <div className="grid grid-cols-7 gap-0.5">
                  {days.map((d, i) => {
                    if (!d) return <div key={i} />;
                    const selected = isSameDay(d, selectedDate);
                    const isToday = isSameDay(d, today);
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => pickDay(d)}
                        className={cn(
                          "h-8 rounded text-sm transition-colors hover:bg-muted",
                          selected && "bg-primary text-primary-foreground hover:bg-primary",
                          !selected && isToday && "ring-1 ring-primary/40",
                        )}
                      >
                        {d.getDate()}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : viewMode === "months" ? (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={prevYear}
                    className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-muted"
                    aria-label="Previous year"
                  >
                    <ChevronLeftIcon className="h-4 w-4" />
                  </button>
                  <span className="text-sm font-medium">{viewYear}</span>
                  <button
                    type="button"
                    onClick={nextYear}
                    className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-muted"
                    aria-label="Next year"
                  >
                    <ChevronRightIcon className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {MONTHS.map((m, i) => {
                    const selected = i === viewMonth;
                    return (
                      <button
                        key={m}
                        type="button"
                        onClick={() => handlePickMonth(i)}
                        className={cn(
                          "h-10 rounded text-sm transition-colors hover:bg-muted",
                          selected && "bg-primary text-primary-foreground hover:bg-primary"
                        )}
                      >
                        {m.slice(0, 3)}
                      </button>
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="mb-2 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setYearCursor((c) => c - 12)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-muted"
                    aria-label="Previous years"
                  >
                    <ChevronLeftIcon className="h-4 w-4" />
                  </button>
                  <span className="text-sm font-medium">
                    {yearOptions[0]} - {yearOptions[yearOptions.length - 1]}
                  </span>
                  <button
                    type="button"
                    onClick={() => setYearCursor((c) => c + 12)}
                    className="inline-flex h-7 w-7 items-center justify-center rounded hover:bg-muted"
                    aria-label="Next years"
                  >
                    <ChevronRightIcon className="h-4 w-4" />
                  </button>
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {yearOptions.map((y) => {
                    const selected = y === viewYear;
                    return (
                      <button
                        key={y}
                        type="button"
                        onClick={() => handlePickYear(y)}
                        className={cn(
                          "h-10 rounded text-sm transition-colors hover:bg-muted",
                          selected && "bg-primary text-primary-foreground hover:bg-primary"
                        )}
                      >
                        {y}
                      </button>
                    );
                  })}
                </div>
              </>
            )}
          </PopoverPrimitive.Popup>
        </PopoverPrimitive.Positioner>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  );
}
