import { cn } from "@/lib/utils";
import { DecimalInput } from "@/modules/fa-sr/components/decimal-input";
import { decompose } from "@/modules/fa-sr/components/gold-adjustment-model";

const numCls = "h-9 text-sm text-right tabular-nums";

/**
 * Editable weight row — kyat/pe/ywe ⇄ gram bi-directional (Excel-matched):
 * gram edits decompose via 1 ကျပ် = 16 ပဲ = 128 ရွေး = 16.329 ဂရမ်; part
 * edits recompose to gram rounded to 3 decimals.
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
  const parts = decompose(gram) ?? { kyat: 0, pe: 0, ywe: 0 };
  const setParts = (k: number | null, p: number | null, y: number | null) =>
    onGram(gramOf(k, p, y));
  if (!editable) {
    return (
      <tr className="border-b border-border/50">
        <td className="px-2 py-1.5 text-sm">{label}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">{gram == null ? "—" : parts.kyat}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">{gram == null ? "—" : parts.pe}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">{gram == null ? "—" : parts.ywe}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">{gram == null ? "—" : formatGram(gram)}</td>
      </tr>
    );
  }
  return (
    <tr className="border-b border-border/50">
      <td className="px-2 py-1.5 text-sm">{label}</td>
      <td className="w-16 px-1 py-1">
        <DecimalInput
          className={numCls}
          integer
          value={gram == null ? null : parts.kyat}
          onValue={(v) => setParts(v, parts.pe || null, parts.ywe || null)}
        />
      </td>
      <td className="w-16 px-1 py-1">
        <DecimalInput
          className={numCls}
          integer
          value={gram == null ? null : parts.pe}
          onValue={(v) => setParts(parts.kyat || null, v, parts.ywe || null)}
        />
      </td>
      <td className="w-16 px-1 py-1">
        <DecimalInput
          className={numCls}
          value={gram == null ? null : parts.ywe}
          onValue={(v) => setParts(parts.kyat || null, parts.pe || null, v)}
        />
      </td>
      <td className="w-24 px-1 py-1">
        <DecimalInput className={numCls} value={gram ?? null} onValue={onGram} />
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
