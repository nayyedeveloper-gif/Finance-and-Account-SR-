/**
 * Customer-facing AC Gold piece label from kyat/pe/ywe.
 * Mirrors backend GoldAcItemLabel.
 */

export const AC_GOLD_LABEL_FALLBACK = "AC အပိုင်း";

function num(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function nonzero(value: number | null): value is number {
  return value !== null && Math.abs(value) > 1e-9;
}

function formatUnit(value: number): string {
  const trimmed = value.toFixed(4).replace(/\.?0+$/, "");
  return trimmed === "-0" ? "0" : trimmed;
}

export function goldAcItemLabel(weights: {
  original_k?: number | null;
  original_p?: number | null;
  original_y?: number | null;
  item_kyat?: number | null;
  item_pe?: number | null;
  item_ywe?: number | null;
} | null | undefined): string {
  if (!weights) return AC_GOLD_LABEL_FALLBACK;
  const kyat = num(weights.original_k ?? weights.item_kyat);
  const pe = num(weights.original_p ?? weights.item_pe);
  const ywe = num(weights.original_y ?? weights.item_ywe);
  const parts: string[] = [];
  if (nonzero(kyat)) parts.push(`${formatUnit(kyat)} ကျပ်`);
  if (nonzero(pe)) parts.push(`${formatUnit(pe)} ပဲ`);
  if (nonzero(ywe)) parts.push(`${formatUnit(ywe)} ရွေး`);
  if (parts.length === 0) return AC_GOLD_LABEL_FALLBACK;
  return `AC (${parts.join(" ")})`;
}

export interface AcGoldPickerRow {
  item_code?: string | null;
  display_label?: string | null;
  density_prefix?: string | null;
  original_gram?: number | null;
  closing_qty?: number | null;
  branch_id?: string | null;
  original_k?: number | null;
  original_p?: number | null;
  original_y?: number | null;
}

/** In-stock AC Gold rows for the active branch. */
export function filterAcGoldPickerRows(
  rows: AcGoldPickerRow[] | null | undefined,
  branchId?: string | null,
): AcGoldPickerRow[] {
  const branch = (branchId ?? "").trim();
  return (rows ?? []).filter((row) => {
    const code = row.item_code?.trim();
    if (!code) return false;
    if (!(Number(row.closing_qty ?? 0) > 0)) return false;
    if (branch && String(row.branch_id ?? "") !== branch) return false;
    return true;
  });
}
