import type {
  FaSrGoldAdjustment,
  FaSrGoldAdjustmentInput,
} from "@/modules/fa-sr/types";

export type DraftRow = FaSrGoldAdjustmentInput & {
  id?: string;
  clientKey: string;
  inventory_branch?: string | null;
  original_gram?: number | null;
  finish_gram?: number | null;
  adj_kyat?: number | null;
  adj_pe?: number | null;
  adj_ywe?: number | null;
  adj_gram?: number | null;
};

const GRAM_PER_KYAT = 16.329;

/** Excel: ((((ywe/8)+pe)/16)+kyat)*16.329 ; null when all parts blank. */
function gramOf(
  kyat: number | null | undefined,
  pe: number | null | undefined,
  ywe: number | null | undefined,
): number | null {
  if (kyat == null && pe == null && ywe == null) return null;
  return (((Number(ywe ?? 0) / 8) + Number(pe ?? 0)) / 16 + Number(kyat ?? 0)) * GRAM_PER_KYAT;
}

/** Excel TRUNC-style decomposition of gram → kyat/pe/ywe. */
export function decompose(gram: number | null | undefined): { kyat: number; pe: number; ywe: number } | null {
  if (gram == null) return null;
  const kyatTotal = Number(gram) / GRAM_PER_KYAT;
  const kyat = Math.trunc(kyatTotal);
  const peTotal = (kyatTotal - kyat) * 16;
  const pe = Math.trunc(peTotal);
  const ywe = Number(((peTotal - pe) * 8).toFixed(3));
  return { kyat, pe, ywe };
}

export function withFormulas(row: DraftRow): DraftRow {
  const originalGram = gramOf(row.original_kyat, row.original_pe, row.original_ywe);
  const finishGram = gramOf(row.finish_kyat, row.finish_pe, row.finish_ywe);
  const adjGram =
    finishGram == null && originalGram == null
      ? null
      : Number(finishGram ?? 0) - Number(originalGram ?? 0);
  const adjParts = decompose(adjGram);
  return {
    ...row,
    original_gram: originalGram,
    finish_gram: finishGram,
    adj_kyat: adjParts?.kyat ?? null,
    adj_pe: adjParts?.pe ?? null,
    adj_ywe: adjParts?.ywe ?? null,
    adj_gram: adjGram,
  };
}

export function emptyDraft(sortOrder = 10): DraftRow {
  const today = new Date().toISOString().slice(0, 10);
  return withFormulas({
    clientKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    sort_order: sortOrder,
    adjustment_date: today,
    repair_invoice: null,
    item_code: null,
    inventory_id: null,
    item_category: null,
    original_kyat: null,
    original_pe: null,
    original_ywe: null,
    finish_kyat: null,
    finish_pe: null,
    finish_ywe: null,
    remark: null,
  });
}

export function fromApi(row: FaSrGoldAdjustment): DraftRow {
  return withFormulas({
    id: row.id,
    clientKey: row.id,
    sort_order: row.sort_order ?? 0,
    adjustment_date: row.adjustment_date ?? null,
    repair_invoice: row.repair_invoice ?? null,
    item_code: row.item_code ?? null,
    inventory_id: row.inventory_id ?? null,
    inventory_branch: row.inventory
      ? (row.inventory.stock_branch ?? row.inventory.internal_purchase ?? null)
      : null,
    item_category: row.item_category ?? null,
    original_kyat: row.original_kyat ?? null,
    original_pe: row.original_pe ?? null,
    original_ywe: row.original_ywe ?? null,
    finish_kyat: row.finish_kyat ?? null,
    finish_pe: row.finish_pe ?? null,
    finish_ywe: row.finish_ywe ?? null,
    remark: row.remark ?? null,
  });
}

export function parseNum(raw: string): number | null {
  const v = raw.trim().replace(/,/g, "");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function formatNum(value: number | null | undefined, money = false): string {
  if (value == null || !Number.isFinite(Number(value))) return "";
  const v = Math.abs(Number(value)) < 1e-9 ? 0 : Number(value);
  if (money) {
    return v.toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function payloadOf(row: DraftRow): Partial<FaSrGoldAdjustmentInput> {
  return {
    sort_order: row.sort_order,
    adjustment_date: row.adjustment_date || null,
    repair_invoice: row.repair_invoice || null,
    item_code: row.item_code || null,
    inventory_id: row.inventory_id || null,
    item_category: row.item_category || null,
    original_kyat: row.original_kyat,
    original_pe: row.original_pe,
    original_ywe: row.original_ywe,
    finish_kyat: row.finish_kyat,
    finish_pe: row.finish_pe,
    finish_ywe: row.finish_ywe,
    remark: row.remark || null,
  };
}

export function adjustmentDetailPath(
  id: string | "new",
  mode: "view" | "edit" = "view",
) {
  if (id === "new") return "/dashboard/fa-sr/adjustment-gold/new";
  return `/dashboard/fa-sr/adjustment-gold/${id}?mode=${mode}`;
}
