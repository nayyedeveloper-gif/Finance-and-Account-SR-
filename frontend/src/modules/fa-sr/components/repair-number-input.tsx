"use client";

import { useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { formatNum, round2 } from "@/modules/fa-sr/components/repair-model";

const TYPING_RE = /^-?\d*(\.\d*)?$/;

function formatTyping(raw: string): string {
  const negative = raw.startsWith("-");
  const unsigned = negative ? raw.slice(1) : raw;
  const [integer, fraction] = unsigned.split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const body = fraction === undefined ? grouped : `${grouped}.${fraction}`;
  return negative ? `-${body}` : body;
}

function parseTyping(raw: string): number | null {
  const trimmed = raw.replace(/,/g, "").trim();
  if (!trimmed || trimmed === "-" || trimmed === "." || trimmed === "-.") return null;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

export function RepairNumberInput({
  value,
  onChange,
  className,
  readOnly,
  step = 0.01,
}: {
  value: number | null | undefined;
  onChange: (value: number | null) => void;
  className?: string;
  readOnly?: boolean;
  step?: number;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const onChangeRef = useRef(onChange);
  const [draft, setDraft] = useState<string | null>(null);
  const [focused, setFocused] = useState(false);
  const shown = focused && draft != null ? draft : formatNum(round2(value) ?? value);
  onChangeRef.current = onChange;

  useEffect(() => {
    const node = wrapRef.current;
    if (!node || readOnly) return;
    const onFocusOut = (event: FocusEvent) => {
      if (node.contains(event.relatedTarget as Node | null)) return;
      const input = node.querySelector("input");
      const rounded = round2(parseTyping(input?.value ?? ""));
      setFocused(false);
      setDraft(null);
      onChangeRef.current(rounded);
    };
    node.addEventListener("focusout", onFocusOut);
    return () => node.removeEventListener("focusout", onFocusOut);
  }, [readOnly]);

  const adjust = (direction: 1 | -1) => {
    const current = parseTyping(draft ?? formatNum(value)) ?? 0;
    const rounded = round2(current + direction * step);
    setDraft(rounded == null ? "" : formatNum(rounded));
    onChange(rounded);
  };

  if (readOnly) {
    return <Input className={cn("text-right tabular-nums", className)} value={formatNum(round2(value) ?? value)} readOnly />;
  }

  return (
    <div ref={wrapRef} className="relative">
      <Input
        type="text"
        inputMode="decimal"
        className={cn("pr-8 text-right tabular-nums", className)}
        value={shown}
        onFocus={() => {
          setFocused(true);
          setDraft(formatNum(round2(value) ?? value));
        }}
        onChange={(event) => {
          const input = event.target;
          const raw = input.value.replace(/,/g, "");
          if (!TYPING_RE.test(raw)) return;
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
          onChange(parseTyping(raw));
          requestAnimationFrame(() => input.setSelectionRange(cursor, cursor));
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowUp") {
            event.preventDefault();
            adjust(1);
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            adjust(-1);
          }
        }}
      />
      <div className="absolute inset-y-0 right-0 flex w-7 flex-col justify-center border-l border-border/70">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Increase"
          className="flex h-1/2 w-full items-center justify-center text-muted-foreground hover:text-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjust(1)}
        >
          <ChevronUp className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Decrease"
          className="flex h-1/2 w-full items-center justify-center text-muted-foreground hover:text-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjust(-1)}
        >
          <ChevronDown className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
