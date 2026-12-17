import type {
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
