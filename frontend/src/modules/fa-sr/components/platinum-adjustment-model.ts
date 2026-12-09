import type {
  FaSrPlatinumAdjustment,
  FaSrPlatinumAdjustmentInput,
} from "@/modules/fa-sr/types";

export type DraftRow = FaSrPlatinumAdjustmentInput & {
  id?: string;
  clientKey: string;
  inventory_branch?: string | null;
  adj_gram?: number | null;
};

/** Excel: Adjustment Gram = Repair Finish Gram − Original Gram. */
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
    adj_gram: excelDiff(row.finish_gram, row.original_gram),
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
    original_gram: null,
    finish_gram: null,
    remark: null,
  });
}

export function fromApi(row: FaSrPlatinumAdjustment): DraftRow {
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
    original_gram: row.original_gram ?? null,
    finish_gram: row.finish_gram ?? null,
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

export function payloadOf(row: DraftRow): Partial<FaSrPlatinumAdjustmentInput> {
  return {
    sort_order: row.sort_order,
    adjustment_date: row.adjustment_date || null,
    repair_invoice: row.repair_invoice || null,
    item_code: row.item_code || null,
    inventory_id: row.inventory_id || null,
    item_category: row.item_category || null,
    original_gram: row.original_gram,
    finish_gram: row.finish_gram,
    remark: row.remark || null,
  };
}

export function adjustmentDetailPath(
  id: string | "new",
  mode: "view" | "edit" = "view",
) {
  if (id === "new") return "/dashboard/fa-sr/adjustment-platinum/new";
  return `/dashboard/fa-sr/adjustment-platinum/${id}?mode=${mode}`;
}
