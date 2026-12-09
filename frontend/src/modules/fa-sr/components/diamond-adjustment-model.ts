import type {
  FaSrDiamondAdjustment,
  FaSrDiamondAdjustmentInput,
} from "@/modules/fa-sr/types";

export type DraftRow = FaSrDiamondAdjustmentInput & {
  id?: string;
  clientKey: string;
  inventory_branch?: string | null;
  adj_diamond_qty?: number | null;
  adj_gem_qty?: number | null;
  adj_diamond_carat?: number | null;
  adj_gem_carat?: number | null;
  adj_total_gram?: number | null;
  adj_amount?: number | null;
};

export const SUB_HEADERS = [
  "Diamond Qty",
  "Gem Qty",
  "Diamond Carat",
  "Gem Carat",
  "Total Gram",
  "Amount",
] as const;

export const FINISH_FIELDS = [
  ["finish_diamond_qty", "Diamond Qty"],
  ["finish_gem_qty", "Gem Qty"],
  ["finish_diamond_carat", "Diamond Carat"],
  ["finish_gem_carat", "Gem Carat"],
  ["finish_total_gram", "Total Gram"],
  ["finish_amount", "Amount"],
] as const;

/** Excel: Adjustment = Repair Finish − Original. */
function excelDiff(
  finish: number | null | undefined,
  original: number | null | undefined,
): number | null {
  if (finish == null && original == null) return null;
  return Number(finish ?? 0) - Number(original ?? 0);
}

export function withFormulas(row: DraftRow): DraftRow {
  return {
    ...row,
    adj_diamond_qty: excelDiff(row.finish_diamond_qty, row.original_diamond_qty),
    adj_gem_qty: excelDiff(row.finish_gem_qty, row.original_gem_qty),
    adj_diamond_carat: excelDiff(row.finish_diamond_carat, row.original_diamond_carat),
    adj_gem_carat: excelDiff(row.finish_gem_carat, row.original_gem_carat),
    adj_total_gram: excelDiff(row.finish_total_gram, row.original_total_gram),
    adj_amount: excelDiff(row.finish_amount, row.original_amount),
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
    original_diamond_qty: null,
    original_gem_qty: null,
    original_diamond_carat: null,
    original_gem_carat: null,
    original_total_gram: null,
    original_amount: null,
    finish_diamond_qty: null,
    finish_gem_qty: null,
    finish_diamond_carat: null,
    finish_gem_carat: null,
    finish_total_gram: null,
    finish_amount: null,
    remark: null,
  });
}

export function fromApi(row: FaSrDiamondAdjustment): DraftRow {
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
    original_diamond_qty: row.original_diamond_qty ?? null,
    original_gem_qty: row.original_gem_qty ?? null,
    original_diamond_carat: row.original_diamond_carat ?? null,
    original_gem_carat: row.original_gem_carat ?? null,
    original_total_gram: row.original_total_gram ?? null,
    original_amount: row.original_amount ?? null,
    finish_diamond_qty: row.finish_diamond_qty ?? null,
    finish_gem_qty: row.finish_gem_qty ?? null,
    finish_diamond_carat: row.finish_diamond_carat ?? null,
    finish_gem_carat: row.finish_gem_carat ?? null,
    finish_total_gram: row.finish_total_gram ?? null,
    finish_amount: row.finish_amount ?? null,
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
  if (value == null || Number.isNaN(Number(value))) return "";
  if (money) {
    return Number(value).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function payloadOf(row: DraftRow): Partial<FaSrDiamondAdjustmentInput> {
  return {
    sort_order: row.sort_order,
    adjustment_date: row.adjustment_date || null,
    repair_invoice: row.repair_invoice || null,
    item_code: row.item_code || null,
    inventory_id: row.inventory_id || null,
    item_category: row.item_category || null,
    original_diamond_qty: row.original_diamond_qty,
    original_gem_qty: row.original_gem_qty,
    original_diamond_carat: row.original_diamond_carat,
    original_gem_carat: row.original_gem_carat,
    original_total_gram: row.original_total_gram,
    original_amount: row.original_amount,
    finish_diamond_qty: row.finish_diamond_qty,
    finish_gem_qty: row.finish_gem_qty,
    finish_diamond_carat: row.finish_diamond_carat,
    finish_gem_carat: row.finish_gem_carat,
    finish_total_gram: row.finish_total_gram,
    finish_amount: row.finish_amount,
    remark: row.remark || null,
  };
}

export function adjustmentDetailPath(
  id: string | "new",
  mode: "view" | "edit" = "view",
) {
  if (id === "new") return "/dashboard/fa-sr/adjustment-diamond/new";
  return `/dashboard/fa-sr/adjustment-diamond/${id}?mode=${mode}`;
}
