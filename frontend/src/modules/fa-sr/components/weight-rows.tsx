"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import { DecimalInput } from "@/modules/fa-sr/components/decimal-input";
import { decompose } from "@/modules/fa-sr/components/gold-adjustment-model";

const numCls = "h-9 text-sm text-right tabular-nums";

type WeightParts = { kyat: number; pe: number; ywe: number };

function partsOf(gram: number | null | undefined): WeightParts {
  return decompose(gram) ?? { kyat: 0, pe: 0, ywe: 0 };
}

function sameGram(left: number | null | undefined, right: number | null | undefined): boolean {
  if (left == null && right == null) return true;
  if (left == null || right == null) return false;
  return Math.abs(left - right) < 1e-9;
}

/**
 * Editable weight row — kyat/pe/ywe ⇄ gram bi-directional (Excel-matched):
 * gram edits decompose via 1 ကျပ် = 16 ပဲ = 128 ရွေး = 16.329 ဂရမ်; part
 * edits recompose to gram. Typed decimals are kept as entered.
 */
export function ManualWeightRow({
  label,
  gram,
  editable,
  onGram,
  gramOf,
  formatGram = (gram) => gram.toFixed(3),
}: {
  label: React.ReactNode;
  gram: number | null | undefined;
  editable: boolean;
  onGram: (v: number | null) => void;
  gramOf: (
    kyat: number | null | undefined,
    pe: number | null | undefined,
    ywe: number | null | undefined,
  ) => number | null;
  formatGram?: (gram: number) => string;
}) {
  const [parts, setParts] = useState<WeightParts>(() => partsOf(gram));
  const [gramValue, setGramValue] = useState<number | null>(gram ?? null);
  const emittedGram = useRef<number | null | undefined>(undefined);

  useEffect(() => {
    if (emittedGram.current !== undefined && sameGram(gram, emittedGram.current)) return;
    setParts(partsOf(gram));
    setGramValue(gram ?? null);
  }, [gram]);

  const commitParts = (next: WeightParts) => {
    const nextGram = gramOf(next.kyat || null, next.pe || null, next.ywe || null);
    emittedGram.current = nextGram;
    setParts(next);
    setGramValue(nextGram);
    onGram(nextGram);
  };

  const commitGram = (next: number | null) => {
    emittedGram.current = next;
    setGramValue(next);
    setParts(partsOf(next));
    onGram(next);
  };

  if (!editable) {
    const shown = partsOf(gram);
    return (
      <tr className="border-b border-border/50">
        <td className="px-2 py-1.5 text-sm">{label}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">{gram == null ? "—" : shown.kyat}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">{gram == null ? "—" : shown.pe}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">{gram == null ? "—" : shown.ywe}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">{gram == null ? "—" : formatGram(gram)}</td>
      </tr>
    );
  }
  return (
    <tr className="border-b border-border/50">
      <td className="px-2 py-1.5 text-sm">{label}</td>
      <td className="w-20 px-1 py-1">
        <DecimalInput
          className={numCls}
          exact
          value={gramValue == null ? null : parts.kyat}
          onValue={(v) => commitParts({ ...parts, kyat: v ?? 0 })}
        />
      </td>
      <td className="w-20 px-1 py-1">
        <DecimalInput
          className={numCls}
          exact
          value={gramValue == null ? null : parts.pe}
          onValue={(v) => commitParts({ ...parts, pe: v ?? 0 })}
        />
      </td>
      <td className="w-20 px-1 py-1">
        <DecimalInput
          className={numCls}
          exact
          value={gramValue == null ? null : parts.ywe}
          onValue={(v) => commitParts({ ...parts, ywe: v ?? 0 })}
        />
      </td>
      <td className="w-28 px-1 py-1">
        <DecimalInput className={numCls} exact value={gramValue} onValue={commitGram} />
      </td>
    </tr>
  );
}

/** Computed weight row — shaded read-only, derived from a gram total. */
export function CalcWeightRow({
  label,
  gram,
  highlight = false,
  formatGram = (gram) => gram.toFixed(3),
}: {
  label: React.ReactNode;
  gram: number | null | undefined;
  highlight?: boolean;
  formatGram?: (gram: number) => string;
}) {
  const parts = decompose(gram);
  const cell = "px-2 py-1.5 text-right text-sm tabular-nums";
  return (
    <tr className={cn("border-b border-border/50", highlight && "bg-muted/30 font-medium")}>
      <td className="px-2 py-1.5 text-sm">{label}</td>
      <td className={cn(cell, "bg-muted/30")}>{parts ? parts.kyat : "—"}</td>
      <td className={cn(cell, "bg-muted/30")}>{parts ? parts.pe : "—"}</td>
      <td className={cn(cell, "bg-muted/30")}>{parts ? parts.ywe : "—"}</td>
      <td className={cn(cell, "bg-muted/30")}>{gram == null ? "—" : formatGram(gram)}</td>
    </tr>
  );
}
