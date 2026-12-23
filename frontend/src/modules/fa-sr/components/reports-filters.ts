import type {
  FaSrGoldBalanceData,
  FaSrGoldBalanceGroup,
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

/** Report-1: tier indexes whose grand total has any Qty / Amount / Gram. */
export function visiblePriceRangeTierIndexes(
  grand: FaSrReportPriceRangeData["grand_total"],
): number[] {
  return grand.buckets.flatMap((bucket, index) =>
    isNonZero(bucket.qty) || isNonZero(bucket.amount) ? [index] : [],
  );
}

/** SSNK Report-1: tier indexes whose grand-total quantity is non-zero. */
export function visibleQtyTierIndexes(buckets: number[]): number[] {
  return buckets.flatMap((qty, index) => (isNonZero(qty) ? [index] : []));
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

function goldBalanceGroupHasData(g: FaSrGoldBalanceGroup | undefined): boolean {
  if (!g) return false;
  return (
    isNonZero(g.qty) ||
    isNonZero(g.kyat) ||
    isNonZero(g.pe) ||
    isNonZero(g.ywe) ||
    isNonZero(g.gram)
  );
}

/** Report-3 Gold: keep density columns whose grand total has any Qty / K / P / Y / Gram. */
export function visibleGoldBalanceColumns(
  columns: FaSrGoldBalanceData["density_columns"],
  grand: FaSrGoldBalanceData["grand_total"],
): FaSrGoldBalanceData["density_columns"] {
  return columns.filter((c) => goldBalanceGroupHasData(grand.groups?.[c.key]));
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
