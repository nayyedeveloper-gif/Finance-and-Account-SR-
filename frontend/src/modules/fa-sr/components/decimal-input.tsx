import { useEffect, useRef, useState } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const DECIMAL_RE = /^-?\d*(\.\d*)?$/;
const INTEGER_RE = /^-?\d*$/;

function roundTo(value: number | null | undefined, digits: number): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

function grouped(value: number | null | undefined, digits: number | "exact"): string {
  if (value == null || Number.isNaN(value)) return "";
  return new Intl.NumberFormat("en-US", {
    maximumFractionDigits: digits === "exact" ? 20 : digits,
  }).format(value);
}

/** Re-group "566666.36" -> "566,666.36" while the user types. */
function formatTyping(raw: string): string {
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [integer, fraction] = unsigned.split(".");
  const digits = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = fraction === undefined ? digits : `${digits}.${fraction}`;
  return negative ? `-${body}` : body;
}

function parseTyping(raw: string): number | null {
  const trimmed = raw.replace(/,/g, "").trim();
  if (!trimmed || trimmed === "-" || trimmed === "." || trimmed === "-.") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

/**
 * Shared F&A (SR) number field: right-aligned and comma-grouped while typing
 * and when idle. Amounts round to 2 decimals on blur. Weight units use
 * `exact` so values such as 2.5896 are kept as entered.
 * Keeps the user's raw text while focused so transient typing ("0.", "-")
 * is never mangled; commits the parsed number on every keystroke so dependent
 * calculations stay live.
 */
export function DecimalInput({
  value,
  onValue,
  className,
  integer = false,
  exact = false,
  placeholder,
  disabled,
  readOnly,
  dataFerr,
  unit,
}: {
  value: number | null | undefined;
  onValue: (v: number | null) => void;
  className?: string;
  integer?: boolean;
  /** Keep the typed decimals. Used for ကျပ်, ပဲ, ရွေး, and ဂရမ်. */
  exact?: boolean;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  dataFerr?: string;
  unit?: string;
}) {
  const digits = integer ? 0 : exact ? "exact" : 2;
  const typingRe = integer ? INTEGER_RE : DECIMAL_RE;
  const wrapRef = useRef<HTMLDivElement>(null);
  const onValueRef = useRef(onValue);
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const shown = focused && draft != null ? draft : grouped(value, digits);
  onValueRef.current = onValue;

  useEffect(() => {
    const node = wrapRef.current;
    if (!node || disabled || readOnly) return;
    const onFocusOut = (event: FocusEvent) => {
      if (node.contains(event.relatedTarget as Node | null)) return;
      const input = node.querySelector("input");
      const parsed = parseTyping(input?.value ?? "");
      const committed = integer
        ? parsed == null
          ? null
          : Math.trunc(parsed)
        : exact
          ? parsed
          : roundTo(parsed, 2);
      setFocused(false);
      setDraft(null);
      onValueRef.current(committed);
    };
    node.addEventListener("focusout", onFocusOut);
    return () => node.removeEventListener("focusout", onFocusOut);
  }, [disabled, readOnly, integer, exact]);

  if (disabled || readOnly) {
    return (
      <Input
        data-ferr={dataFerr}
        className={cn("text-right tabular-nums", className)}
        value={grouped(value, digits)}
        placeholder={placeholder}
        readOnly
        disabled={disabled}
      />
    );
  }

  return (
    <div ref={wrapRef} className="relative" data-ferr={dataFerr}>
      <Input
        type="text"
        inputMode="decimal"
        className={cn(unit ? "pr-10" : "pr-2", "text-right tabular-nums", className)}
        placeholder={placeholder}
        value={shown}
        onFocus={() => {
          setFocused(true);
          setDraft(grouped(value, digits));
        }}
        onChange={(event) => {
          const input = event.target;
          const raw = input.value.replace(/,/g, "");
          if (!typingRe.test(raw)) return;
          const position = input.selectionStart ?? input.value.length;
          const charactersBeforeCursor = input.value.slice(0, position).replace(/,/g, "").length;
          const formatted = formatTyping(raw);
          let cursor = 0;
          let characters = 0;
          while (cursor < formatted.length && characters < charactersBeforeCursor) {
            if (formatted[cursor] !== ",") characters++;
            cursor++;
          }
          setFocused(true);
          setDraft(formatted);
          const parsed = parseTyping(raw);
          onValue(integer && parsed != null ? Math.trunc(parsed) : parsed);
          requestAnimationFrame(() => input.setSelectionRange(cursor, cursor));
        }}
      />
      {unit ? (
        <span className="pointer-events-none absolute inset-y-0 right-2 flex items-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {unit}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Variant for form state kept as raw text ("*Text" fields): the parent stores
 * an ungrouped numeric string while the field shows the same grouped,
 * right-aligned UI as {@link DecimalInput}.
 */
export function DecimalTextInput({
  value,
  onValue,
  className,
  integer = false,
  exact = false,
  placeholder,
  disabled,
  readOnly,
  dataFerr,
  unit,
}: {
  value: string;
  onValue: (v: string) => void;
  className?: string;
  integer?: boolean;
  exact?: boolean;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  dataFerr?: string;
  unit?: string;
}) {
  return (
    <DecimalInput
      value={parseTyping(value)}
      onValue={(n) => onValue(n == null ? "" : String(n))}
      className={className}
      integer={integer}
      exact={exact}
      placeholder={placeholder}
      disabled={disabled}
      readOnly={readOnly}
      dataFerr={dataFerr}
      unit={unit}
    />
  );
}
