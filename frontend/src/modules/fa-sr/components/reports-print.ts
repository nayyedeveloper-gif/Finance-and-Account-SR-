import type {
  FaSrDiamondReportPayload,
  FaSrGoldAcMeasure,
  FaSrGoldAcReportPayload,
  FaSrGoldBalanceData,
  FaSrGoldNkRangeReportPayload,
  FaSrGoldReportPayload,
  FaSrPlatinumBalanceData,
  FaSrPlatinumReportPayload,
  FaSrReportBalanceData,
  FaSrReportMovementData,
  FaSrReportMovementRow,
  FaSrReportPriceRangeData,
  FaSrSalesPerformancePayload,
} from "@/modules/fa-sr/types";
import {
  filterDiamondBalanceRows,
  filterGoldBalanceRows,
  filterMovementRows,
  filterPlatinumBalanceRows,
  filterPriceRangeRows,
  visiblePriceRangeTierIndexes,
  visibleQtyTierIndexes,
  REPORT_EMPTY_MESSAGE,
  visibleGoldBalanceColumns,
  visibleMovementBranches,
} from "@/modules/fa-sr/components/reports-filters";

const esc = (v: unknown) =>
  String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const fmt = (n: number | null | undefined) =>
  n === null || n === undefined || Number(n) === 0
    ? ""
    : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });

const CSS = `
  * { box-sizing: border-box; }
  body { font-family: "Pyidaungsu", "Myanmar3", "Padauk", Arial, sans-serif; color: #111; margin: 24px; }
  h1 { font-size: 15px; margin: 0; text-align: center; }
  h2 { font-size: 13px; margin: 4px 0 12px; text-align: center; font-weight: 600; }
  .date { text-align: right; font-size: 11px; margin-bottom: 2px; }
  table { border-collapse: collapse; width: 100%; font-size: 10px; }
  th, td { border: 1px solid #999; padding: 3px 5px; text-align: center; }
  th { background: #f2f2f2; font-weight: 600; white-space: nowrap; }
  td.cat, th.cat { text-align: left; white-space: nowrap; }
  td.num { text-align: right; white-space: nowrap; }
  tr.total td { font-weight: 700; background: #fafafa; }
  .sigs { display: flex; justify-content: space-between; margin-top: 48px; font-size: 11px; }
  .sigs div { width: 22%; text-align: center; border-top: 1px dashed #999; padding-top: 6px; }
  .section-title { font-size: 13px; font-weight: 600; margin: 28px 0 6px; text-align: center; }
  .note { font-size: 11px; margin: 24px 0 4px; }
  @media print { body { margin: 8mm; } }
`;

function signatures(labels: string[]): string {
  return `<div class="sigs">${labels.map((s) => `<div>${esc(s)}</div>`).join("")}</div>`;
}

function head(
  meta: { company: string; branch_label: string; date_label: string },
  title: string,
): string {
  return `
    <h1>${esc(meta.company)} ၊ ${esc(meta.branch_label)}</h1>
    <div class="date">${esc(meta.date_label)}</div>
    <h2>${esc(title)}</h2>`;
}

function priceRangeTable(d: FaSrReportPriceRangeData, hideEmptyTiers = false): string {
  const valueLabel = d.value_label ?? "Amount";
  const rows = filterPriceRangeRows(d.rows);
  const tierIndexes = hideEmptyTiers
    ? visiblePriceRangeTierIndexes(d.grand_total)
    : d.tiers.map((_, index) => index);
  const emptyColSpan = 1 + tierIndexes.length * 2 + 2;
  const tierHead = tierIndexes.map((index) => `<th colspan="2">${esc(d.tiers[index])}</th>`).join("");
  const sub = tierIndexes.map(() => `<th>Qty</th><th>${esc(valueLabel)}</th>`).join("");
  const bucketCells = (buckets: FaSrReportPriceRangeData["rows"][number]["buckets"]) =>
    tierIndexes
      .map((index) => {
        const b = buckets[index] ?? { qty: 0, amount: 0 };
        return `<td class="num">${fmt(b.qty)}</td><td class="num">${fmt(b.amount)}</td>`;
      })
      .join("");
  const body =
    rows.length === 0
      ? `<tr><td colspan="${emptyColSpan}" style="text-align:center;padding:12px">${esc(REPORT_EMPTY_MESSAGE)}</td></tr>`
      : rows
          .map(
            (r) => `<tr><td class="cat">${esc(r.category)}</td>${bucketCells(r.buckets)}<td class="num">${fmt(r.total_qty)}</td><td class="num">${fmt(r.total_amount)}</td></tr>`,
          )
          .join("");
  const g = d.grand_total;
  return `<table>
    <thead><tr><th class="cat">Item Category</th>${tierHead}<th colspan="2">Total</th></tr>
    <tr><th></th>${sub}<th>Qty</th><th>${esc(valueLabel)}</th></tr></thead>
    <tbody>${body}
      <tr class="total"><td class="cat">Grand Total</td>${bucketCells(g.buckets)}<td class="num">${fmt(g.total_qty)}</td><td class="num">${fmt(g.total_amount)}</td></tr>
    </tbody></table>`;
}

function movementTable(
  d: FaSrReportMovementData,
  rows: FaSrReportMovementRow[],
  grand: Omit<FaSrReportMovementRow, "category">,
  openLabel: string,
  closeLabel: string,
  goldWeightBreakdown = false,
): string {
  const visibleRows = filterMovementRows(rows);
  const p = visibleMovementBranches(d.purchase_columns, grand, "purchase");
  const s = visibleMovementBranches(d.sale_columns, grand, "sale");
  const emptyColSpan = goldWeightBreakdown
    ? 1 + 4 * (1 + p.length + 1 + s.length + 1 + 4)
    : 1 + 1 + (p.length + 1) + (s.length + 1) + 4;
  const weightParts = (gram: number) => {
    const kyatTotal = Number(gram || 0) / 16.329;
    const kyat = Math.trunc(kyatTotal);
    const peTotal = (kyatTotal - kyat) * 16;
    const pe = Math.trunc(peTotal);
    return [kyat, pe, (peTotal - pe) * 8, Number(gram || 0)];
  };
  const measureCells = (gram: number) =>
    goldWeightBreakdown
      ? weightParts(gram).map((v) => `<td class="num">${fmt(v)}</td>`).join("")
      : `<td class="num">${fmt(gram)}</td>`;
  const weightHeads = (rowSpan = 1) =>
    ["ကျပ်", "ပဲ", "ရွေး", "Gram"].map((label) => `<th${rowSpan > 1 ? ` rowspan="${rowSpan}"` : ""}>${label}</th>`).join("");
  const top = goldWeightBreakdown
    ? `<tr>
      <th class="cat" rowspan="3">Item Category</th><th colspan="4">${esc(openLabel)}</th>
      <th colspan="${(p.length + 1) * 4}">Internal Purchase</th>
      <th colspan="${(s.length + 1) * 4}">Internal Sale</th>
      <th colspan="4">Melting</th><th colspan="4">Recreation</th>
      <th colspan="4">Sold</th><th colspan="4">${esc(closeLabel)}</th></tr>
    <tr>${weightHeads(2)}${p.map((c) => `<th colspan="4">${esc(c)}</th>`).join("")}<th colspan="4">Total Inter Purchase</th>
      ${s.map((c) => `<th colspan="4">${esc(c)}</th>`).join("")}<th colspan="4">Total Inter Sale</th>
      ${weightHeads(2)}${weightHeads(2)}${weightHeads(2)}${weightHeads(2)}</tr>
    <tr>${p.map(() => weightHeads()).join("")}${weightHeads()}${s.map(() => weightHeads()).join("")}${weightHeads()}</tr>`
    : `<tr>
      <th class="cat" rowspan="2">Item Category</th><th rowspan="2">${esc(openLabel)}</th>
      <th colspan="${p.length + 1}">Internal Purchase</th>
      <th colspan="${s.length + 1}">Internal Sale</th>
      <th rowspan="2">Melting</th><th rowspan="2">Recreation</th>
      <th rowspan="2">Sold</th><th rowspan="2">${esc(closeLabel)}</th></tr>
    <tr>${p.map((c) => `<th>${esc(c)}</th>`).join("")}<th>Total Inter Purchase</th>
      ${s.map((c) => `<th>${esc(c)}</th>`).join("")}<th>Total Inter Sale</th></tr>`;
  const row = (cat: string, r: Omit<FaSrReportMovementRow, "category">) => `<tr>
      <td class="cat">${esc(cat)}</td>${measureCells(r.opening)}
      ${p.map((c) => measureCells(r.purchase[c] ?? 0)).join("")}${measureCells(r.total_purchase)}
      ${s.map((c) => measureCells(r.sale[c] ?? 0)).join("")}${measureCells(r.total_sale)}
      ${measureCells(r.melting)}${measureCells(r.recreation)}
      ${measureCells(r.sold)}${measureCells(r.closing)}</tr>`;
  const body =
    visibleRows.length === 0
      ? `<tr><td colspan="${emptyColSpan}" style="text-align:center;padding:12px">${esc(REPORT_EMPTY_MESSAGE)}</td></tr>`
      : visibleRows.map((r) => row(r.category, r)).join("");
  return `<table><thead>${top}</thead><tbody>
      ${body}
      <tr class="total">${row("Grand Total", grand).slice(4)}
    </tbody></table>`;
}

function balanceTable(d: FaSrReportBalanceData): string {
  const cell = (v: { qty: number; amount: number }) =>
    `<td class="num">${fmt(v.qty)}</td><td class="num">${fmt(v.amount)}</td>`;
  const rows = filterDiamondBalanceRows(d.rows);
  const body =
    rows.length === 0
      ? `<tr><td colspan="9" style="text-align:center;padding:12px">${esc(REPORT_EMPTY_MESSAGE)}</td></tr>`
      : rows
          .map(
            (r) =>
              `<tr><td class="cat">${esc(r.category)}</td>${cell(r.diamond)}${cell(r.gia)}${cell(r.gem)}${cell(r.total)}</tr>`,
          )
          .join("");
  const g = d.grand_total;
  return `<table>
    <thead><tr><th class="cat">Item Category</th><th colspan="2">Diamond</th><th colspan="2">Diamond (GIA)</th><th colspan="2">Gem</th><th colspan="2">Total</th></tr>
    <tr><th></th><th>Qty</th><th>Amount</th><th>Qty</th><th>Amount</th><th>Qty</th><th>Amount</th><th>Qty</th><th>Amount</th></tr></thead>
    <tbody>${body}
      <tr class="total"><td class="cat">Grand Total</td>${cell(g.diamond)}${cell(g.gia)}${cell(g.gem)}${cell(g.total)}</tr>
    </tbody></table>`;
}

function platinumBalanceTable(d: FaSrPlatinumBalanceData): string {
  const cellPt = (v: { qty: number; gram: number }) =>
    `<td class="num">${fmt(v.qty)}</td><td class="num">${fmt(v.gram)}</td>`;
  const cellTot = (v: { qty: number; amount: number }) =>
    `<td class="num">${fmt(v.qty)}</td><td class="num">${fmt(v.amount)}</td>`;
  const rows = filterPlatinumBalanceRows(d.rows);
  const body =
    rows.length === 0
      ? `<tr><td colspan="5" style="text-align:center;padding:12px">${esc(REPORT_EMPTY_MESSAGE)}</td></tr>`
      : rows
          .map((r) => `<tr><td class="cat">${esc(r.category)}</td>${cellPt(r.platinum)}${cellTot(r.total)}</tr>`)
          .join("");
  const g = d.grand_total;
  return `<table>
    <thead><tr><th class="cat">Item Category</th><th colspan="2">Platinum</th><th colspan="2">Total</th></tr>
    <tr><th></th><th>Qty</th><th>Gram</th><th>Qty</th><th>Amount</th></tr></thead>
    <tbody>${body}
      <tr class="total"><td class="cat">Grand Total</td>${cellPt(g.platinum)}${cellTot(g.total)}</tr>
    </tbody></table>`;
}

function goldBalanceTable(d: FaSrGoldBalanceData): string {
  const cols = visibleGoldBalanceColumns(d.density_columns, d.grand_total);
  const totalLabel = "စုစုပေါင်း ( Convert to 16 Density )";
  const empty = { qty: 0, kyat: 0, pe: 0, ywe: 0, gram: 0 };
  const cell = (v: { qty: number; kyat: number; pe: number; ywe: number; gram: number }) =>
    `<td class="num">${fmt(v.qty)}</td><td class="num">${fmt(v.kyat)}</td><td class="num">${fmt(v.pe)}</td><td class="num">${fmt(v.ywe)}</td><td class="num">${fmt(v.gram)}</td>`;
  const rows = filterGoldBalanceRows(d.rows);
  const colSpan = 1 + (cols.length + 1) * 5;
  const body =
    rows.length === 0
      ? `<tr><td colspan="${colSpan}" style="text-align:center;padding:12px">${esc(REPORT_EMPTY_MESSAGE)}</td></tr>`
      : rows
          .map(
            (r) =>
              `<tr><td class="cat">${esc(r.category)}</td>${cols
                .map((c) => cell(r.groups[c.key] ?? empty))
                .join("")}${cell(r.total)}</tr>`,
          )
          .join("");
  const g = d.grand_total;
  const head1 = cols.map((c) => `<th colspan="5">${esc(c.label)}</th>`).join("");
  const head2 = cols.map(() => "<th>Qty</th><th>K</th><th>P</th><th>Y</th><th>Gram</th>").join("");
  return `<table>
    <thead><tr><th class="cat" rowspan="2">Item Category</th>${head1}<th colspan="5">${esc(totalLabel)}</th></tr>
    <tr>${head2}<th>Qty</th><th>K</th><th>P</th><th>Y</th><th>Gram</th></tr></thead>
    <tbody>${body}
      <tr class="total"><td class="cat">Grand Total</td>${cols
        .map((c) => cell(g.groups[c.key] ?? empty))
        .join("")}${cell(g.total)}</tr>
    </tbody></table>`;
}

function openPrint(meta: { branch_label?: string }, content: string, extraCss = ""): void {
  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(meta.branch_label)}</title><style>${CSS}${extraCss}</style></head><body>${content}</body></html>`);
  w.document.close();
  w.focus();
  w.print();
}

const AC_GROUPS = ["Opening", "Internal Purchase", "Internal Sale", "Sale", "Closing"] as const;
const AC_MEASURES: (keyof FaSrGoldAcMeasure)[] = ["qty", "k", "p", "y", "gram"];

function acMeasureCells(m: FaSrGoldAcMeasure): string {
  return AC_MEASURES.map((key) => `<td class="num">${fmt(m[key])}</td>`).join("");
}

function goldAcTable(payload: FaSrGoldAcReportPayload): string {
  const rows = payload.data.rows;
  const grand = payload.data.grand_total;
  const groupHead = AC_GROUPS.map((g) => `<th colspan="5">${esc(g)}</th>`).join("");
  const measureHead = AC_GROUPS.map(() => "<th>Qty</th><th>K</th><th>P</th><th>Y</th><th>Gram</th>").join("");
  const body =
    rows.length === 0
      ? `<tr><td colspan="26" style="text-align:center;padding:12px">${esc(REPORT_EMPTY_MESSAGE)}</td></tr>`
      : rows
          .map(
            (r) =>
              `<tr><td class="cat">${esc(r.branch)}</td>${acMeasureCells(r.opening)}${acMeasureCells(r.internal_purchase)}${acMeasureCells(r.internal_sale)}${acMeasureCells(r.sale)}${acMeasureCells(r.closing)}</tr>`,
          )
          .join("");
  return `<table>
    <thead><tr><th class="cat" rowspan="2">Branch</th>${groupHead}</tr>
    <tr>${measureHead}</tr></thead>
    <tbody>${body}
      <tr class="total"><td class="cat">Grand Total</td>${acMeasureCells(grand.opening)}${acMeasureCells(grand.internal_purchase)}${acMeasureCells(grand.internal_sale)}${acMeasureCells(grand.sale)}${acMeasureCells(grand.closing)}</tr>
    </tbody></table>`;
}

/** Report-2 section: qty table vs amount/gram table (separate print/export). */
export type Report2Section = "qty" | "amount";

/** Opens a print window for the active Diamond report (Report-1/2/3). */
export function printDiamondReport(
  report: 1 | 2 | 3,
  payload: FaSrDiamondReportPayload,
  opts?: { section?: Report2Section },
): void {
  const { meta, data } = payload;
  let content = "";

  if (report === 1) {
    const d = data as FaSrReportPriceRangeData;
    content = head(meta, "Stock Quantity & Value Range Analysis Report")
      + priceRangeTable(d, true)
      + signatures(["Prepared By", "Checked By", "Reviewed By", "Approved By"]);
  } else if (report === 2) {
    const d = data as FaSrReportMovementData;
    const section = opts?.section ?? "qty";
    if (section === "amount") {
      content = head(meta, d.amount_title)
        + movementTable(d, d.amount_rows, d.amount_grand_total, "Opening Amount", "Closing Amount")
        + signatures(["Prepared By", "Checked By", "Reviewed By"]);
    } else {
      content = head(meta, d.qty_title)
        + movementTable(d, d.qty_rows, d.qty_grand_total, "Opening Qty", "Closing Qty")
        + signatures(["Prepared By", "Checked By", "Reviewed By"]);
    }
  } else {
    const d = data as FaSrReportBalanceData;
    content = head(meta, "Daily Stock Balance Report")
      + balanceTable(d)
      + signatures(["Prepared By", "Checked By", "Reviewed By"]);
  }

  openPrint(meta, content);
}

/** Opens a print window for the active Platinum report (Report-1/2/3). */
export function printPlatinumReport(
  report: 1 | 2 | 3,
  payload: FaSrPlatinumReportPayload,
  opts?: { section?: Report2Section },
): void {
  const { meta, data } = payload;
  let content = "";

  if (report === 1) {
    const d = data as FaSrReportPriceRangeData;
    content = head(meta, "Platinum Stock Quantity & Weight (Gram) Range Analysis Report")
      + priceRangeTable(d, true)
      + signatures(["Prepared By", "Checked By", "Reviewed By", "Approved By"]);
  } else if (report === 2) {
    const d = data as FaSrReportMovementData;
    const section = opts?.section ?? "qty";
    if (section === "amount") {
      content = head(meta, d.amount_title)
        + movementTable(d, d.amount_rows, d.amount_grand_total, "Opening Gram", "Closing Gram")
        + signatures(["Prepared By", "Checked By", "Reviewed By"]);
    } else {
      content = head(meta, d.qty_title)
        + movementTable(d, d.qty_rows, d.qty_grand_total, "Opening Qty", "Closing Qty")
        + signatures(["Prepared By", "Checked By", "Reviewed By"]);
    }
  } else {
    const d = data as FaSrPlatinumBalanceData;
    const price = d.gram_price ?? meta.gram_price ?? 0;
    content = head(meta, "Daily Platinum Stock Balance Report")
      + `<div class="date">1 Gram Price ${fmt(price)}</div>`
      + platinumBalanceTable(d)
      + signatures(["Prepared By", "Checked By", "Reviewed By"]);
  }

  openPrint(meta, content);
}

/** Opens a print window for the active Gold report (Report-1/2/3). */
export function printGoldReport(
  report: 1 | 2 | 3,
  payload: FaSrGoldReportPayload,
  opts?: { section?: Report2Section },
): void {
  const { meta, data } = payload;
  let content = "";

  if (report === 1) {
    const d = data as FaSrReportPriceRangeData;
    content = head(meta, "Gold Stock Quantity Range Analysis Report")
      + priceRangeTable(d, true)
      + signatures(["Prepared By", "Checked By", "Reviewed By", "Approved By"]);
  } else if (report === 2) {
    const d = data as FaSrReportMovementData;
    const section = opts?.section ?? "qty";
    if (section === "amount") {
      content = head(meta, d.amount_title)
        + movementTable(d, d.amount_rows, d.amount_grand_total, "Opening Gram", "Closing Gram", true)
        + signatures(["Prepared By", "Checked By", "Reviewed By"]);
    } else {
      content = head(meta, d.qty_title)
        + movementTable(d, d.qty_rows, d.qty_grand_total, "Opening Qty", "Closing Qty")
        + signatures(["Prepared By", "Checked By", "Reviewed By"]);
    }
  } else {
    const d = data as FaSrGoldBalanceData;
    content = head(meta, "Daily Gold Stock Balance Report")
      + goldBalanceTable(d)
      + signatures(["Prepared By", "Checked By", "Reviewed By"]);
  }

  openPrint(meta, content);
}

/** Opens a print window for the Daily Gold AC Stock Quantity Movement & Balance Report. */
/** Opens a print window for the Shan Shan NK Report-1 quantity range analysis. */
export function printGoldNkRangeReport(payload: FaSrGoldNkRangeReportPayload): void {
  const { meta, data } = payload;
  const title = data.title || meta.title || "Gold Stock Quantity Range Analysis Report";
  const tierIndexes = visibleQtyTierIndexes(data.grand_total.buckets);
  const tierHead = tierIndexes.map((index) => `<th>${esc(data.tiers[index])}</th>`).join("");
  const qtyCells = (buckets: number[]) =>
    tierIndexes.map((index) => `<td class="num">${fmt(buckets[index])}</td>`).join("");
  const body =
    data.rows.length === 0
      ? `<tr><td colspan="${tierIndexes.length + 2}" style="text-align:center;padding:12px">${esc(REPORT_EMPTY_MESSAGE)}</td></tr>`
      : data.rows
          .map(
            (row) =>
              `<tr><td class="cat">${esc(row.category)}</td>${qtyCells(row.buckets)}<td class="num">${fmt(row.total_qty)}</td></tr>`,
          )
          .join("");
  const grand = data.grand_total;
  const content =
    head(meta, title)
    + `<table>
    <thead><tr><th class="cat">Item Category</th>${tierHead}<th>Total</th></tr></thead>
    <tbody>${body}
      <tr class="total"><td class="cat">Grand Total</td>${qtyCells(grand.buckets)}<td class="num">${fmt(grand.total_qty)}</td></tr>
    </tbody></table>`
    + signatures(["Prepared By", "Checked By", "Reviewed By", "Approved By"]);
  openPrint(meta, content, "@page { size: A4 landscape; } table { font-size: 9px; } th, td { padding: 2px 3px; }");
}

/** Opens a print window for the Shan Shan NK movement report. */
export function printGoldNkReport(payload: FaSrGoldAcReportPayload): void {
  const { meta, data } = payload;
  const table = goldAcTable(payload).replace(">Branch<", ">Item Category<");
  const content =
    head(meta, data.title || "Daily Shan Shan NK Stock Quantity Movement & Balance Report")
    + table
    + signatures(["Prepared By", "Checked By", "Reviewed By"]);
  openPrint(meta, content, "@page { size: A4 landscape; } table { font-size: 9px; } th, td { padding: 2px 3px; }");
}

/** Opens a print window for the Daily Gold AC Stock Quantity Movement & Balance Report. */
export function printGoldAcReport(payload: FaSrGoldAcReportPayload): void {
  const { meta, data } = payload;
  const content =
    head(meta, data.title || "Daily Gold AC Stock Quantity Movement & Balance Report")
    + goldAcTable(payload)
    + signatures(["Prepared By", "Checked By", "Reviewed By"]);
  // The branch grid is 26 columns, so this sheet prints landscape.
  openPrint(meta, content, "@page { size: A4 landscape; } table { font-size: 9px; } th, td { padding: 2px 3px; }");
}

/* ---------------------------------------------------------------- */
/*  Sales Performance (BOD)                                          */
/* ---------------------------------------------------------------- */

const SP_UNIT_LABELS: Record<string, string> = {
  qty: "Qty",
  kyat: "K",
  pe: "P",
  ywe: "Y",
  gram: "Gram",
  amount: "Amount",
};

function salesPerformanceTable(
  section: Pick<FaSrSalesPerformancePayload, "units" | "groups" | "rows" | "grand_total"> & {
    by_density?: boolean;
    layout?: "branch" | "name" | "measure";
    name_label?: string;
    show_grand_total?: boolean;
    footer?: { label: string; groups: Record<string, { [k: string]: number | undefined }> };
  },
): string {
  const { units, groups, rows, grand_total } = section;
  const layout = section.layout ?? "branch";
  const byDensity = layout === "branch" && (!!section.by_density || rows.some((r) => r.density));
  const flatHeaders = groups.length === 1 && !groups[0]?.label;
  const hasParent = groups.some((g) => !!g.parent);
  const headerRows = flatHeaders ? 1 : hasParent ? 3 : 2;
  const unitsOf = (group: { units?: string[] }) => (group.units?.length ? group.units : units);
  const groupHead = flatHeaders
    ? unitsOf(groups[0] ?? {}).map((u) => `<th rowspan="${headerRows}">${esc(SP_UNIT_LABELS[u] ?? u)}</th>`).join("")
    : hasParent
      ? (() => {
          const spans: Array<{ label: string; span: number }> = [];
          for (const group of groups) {
            const span = unitsOf(group).length;
            const label = group.parent?.trim() || group.label;
            const last = spans[spans.length - 1];
            if (last && group.parent && last.label === label) last.span += span;
            else spans.push({ label, span });
          }
          return spans.map((span) => `<th colspan="${span.span}">${esc(span.label)}</th>`).join("");
        })()
      : groups.map((g) => `<th colspan="${unitsOf(g).length}">${esc(g.label)}</th>`).join("");
  const parentMid = hasParent
    ? `<tr>${groups.map((g) => `<th colspan="${unitsOf(g).length}">${esc(g.label)}</th>`).join("")}</tr>`
    : "";
  const measureHead = flatHeaders
    ? ""
    : groups.map((g) => unitsOf(g).map((u) => `<th>${esc(SP_UNIT_LABELS[u] ?? u)}</th>`).join("")).join("");
  const cells = (map: Record<string, { [k: string]: number | undefined }>) =>
    groups
      .map((g) => unitsOf(g).map((u) => `<td class="num">${fmt(map[g.key]?.[u])}</td>`).join(""))
      .join("");
  const branchSpan = (index: number) => {
    let span = 1;
    while (rows[index + span]?.branch_id === rows[index]?.branch_id) span += 1;
    return span;
  };
  const body = rows
    .map((r, i) => {
      if (layout !== "branch") {
        return `<tr><td class="cat">${esc(r.branch)}</td>${cells(r.groups)}</tr>`;
      }
      const showBranch = i === 0 || rows[i - 1]?.branch_id !== r.branch_id;
      const span = showBranch ? branchSpan(i) : 1;
      return (
        `<tr>` +
        (showBranch
          ? `<td class="cat" rowspan="${span}">${esc(r.branch)}</td><td class="cat" rowspan="${span}">${esc(r.township ?? "")}</td>`
          : "") +
        `<td>${esc(r.type)}</td>` +
        (byDensity ? `<td class="cat">${esc(r.density ?? "")}</td>` : "") +
        `${cells(r.groups)}</tr>`
      );
    })
    .join("");
  const lead = layout === "branch" ? (byDensity ? 4 : 3) : 1;
  const leadHead = layout === "branch"
    ? `<th class="cat" rowspan="${headerRows}">Branch</th><th class="cat" rowspan="${headerRows}">Township</th><th rowspan="${headerRows}">Type</th>${byDensity ? `<th class="cat" rowspan="${headerRows}">Density</th>` : ""}`
    : `<th class="cat" rowspan="${headerRows}">${esc(section.name_label || "Name")}</th>`;
  const showGrand = section.show_grand_total ?? layout !== "measure";
  return `<table>
    <thead>
      <tr>${leadHead}${groupHead}</tr>
      ${parentMid}
      ${flatHeaders ? "" : `<tr>${measureHead}</tr>`}
    </thead>
    <tbody>${body}
      ${showGrand ? `<tr class="total"><td class="cat" colspan="${lead}">Grand Total</td>${cells(grand_total)}</tr>` : ""}
      ${section.footer ? `<tr class="total"><td class="cat" colspan="${lead}">${esc(section.footer.label)}</td>${cells(section.footer.groups)}</tr>` : ""}
    </tbody></table>`;
}

/** Opens a print window for the active Sales Performance report. */
export function printSalesPerformanceReport(payload: FaSrSalesPerformancePayload): void {
  const { meta } = payload;
  const sections = payload.sections?.length
    ? payload.sections
    : [{ ...payload, metal_label: meta.metal_label, title: meta.metal_label, metal: meta.metal }];
  const title = sections.length === 1
    ? (sections[0].title || meta.report_title)
    : meta.report_title;
  const content =
    head(meta, title)
    + (meta.operation_group ? `<div class="note">Operation Group: ${esc(meta.operation_group)}</div>` : "")
    + sections
      .map((section) => {
        const heading = sections.length > 1
          ? `<div class="section-title">${esc(section.title || section.metal_label)}</div>`
          : "";
        return heading + salesPerformanceTable(section);
      })
      .join("")
    + signatures(["Prepared By", "Checked By", "Reviewed By", "Approved By"]);
  openPrint(meta, content, "@page { size: A4 landscape; } table { font-size: 9px; } th, td { padding: 2px 3px; }");
}
