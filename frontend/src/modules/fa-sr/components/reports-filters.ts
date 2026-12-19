import type {
  FaSrGoldBalanceRow,
  FaSrPlatinumBalanceRow,
  FaSrReportBalanceRow,
  FaSrReportMovementRow,
  FaSrReportPriceRangeData,
} from "@/modules/fa-sr/types";

export const REPORT_EMPTY_MESSAGE =
  "No data found for the selected branch and date range.";

const isNonZero = (n: number | null | undefined): boolean => Number(n || 0) !== 0;

/** Report-1: keep categories with any non-zero Qty / Amount / Gram. */
export function priceRangeRowHasData(
  r: FaSrReportPriceRangeData["rows"][number],
): boolean {
  if (isNonZero(r.total_qty) || isNonZero(r.total_amount)) return true;
  return r.buckets.some((b) => isNonZero(b.qty) || isNonZero(b.amount));
}

export function filterPriceRangeRows(
  rows: FaSrReportPriceRangeData["rows"],
): FaSrReportPriceRangeData["rows"] {
  return rows.filter(priceRangeRowHasData);
}

/** Report-2: keep categories with any non-zero movement / balance cell. */
export function movementRowHasData(
  r: Omit<FaSrReportMovementRow, "category"> | FaSrReportMovementRow,
): boolean {
  if (
    isNonZero(r.opening) ||
    isNonZero(r.total_purchase) ||
    isNonZero(r.total_sale) ||
    isNonZero(r.melting) ||
    isNonZero(r.recreation) ||
    isNonZero(r.sold) ||
    isNonZero(r.closing)
  ) {
    return true;
  }
  return (
    Object.values(r.purchase ?? {}).some(isNonZero) ||
    Object.values(r.sale ?? {}).some(isNonZero)
  );
}

export function filterMovementRows(
  rows: FaSrReportMovementRow[],
): FaSrReportMovementRow[] {
  return rows.filter(movementRowHasData);
}

/** Report-3 Diamond: keep categories with any non-zero closing Qty / Amount. */
export function diamondBalanceRowHasData(r: FaSrReportBalanceRow): boolean {
  return (["diamond", "gia", "gem", "total"] as const).some(
    (k) => isNonZero(r[k].qty) || isNonZero(r[k].amount),
  );
}

export function filterDiamondBalanceRows(
  rows: FaSrReportBalanceRow[],
): FaSrReportBalanceRow[] {
  return rows.filter(diamondBalanceRowHasData);
}

/** Report-3 Platinum: keep categories with any non-zero closing Qty / Gram / Amount. */
export function platinumBalanceRowHasData(r: FaSrPlatinumBalanceRow): boolean {
  return (
    isNonZero(r.platinum.qty) ||
    isNonZero(r.platinum.gram) ||
    isNonZero(r.total.qty) ||
    isNonZero(r.total.amount)
  );
}

export function filterPlatinumBalanceRows(
  rows: FaSrPlatinumBalanceRow[],
): FaSrPlatinumBalanceRow[] {
  return rows.filter(platinumBalanceRowHasData);
}

/** Report-3 Gold: keep categories with any non-zero closing Qty / Gram. */
export function goldBalanceRowHasData(r: FaSrGoldBalanceRow): boolean {
  if (isNonZero(r.total.qty) || isNonZero(r.total.gram)) return true;
  return Object.values(r.groups ?? {}).some(
    (g) => isNonZero(g.qty) || isNonZero(g.gram),
  );
}

export function filterGoldBalanceRows(
  rows: FaSrGoldBalanceRow[],
): FaSrGoldBalanceRow[] {
  return rows.filter(goldBalanceRowHasData);
}

/**
 * Keep Internal Purchase / Internal Sale shop sub-columns whose column total
 * (grand total for that branch) is non-zero. Total Inter columns stay separate.
 */
export function visibleMovementBranches(
  columns: string[],
  grand: Pick<FaSrReportMovementRow, "purchase" | "sale">,
  side: "purchase" | "sale",
): string[] {
  const map = side === "purchase" ? grand.purchase : grand.sale;
  return columns.filter((c) => isNonZero(map?.[c]));
}
