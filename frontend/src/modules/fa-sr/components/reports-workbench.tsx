"use client";

import {
  Fragment,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useFaSrBranches,
  useFaSrDiamondReport,
  useFaSrExport,
  useFaSrGoldReport,
  useFaSrPlatinumReport,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrDiamondReportPayload,
  FaSrGoldBalanceData,
  FaSrGoldBalanceGroup,
  FaSrGoldReportPayload,
  FaSrPlatinumBalanceData,
  FaSrPlatinumReportPayload,
  FaSrReportBalanceData,
  FaSrReportMovementData,
  FaSrReportMovementRow,
  FaSrReportPriceRangeData,
} from "@/modules/fa-sr/types";
import {
  printDiamondReport,
  printGoldReport,
  printPlatinumReport,
  type Report2Section,
} from "@/modules/fa-sr/components/reports-print";
import {
  filterDiamondBalanceRows,
  filterGoldBalanceRows,
  filterMovementRows,
  filterPlatinumBalanceRows,
  filterPriceRangeRows,
  REPORT_EMPTY_MESSAGE,
  visibleGoldBalanceColumns,
  visibleMovementBranches,
} from "@/modules/fa-sr/components/reports-filters";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import {
  useInventoryBranchScope,
  useLockedBranchSelection,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { KpiCard, KpiGrid } from "@/components/layout/kpi-grid";
import { jewelleryConfig } from "@/modules/fa-sr/jewellery-type-config";
import { GoldAcReportWorkbench } from "@/modules/fa-sr/components/gold-ac-report-workbench";
import { GoldNkReportWorkbench } from "@/modules/fa-sr/components/gold-nk-report-workbench";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/components/ui/table";
import { BarChart3, Coins, Download, Info, Loader2, Printer, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- */
/*  Static Excel labels (no EN/MM switching)                          */
/* ---------------------------------------------------------------- */

const METAL_TABS = ["Diamond", "Platinum", "Gold", "AC Gold", "Shan Shan NK"] as const;
type MetalTab = (typeof METAL_TABS)[number];

const REPORT_TABS: Array<{ no: 1 | 2 | 3; label: string }> = [
  { no: 1, label: "Report-1" },
  { no: 2, label: "Report-2" },
  { no: 3, label: "Report-3" },
];

const DIAMOND_TITLES: Record<1 | 2 | 3, string> = {
  1: "Stock Quantity & Value Range Analysis Report",
  2: "Daily Diamond Stock Quantity Movement & Balance Report",
  3: "Daily Stock Balance Report",
};

const PLATINUM_TITLES: Record<1 | 2 | 3, string> = {
  1: "Platinum Stock Quantity & Weight (Gram) Range Analysis Report",
  2: "Daily Platinum Stock Quantity Movement & Balance Report",
  3: "Daily Platinum Stock Balance Report",
};

const GOLD_TITLES: Record<1 | 2 | 3, string> = {
  1: "Gold Stock Quantity Range Analysis Report",
  2: "Daily Gold Stock Quantity Movement & Balance Report",
  3: "Daily Gold Stock Balance Report",
};

const SIGS: Record<1 | 2 | 3, string[]> = {
  1: ["Prepared By", "Checked By", "Reviewed By", "Approved By"],
  2: ["Prepared By", "Checked By", "Reviewed By"],
  3: ["Prepared By", "Checked By", "Reviewed By"],
};

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

const DATE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "yesterday", label: "Yesterday" },
  { key: "last_7_days", label: "Last 7 Days" },
  { key: "this_month", label: "This Month" },
  { key: "last_month", label: "Last Month" },
  { key: "this_year", label: "This Year" },
] as const;

type DatePresetKey = (typeof DATE_PRESETS)[number]["key"];

/** Calendar date in Asia/Yangon (YYYY-MM-DD). */
function yangonIsoDate(d = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

/** Parse YYYY-MM-DD as a Yangon calendar day (noon UTC avoids DST edge cases). */
function parseIsoDate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, (m || 1) - 1, d || 1, 6, 0, 0));
}

function addDaysIso(iso: string, days: number): string {
  const d = parseIsoDate(iso);
  d.setUTCDate(d.getUTCDate() + days);
  return yangonIsoDate(d);
}

function rangeForPreset(key: DatePresetKey): { from: string; to: string } {
  const today = yangonIsoDate();
  if (key === "today") return { from: today, to: today };
  if (key === "yesterday") {
    const y = addDaysIso(today, -1);
    return { from: y, to: y };
  }
  if (key === "last_7_days") return { from: addDaysIso(today, -6), to: today };
  if (key === "this_month") {
    const [y, m] = today.split("-");
    return { from: `${y}-${m}-01`, to: today };
  }
  if (key === "last_month") {
    const base = parseIsoDate(today);
    const firstThisMonth = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), 1, 6));
    const lastPrev = new Date(firstThisMonth);
    lastPrev.setUTCDate(0);
    const firstPrev = new Date(Date.UTC(lastPrev.getUTCFullYear(), lastPrev.getUTCMonth(), 1, 6));
    return { from: yangonIsoDate(firstPrev), to: yangonIsoDate(lastPrev) };
  }
  // this_year
  const [y] = today.split("-");
  return { from: `${y}-01-01`, to: today };
}

function isValidIsoDate(v: string | null | undefined): v is string {
  return !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

function isDatePresetKey(v: string | null | undefined): v is DatePresetKey {
  return DATE_PRESETS.some((p) => p.key === v);
}

const fmtQty = (n: number) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const fmtAmt = (n: number) => formatMoney(Number(n || 0));
const cell = (n: number, amount = false) =>
  Number(n || 0) === 0 ? "" : amount ? fmtAmt(n) : fmtQty(n);

/** Report-3 Amount = Gram × unit rate. Grand Total follows the visible rows. */
function applyUnitRate(data: FaSrPlatinumBalanceData, price: number): FaSrPlatinumBalanceData {
  const rows = data.rows.map((row) => ({
    ...row,
    total: { ...row.total, amount: row.platinum.gram * price },
  }));
  const amount = rows.reduce((sum, row) => sum + row.total.amount, 0);
  return {
    ...data,
    gram_price: price,
    rows,
    grand_total: {
      ...data.grand_total,
      total: { ...data.grand_total.total, amount },
    },
  };
}

/* Sticky header/column classes — Row 1 is h-9 (36px), Row 2 is h-8 (32px),
   so rowSpan=2 cells are h-[68px]. Plain <thead> is used because the shared
   TableHeader forces [&_th]:top-0 which breaks Row-2 pinning. Tinted sticky
   headers use the rpt-hd-* classes from globals.css (opaque base + layered
   tint) so scrolling rows never bleed through. */
const THEAD = "[&_tr]:border-b [&_tr]:hover:bg-transparent";
const TH_BORDER = "border-b border-r border-slate-200 dark:border-slate-700";
const TH_NEUTRAL = "bg-slate-100 dark:bg-slate-800";
const TH_POS1 = `sticky top-0 z-20 ${TH_BORDER}`;
const TH_POS1_SPAN = `${TH_POS1} h-[68px] align-middle`;
const TH_POS2 = `sticky top-9 z-20 h-8 ${TH_BORDER}`;
const TH1 = `${TH_NEUTRAL} ${TH_POS1}`;
const TH1_SPAN = `${TH_NEUTRAL} ${TH_POS1_SPAN}`;
const TH1_CORNER = `${TH1_SPAN} left-0 z-30`;
const TH2 = `${TH_NEUTRAL} ${TH_POS2}`;
const TD_FIRST = "sticky left-0 z-10 bg-white dark:bg-slate-900";
const TD_FIRST_GT = "sticky left-0 z-10 bg-slate-50 dark:bg-slate-800/95";
const GT_ROW =
  "rpt-gt bg-slate-50 font-semibold hover:bg-slate-50 dark:bg-slate-800/95 dark:hover:bg-slate-800/95";
const TABLE_CONTAINER = "max-h-none border-border/70";

/* Semantic column accents */
const HD_BLUE = "rpt-hd-blue text-blue-700 dark:text-blue-300";
const HD_EMERALD = "rpt-hd-emerald text-emerald-700 dark:text-emerald-300";
const HD_AMBER = "rpt-hd-amber text-amber-700 dark:text-amber-300";
const HD_PURPLE = "rpt-hd-purple text-purple-700 dark:text-purple-300";
const HD_ROSE = "rpt-hd-rose text-rose-700 dark:text-rose-300";
const HD_SKY = "rpt-hd-sky text-sky-700 dark:text-sky-300";
const HD_INDIGO = "rpt-hd-indigo text-indigo-700 dark:text-indigo-300";
const HD_TEAL = "rpt-hd-teal text-teal-700 dark:text-teal-300";

const C_OPEN = "bg-slate-50/80 dark:bg-slate-800/40";
const C_PURCHASE = "bg-emerald-50/60 dark:bg-emerald-950/25";
const C_SALE = "bg-amber-50/60 dark:bg-amber-950/25";
const C_ADJUST = "bg-purple-50/50 dark:bg-purple-950/20";
const C_SOLD = "bg-rose-50/60 dark:bg-rose-950/25";
const C_CLOSE = "bg-blue-50/80 dark:bg-blue-950/35";
const C_SKY = "bg-sky-50/50 dark:bg-sky-950/20";
const C_INDIGO = "bg-indigo-50/50 dark:bg-indigo-950/20";
const C_TEAL = "bg-teal-50/50 dark:bg-teal-950/20";

const V_EMERALD = "text-emerald-700 dark:text-emerald-400";
const V_AMBER = "text-amber-700 dark:text-amber-400";
const V_PURPLE = "text-purple-700 dark:text-purple-300";
const V_ROSE = "text-rose-700 dark:text-rose-400";
const V_BLUE = "text-blue-700 dark:text-blue-300";

/* ---------------------------------------------------------------- */

function SignatureFooter({ labels }: { labels: string[] }) {
  return (
    <div className="mt-14 flex items-end justify-between px-6 pb-4">
      {labels.map((s) => (
        <div key={s} className="w-40 border-t border-dashed border-border pt-2 text-center text-xs text-muted-foreground">
          {s}
        </div>
      ))}
    </div>
  );
}

/** Title + Excel Export / Print sitting directly above each report table. */
function ReportSectionBar({
  title,
  onExport,
  onPrint,
  exportBusy,
  disabled,
  extra,
}: {
  title: string;
  onExport: () => void;
  onPrint: () => void;
  exportBusy?: boolean;
  disabled?: boolean;
  extra?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-col gap-2">
      {extra ? <div className="flex justify-end">{extra}</div> : null}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <h3 className="min-w-0 text-sm font-semibold leading-snug">{title}</h3>
        <div className="flex shrink-0 items-center gap-2 self-end lg:self-auto">
          <Button
            type="button"
            size="sm"
            className="h-9 bg-teal-600 text-white hover:bg-teal-700"
            disabled={disabled || exportBusy}
            onClick={onExport}
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Excel Export
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-9 bg-slate-700 text-white hover:bg-slate-800"
            disabled={disabled}
            onClick={onPrint}
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>
    </div>
  );
}

/** Footnote beside the editable unit-rate input on report-3 toolbars. */
function UnitRateNote() {
  return (
    <p className="flex min-w-0 flex-1 items-start gap-1.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
      <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
      <span>
        <span className="font-semibold text-blue-600 dark:text-blue-400">
          1 Gram Price
        </span>
        {" ကို ဤနေရာတွင် "}
        <span className="font-semibold text-blue-600 dark:text-blue-400">
          ပြင်ဆင်နိုင်ပါသည်
        </span>
        {
          " — ပြောင်းလဲလိုက်သည်နှင့်မျှ AMOUNT ကော်လံနှင့် စုစုပေါင်းတန်ဖိုးများ အလိုအလျောက် တွက်ချက်ပေးပါမည်။"
        }
      </span>
    </p>
  );
}

/** Top pill tab row — same shell as Sales Invoices / Purchase Vouchers. */
function PillTabs<T extends string | number>({
  tabs,
  active,
  onChange,
  disabled,
}: {
  tabs: ReadonlyArray<{ key: T; label: string }>;
  active: T;
  onChange: (k: T) => void;
  disabled?: (k: T) => boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {tabs.map((t) => (
        <button
          key={String(t.key)}
          type="button"
          disabled={disabled?.(t.key)}
          onClick={() => onChange(t.key)}
          className={cn(
            "flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45",
            active === t.key
              ? "border-primary bg-primary/10 text-primary"
              : "border-border/70 text-muted-foreground hover:bg-muted/50",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- */
/*  Report-1 — Stock Quantity & Value Range Analysis                  */
/* ---------------------------------------------------------------- */

/** Longest formatted Amount/Gram string across the Report-1 grid (+ padding). */
function priceRangeAmountColCh(d: FaSrReportPriceRangeData, asMoney: boolean, valueLabel: string): number {
  let maxLen = Math.max(valueLabel.length, 8);
  const consider = (n: number) => {
    const s = cell(n, asMoney);
    if (s.length > maxLen) maxLen = s.length;
  };
  for (const r of [...d.rows, { ...d.grand_total, category: "" }]) {
    consider(r.total_amount);
    for (const b of r.buckets) consider(b.amount);
  }
  // Extra ch for px-3 cell padding + comma/decimal width under tabular-nums
  return maxLen + 4;
}

const TOTAL_QTY_PX = 64; // 4rem — fits "Qty" with px-3 + tracking

function PriceRangeTable({ d }: { d: FaSrReportPriceRangeData }) {
  const valueLabel = d.value_label ?? "Amount";
  const asMoney = valueLabel === "Amount";
  const rows = filterPriceRangeRows(d.rows);
  const emptyColSpan = 1 + d.tiers.length * 2 + 2;
  const amtCh = priceRangeAmountColCh(d, asMoney, valueLabel);
  const amtWEstimate = `${amtCh}ch`;
  const totalAmtHeadRef = useRef<HTMLTableCellElement>(null);
  const [amtPx, setAmtPx] = useState(0);

  // Pixel-measure the sticky Amount/Gram column so Qty's `right` offset matches exactly
  // (colspan sticky headers misalign in Chromium — Platinum Gram made this obvious).
  useLayoutEffect(() => {
    const el = totalAmtHeadRef.current;
    if (!el) return;
    const sync = () => setAmtPx(Math.ceil(el.getBoundingClientRect().width));
    sync();
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, [d, amtCh, valueLabel]);

  const amtW = amtPx > 0 ? `${amtPx}px` : amtWEstimate;
  const qtyW = `${TOTAL_QTY_PX}px`;

  return (
    <Table
      containerClassName={TABLE_CONTAINER}
      style={
        {
          ["--rpt-total-amt-w"]: amtW,
          ["--rpt-total-qty-w"]: qtyW,
        } as CSSProperties
      }
    >
      <colgroup>
        <col style={{ minWidth: "9rem" }} />
        {d.tiers.flatMap((t) => [
          <col key={`${t}-qty`} style={{ minWidth: qtyW }} />,
          <col key={`${t}-amt`} style={{ minWidth: amtWEstimate }} />,
        ])}
        <col style={{ width: qtyW, minWidth: qtyW }} />
        <col style={{ width: amtWEstimate, minWidth: amtWEstimate }} />
      </colgroup>
      <thead className={THEAD}>
        <TableRow className="h-9 hover:bg-transparent">
          <TableHead rowSpan={2} className={cn(TH1_CORNER, "text-xs font-medium uppercase tracking-wide")}>
            Item Category
          </TableHead>
          {d.tiers.map((t) => (
            <TableHead key={t} colSpan={2} className={cn(TH1, "text-center text-xs font-medium uppercase tracking-wide")}>
              {t}
            </TableHead>
          ))}
          {/* Split Total into two sticky cells — colspan + sticky right is unreliable.
              Label lives on the rightmost (top paint) cell so it isn't covered. */}
          <TableHead
            className={cn(
              TH_POS1,
              HD_BLUE,
              "rpt-total-qty rpt-total-head border-l border-slate-200 dark:border-slate-700",
            )}
            aria-hidden
          />
          <TableHead
            ref={totalAmtHeadRef}
            className={cn(TH_POS1, HD_BLUE, "rpt-total-amt rpt-total-head")}
          >
            <span className="rpt-total-label">Total</span>
          </TableHead>
        </TableRow>
        <TableRow className="h-8 hover:bg-transparent">
          {d.tiers.map((t) => (
            <SubTh key={t} valueLabel={valueLabel} amountMinWidth={amtWEstimate} />
          ))}
          <TableHead className={cn(TH_POS2, HD_BLUE, "rpt-total-qty border-l border-slate-200 text-center text-[11px] dark:border-slate-700")}>
            Qty
          </TableHead>
          <TableHead className={cn(TH_POS2, HD_BLUE, "rpt-total-amt text-center text-[11px]")}>{valueLabel}</TableHead>
        </TableRow>
      </thead>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            {/* Leave the sticky Total pair as empty cells so the message isn't clipped. */}
            <TableCell
              colSpan={Math.max(1, emptyColSpan - 2)}
              className="py-6 text-center text-sm text-muted-foreground"
            >
              {REPORT_EMPTY_MESSAGE}
            </TableCell>
            <TableCell className="rpt-total-qty border-l border-slate-200 dark:border-slate-700" />
            <TableCell className="rpt-total-amt" />
          </TableRow>
        ) : (
          rows.map((r) => (
            <TableRow key={r.category}>
              <TableCell className={cn(TD_FIRST, "text-sm font-medium")}>{r.category}</TableCell>
              {r.buckets.map((b, i) => (
                <GroupCells key={i} qty={b.qty} amount={b.amount} asMoney={asMoney} amountMinWidth={amtWEstimate} />
              ))}
              <TableCell className={cn("rpt-total-qty border-l border-slate-200 dark:border-slate-700", V_BLUE, "text-right text-sm font-semibold tabular-nums")}>
                {cell(r.total_qty)}
              </TableCell>
              <TableCell className={cn("rpt-total-amt", V_BLUE, "text-right text-sm font-semibold tabular-nums")}>
                {cell(r.total_amount, asMoney)}
              </TableCell>
            </TableRow>
          ))
        )}
        <TableRow className={GT_ROW}>
          <TableCell className={cn(TD_FIRST_GT, "text-sm")}>Grand Total</TableCell>
          {d.grand_total.buckets.map((b, i) => (
            <GroupCells key={i} qty={b.qty} amount={b.amount} asMoney={asMoney} bold amountMinWidth={amtWEstimate} />
          ))}
          <TableCell className={cn("rpt-total-qty border-l border-slate-200 dark:border-slate-700", V_BLUE, "text-right text-sm tabular-nums")}>
            {cell(d.grand_total.total_qty)}
          </TableCell>
          <TableCell className={cn("rpt-total-amt", V_BLUE, "text-right text-sm tabular-nums")}>
            {cell(d.grand_total.total_amount, asMoney)}
          </TableCell>
        </TableRow>
      </TableBody>
    </Table>
  );
}

function SubTh({
  hd,
  valueLabel = "Amount",
  amountMinWidth = "9ch",
}: {
  hd?: string;
  valueLabel?: string;
  amountMinWidth?: string;
}) {
  const cls = hd ? `${TH_POS2} ${hd}` : TH2;
  return (
    <>
      <TableHead className={cn(cls, "min-w-[3.5rem] text-center text-[11px]")}>Qty</TableHead>
      <TableHead className={cn(cls, "text-center text-[11px]")} style={{ minWidth: amountMinWidth }}>
        {valueLabel}
      </TableHead>
    </>
  );
}

function GroupCells({
  qty,
  amount,
  asMoney = true,
  bold,
  amountMinWidth = "9ch",
}: {
  qty: number;
  amount: number;
  asMoney?: boolean;
  bold?: boolean;
  amountMinWidth?: string;
}) {
  return (
    <>
      <TableCell className={cn("min-w-[3.5rem] text-right text-sm tabular-nums", bold && "font-semibold")}>
        {cell(qty)}
      </TableCell>
      <TableCell
        className={cn(
          "border-r border-slate-200/80 text-right text-sm tabular-nums dark:border-slate-700/80",
          bold && "font-semibold",
        )}
        style={{ minWidth: amountMinWidth }}
      >
        {cell(amount, asMoney)}
      </TableCell>
    </>
  );
}

/* ---------------------------------------------------------------- */
/*  Report-2 — Daily Movement & Balance (Qty + Amount tables)         */
/* ---------------------------------------------------------------- */

function MovementTable({
  d,
  rows,
  grand,
  openLabel,
  closeLabel,
  goldWeightBreakdown = false,
}: {
  d: FaSrReportMovementData;
  rows: FaSrReportMovementRow[];
  grand: Omit<FaSrReportMovementRow, "category">;
  openLabel: string;
  closeLabel: string;
  goldWeightBreakdown?: boolean;
}) {
  const visibleRows = filterMovementRows(rows);
  const p = visibleMovementBranches(d.purchase_columns, grand, "purchase");
  const s = visibleMovementBranches(d.sale_columns, grand, "sale");
  const isAmount = openLabel.includes("Amount") || openLabel.includes("Gram");
  const isGoldGram = goldWeightBreakdown && isAmount;
  const measureWidth = isGoldGram ? 4 : 1;
  const emptyColSpan = 1 + measureWidth * (1 + p.length + 1 + s.length + 1 + 4);
  const weightParts = (gram: number) => {
    const kyatTotal = Number(gram || 0) / 16.329;
    const kyat = Math.trunc(kyatTotal);
    const peTotal = (kyatTotal - kyat) * 16;
    const pe = Math.trunc(peTotal);
    const ywe = (peTotal - pe) * 8;
    return [kyat, pe, ywe, Number(gram || 0)] as const;
  };
  const weightSubHeads = (hd: string, key: string, rowSpan = 1) =>
    (["ကျပ်", "ပဲ", "ရွေး", "Gram"] as const).map((label) => (
      <TableHead
        key={`${key}-${label}`}
        rowSpan={rowSpan}
        className={cn(TH2, hd, "whitespace-nowrap text-center text-xs")}
      >
        {label}
      </TableHead>
    ));
  const valueCells = (value: number, bg: string, color: string, key: string, amount: boolean, bold = false) => {
    const classes = cn(bg, color, "text-right text-sm tabular-nums", bold && "font-semibold");
    if (!isGoldGram) {
      return <TableCell key={key} className={classes}>{cell(value, amount)}</TableCell>;
    }
    const parts = weightParts(value);
    return (
      <Fragment key={key}>
        <TableCell className={classes}>{cell(parts[0])}</TableCell>
        <TableCell className={classes}>{cell(parts[1])}</TableCell>
        <TableCell className={classes}>{cell(parts[2])}</TableCell>
        <TableCell className={cn(classes, "border-r border-slate-200/80 dark:border-slate-700/80")}>{cell(parts[3], true)}</TableCell>
      </Fragment>
    );
  };

  const renderCells = (r: Omit<FaSrReportMovementRow, "category">, amount: boolean, bold = false) => (
    <>
      {valueCells(r.opening, C_OPEN, "", "opening", amount, bold)}
      {p.map((c) => valueCells(r.purchase[c] ?? 0, C_PURCHASE, V_EMERALD, `p-${c}`, amount, bold))}
      {valueCells(r.total_purchase, C_PURCHASE, V_EMERALD, "purchase-total", amount, bold)}
      {s.map((c) => valueCells(r.sale[c] ?? 0, C_SALE, V_AMBER, `s-${c}`, amount, bold))}
      {valueCells(r.total_sale, C_SALE, V_AMBER, "sale-total", amount, bold)}
      {valueCells(r.melting, C_ADJUST, V_PURPLE, "melting", amount, bold)}
      {valueCells(r.recreation, C_ADJUST, V_PURPLE, "recreation", amount, bold)}
      {valueCells(r.sold, C_SOLD, V_ROSE, "sold", amount, bold)}
      {valueCells(r.closing, C_CLOSE, V_BLUE, "closing", amount, bold)}
    </>
  );

  return (
    <Table containerClassName={TABLE_CONTAINER}>
      <thead className={THEAD}>
        <TableRow className="h-9 hover:bg-transparent">
          <TableHead rowSpan={isGoldGram ? 3 : 2} className={cn(TH1_CORNER, "text-xs font-medium uppercase tracking-wide")}>
            Item Category
          </TableHead>
          {isGoldGram ? (
            <TableHead colSpan={4} className={cn(TH1_SPAN, "text-center text-xs font-medium uppercase tracking-wide")}>{openLabel}</TableHead>
          ) : (
            <TableHead rowSpan={2} className={cn(TH1_SPAN, "text-center text-xs font-medium uppercase tracking-wide")}>{openLabel}</TableHead>
          )}
          <TableHead colSpan={(p.length + 1) * measureWidth} className={cn(TH_POS1, HD_EMERALD, "text-center text-xs font-medium uppercase tracking-wide")}>
            Internal Purchase
          </TableHead>
          <TableHead colSpan={(s.length + 1) * measureWidth} className={cn(TH_POS1, HD_AMBER, "text-center text-xs font-medium uppercase tracking-wide")}>
            Internal Sale
          </TableHead>
          {(["Melting", "Recreation", "Sold", closeLabel] as const).map((label, i) => (
            <TableHead
              key={label}
              colSpan={isGoldGram ? 4 : 1}
              rowSpan={isGoldGram ? 1 : 2}
              className={cn(
                TH_POS1_SPAN,
                i < 2 ? HD_PURPLE : i === 2 ? HD_ROSE : HD_BLUE,
                "text-center text-xs font-medium uppercase tracking-wide",
              )}
            >
              {label}
            </TableHead>
          ))}
        </TableRow>
        <TableRow className="h-8 hover:bg-transparent">
          {isGoldGram ? weightSubHeads(TH1_SPAN, "sub-opening", 2) : null}
          {p.map((c) => (
            <TableHead key={`mh-p-${c}`} colSpan={measureWidth} className={cn(TH2, HD_EMERALD, "text-center text-xs")}>{c}</TableHead>
          ))}
          <TableHead colSpan={measureWidth} className={cn(TH2, HD_EMERALD, "text-center text-xs")}>Total Inter Purchase</TableHead>
          {s.map((c) => (
            <TableHead key={`mh-s-${c}`} colSpan={measureWidth} className={cn(TH2, HD_AMBER, "text-center text-xs")}>{c}</TableHead>
          ))}
          <TableHead colSpan={measureWidth} className={cn(TH2, HD_AMBER, "text-center text-xs")}>Total Inter Sale</TableHead>
          {isGoldGram ? (
            <>
              {weightSubHeads(HD_PURPLE, "sub-melting", 2)}
              {weightSubHeads(HD_PURPLE, "sub-recreation", 2)}
              {weightSubHeads(HD_ROSE, "sub-sold", 2)}
              {weightSubHeads(HD_BLUE, "sub-closing", 2)}
            </>
          ) : null}
        </TableRow>
        {isGoldGram ? (
          <TableRow className="h-7 hover:bg-transparent">
            {p.map((c) => <Fragment key={`sub-p-${c}`}>{weightSubHeads(HD_EMERALD, `sub-p-${c}`)}</Fragment>)}
            {weightSubHeads(HD_EMERALD, "sub-p-total")}
            {s.map((c) => <Fragment key={`sub-s-${c}`}>{weightSubHeads(HD_AMBER, `sub-s-${c}`)}</Fragment>)}
            {weightSubHeads(HD_AMBER, "sub-s-total")}
          </TableRow>
        ) : null}
      </thead>
      <TableBody>
        {visibleRows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={emptyColSpan} className="py-6 text-center text-sm text-muted-foreground">
              {REPORT_EMPTY_MESSAGE}
            </TableCell>
          </TableRow>
        ) : (
          visibleRows.map((r) => (
            <TableRow key={r.category}>
              <TableCell className={cn(TD_FIRST, "text-sm font-medium")}>{r.category}</TableCell>
              {renderCells(r, isAmount)}
            </TableRow>
          ))
        )}
        <TableRow className={GT_ROW}>
          <TableCell className={cn(TD_FIRST_GT, "text-sm")}>Grand Total</TableCell>
          {renderCells(grand, isAmount, true)}
        </TableRow>
      </TableBody>
    </Table>
  );
}

/* ---------------------------------------------------------------- */
/*  Report-3 — Daily Stock Balance                                    */
/* ---------------------------------------------------------------- */

function BalanceTable({ d }: { d: FaSrReportBalanceData }) {
  const rows = filterDiamondBalanceRows(d.rows);
  const groups = [
    { label: "Diamond", hd: HD_SKY, bg: C_SKY, val: "" },
    { label: "Diamond (GIA)", hd: HD_INDIGO, bg: C_INDIGO, val: "" },
    { label: "Gem", hd: HD_TEAL, bg: C_TEAL, val: "" },
    { label: "Total", hd: HD_BLUE, bg: C_CLOSE, val: V_BLUE },
  ];
  const cells = (v: { qty: number; amount: number }, bg: string, val: string, bold = false) => (
    <>
      <TableCell className={cn(bg, val, "text-right text-sm", bold && "font-semibold")}>{cell(v.qty)}</TableCell>
      <TableCell className={cn(bg, val, "text-right text-sm", bold && "font-semibold")}>{cell(v.amount, true)}</TableCell>
    </>
  );
  return (
    <Table containerClassName={TABLE_CONTAINER}>
      <thead className={THEAD}>
        <TableRow className="h-9 hover:bg-transparent">
          <TableHead rowSpan={2} className={cn(TH1_CORNER, "text-xs font-medium uppercase tracking-wide")}>
            Item Category
          </TableHead>
          {groups.map((g) => (
            <TableHead key={g.label} colSpan={2} className={cn(TH_POS1, g.hd, "text-center text-xs font-medium uppercase tracking-wide")}>
              {g.label}
            </TableHead>
          ))}
        </TableRow>
        <TableRow className="h-8 hover:bg-transparent">
          {groups.map((g) => (
            <SubTh key={g.label} hd={g.hd} />
          ))}
        </TableRow>
      </thead>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={9} className="py-6 text-center text-sm text-muted-foreground">
              {REPORT_EMPTY_MESSAGE}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((r) => (
            <TableRow key={r.category}>
              <TableCell className={cn(TD_FIRST, "text-sm font-medium")}>{r.category}</TableCell>
              {cells(r.diamond, C_SKY, "")}
              {cells(r.gia, C_INDIGO, "")}
              {cells(r.gem, C_TEAL, "")}
              {cells(r.total, C_CLOSE, V_BLUE, true)}
            </TableRow>
          ))
        )}
        <TableRow className={GT_ROW}>
          <TableCell className={cn(TD_FIRST_GT, "text-sm")}>Grand Total</TableCell>
          {cells(d.grand_total.diamond, C_SKY, "", true)}
          {cells(d.grand_total.gia, C_INDIGO, "", true)}
          {cells(d.grand_total.gem, C_TEAL, "", true)}
          {cells(d.grand_total.total, C_CLOSE, V_BLUE, true)}
        </TableRow>
      </TableBody>
    </Table>
  );
}

function PlatinumBalanceTable({ d }: { d: FaSrPlatinumBalanceData }) {
  const rows = filterPlatinumBalanceRows(d.rows);
  const ptCells = (v: { qty: number; gram: number }, bold = false) => (
    <>
      <TableCell className={cn(C_SKY, "text-right text-sm", bold && "font-semibold")}>{cell(v.qty)}</TableCell>
      <TableCell className={cn(C_SKY, "text-right text-sm", bold && "font-semibold")}>{cell(v.gram, true)}</TableCell>
    </>
  );
  const totalCells = (v: { qty: number; amount: number }, bold = false) => (
    <>
      <TableCell className={cn(C_CLOSE, V_BLUE, "text-right text-sm", bold && "font-semibold")}>{cell(v.qty)}</TableCell>
      <TableCell className={cn(C_CLOSE, V_BLUE, "text-right text-sm", bold && "font-semibold")}>{cell(v.amount, true)}</TableCell>
    </>
  );
  return (
    <Table containerClassName={TABLE_CONTAINER}>
      <thead className={THEAD}>
        <TableRow className="h-9 hover:bg-transparent">
          <TableHead rowSpan={2} className={cn(TH1_CORNER, "text-xs font-medium uppercase tracking-wide")}>
            Item Category
          </TableHead>
          <TableHead colSpan={2} className={cn(TH_POS1, HD_SKY, "text-center text-xs font-medium uppercase tracking-wide")}>
            Platinum
          </TableHead>
          <TableHead colSpan={2} className={cn(TH_POS1, HD_BLUE, "text-center text-xs font-medium uppercase tracking-wide")}>
            Total
          </TableHead>
        </TableRow>
        <TableRow className="h-8 hover:bg-transparent">
          <SubTh hd={HD_SKY} valueLabel="Gram" />
          <SubTh hd={HD_BLUE} valueLabel="Amount" />
        </TableRow>
      </thead>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={5} className="py-6 text-center text-sm text-muted-foreground">
              {REPORT_EMPTY_MESSAGE}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((r) => (
            <TableRow key={r.category}>
              <TableCell className={cn(TD_FIRST, "text-sm font-medium")}>{r.category}</TableCell>
              {ptCells(r.platinum)}
              {totalCells(r.total, true)}
            </TableRow>
          ))
        )}
        <TableRow className={GT_ROW}>
          <TableCell className={cn(TD_FIRST_GT, "text-sm")}>Grand Total</TableCell>
          {ptCells(d.grand_total.platinum, true)}
          {totalCells(d.grand_total.total, true)}
        </TableRow>
      </TableBody>
    </Table>
  );
}

/** Report-3 Gold: density columns × (Qty / K / P / Y / Gram) + 16-pe Total. */
function GoldBalanceTable({ d }: { d: FaSrGoldBalanceData }) {
  const rows = filterGoldBalanceRows(d.rows);
  const cols = visibleGoldBalanceColumns(d.density_columns, d.grand_total);
  const PALETTE = [
    { hd: HD_SKY, bg: C_SKY },
    { hd: HD_EMERALD, bg: C_PURCHASE },
    { hd: HD_AMBER, bg: C_SALE },
    { hd: HD_PURPLE, bg: C_ADJUST },
    { hd: HD_INDIGO, bg: C_INDIGO },
    { hd: HD_TEAL, bg: C_TEAL },
    { hd: HD_ROSE, bg: C_SOLD },
  ];
  const empty: FaSrGoldBalanceGroup = { qty: 0, kyat: 0, pe: 0, ywe: 0, gram: 0 };
  const weightCells = (
    v: FaSrGoldBalanceGroup,
    bg: string,
    val = "",
    bold = false,
  ) => (
    <>
      <TableCell className={cn(bg, val, "text-right text-sm", bold && "font-semibold")}>{cell(v.qty)}</TableCell>
      <TableCell className={cn(bg, val, "text-right text-sm", bold && "font-semibold")}>{cell(v.kyat)}</TableCell>
      <TableCell className={cn(bg, val, "text-right text-sm", bold && "font-semibold")}>{cell(v.pe)}</TableCell>
      <TableCell className={cn(bg, val, "text-right text-sm", bold && "font-semibold")}>{cell(v.ywe)}</TableCell>
      <TableCell className={cn(bg, val, "border-r border-slate-200/80 text-right text-sm dark:border-slate-700/80", bold && "font-semibold")}>{cell(v.gram, true)}</TableCell>
    </>
  );
  const weightSubTh = (hd?: string, key?: string) => {
    const cls = hd ? `${TH_POS2} ${hd}` : TH2;
    return ["Qty", "K", "P", "Y", "Gram"].map((s) => (
      <TableHead key={`${key ?? "w"}-${s}`} className={cn(cls, "whitespace-nowrap text-center text-[11px]")}>
        {s}
      </TableHead>
    ));
  };
  const colSpan = 1 + (cols.length + 1) * 5;

  return (
    <Table containerClassName={TABLE_CONTAINER}>
      <thead className={THEAD}>
        <TableRow className="h-9 hover:bg-transparent">
          <TableHead rowSpan={2} className={cn(TH1_CORNER, "text-xs font-medium uppercase tracking-wide")}>
            Item Category
          </TableHead>
          {cols.map((c, i) => (
            <TableHead key={c.key} colSpan={5} title={c.legacy_values?.join(", ")} className={cn(TH_POS1, PALETTE[i % PALETTE.length].hd, "whitespace-nowrap text-center text-xs font-medium")}>
              <span className="inline-flex items-center gap-1.5">
                {c.label}
                {c.unmapped ? <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">Unmapped</span> : null}
              </span>
            </TableHead>
          ))}
          <TableHead colSpan={5} className={cn(TH_POS1, HD_BLUE, "whitespace-nowrap text-center text-xs font-medium")}>
            စုစုပေါင်း ( Convert to 16 Density )
          </TableHead>
        </TableRow>
        <TableRow className="h-8 hover:bg-transparent">
          {cols.map((c, i) => (
            <Fragment key={c.key}>{weightSubTh(PALETTE[i % PALETTE.length].hd, c.key)}</Fragment>
          ))}
          <Fragment key="total-sub">{weightSubTh(HD_BLUE, "total")}</Fragment>
        </TableRow>
      </thead>
      <TableBody>
        {rows.length === 0 ? (
          <TableRow>
            <TableCell colSpan={colSpan} className="py-6 text-center text-sm text-muted-foreground">
              {REPORT_EMPTY_MESSAGE}
            </TableCell>
          </TableRow>
        ) : (
          rows.map((r) => (
            <TableRow key={r.category}>
              <TableCell className={cn(TD_FIRST, "text-sm font-medium")}>{r.category}</TableCell>
              {cols.map((c, i) => (
                <Fragment key={c.key}>{weightCells(r.groups[c.key] ?? empty, PALETTE[i % PALETTE.length].bg)}</Fragment>
              ))}
              <Fragment key="total">{weightCells(r.total, C_CLOSE, V_BLUE, true)}</Fragment>
            </TableRow>
          ))
        )}
        <TableRow className={GT_ROW}>
          <TableCell className={cn(TD_FIRST_GT, "text-sm")}>Grand Total</TableCell>
          {cols.map((c, i) => (
            <Fragment key={c.key}>{weightCells(d.grand_total.groups[c.key] ?? empty, PALETTE[i % PALETTE.length].bg, "", true)}</Fragment>
          ))}
          <Fragment key="total">{weightCells(d.grand_total.total, C_CLOSE, V_BLUE, true)}</Fragment>
        </TableRow>
      </TableBody>
    </Table>
  );
}

/* ---------------------------------------------------------------- */
/*  Workbench                                                         */
/* ---------------------------------------------------------------- */

export function ReportsWorkbench() {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialToday = yangonIsoDate();
  const initialFrom = isValidIsoDate(searchParams.get("from_date"))
    ? searchParams.get("from_date")!
    : initialToday;
  const initialTo = isValidIsoDate(searchParams.get("to_date"))
    ? searchParams.get("to_date")!
    : initialFrom;
  const initialPreset = isDatePresetKey(searchParams.get("preset"))
    ? (searchParams.get("preset") as DatePresetKey)
    : initialFrom === initialTo && initialFrom === initialToday
      ? ("today" as DatePresetKey)
      : null;

  const [metal, setMetal] = useState<MetalTab>(() => {
    const m = searchParams.get("metal");
    return m === "Platinum" || m === "Gold" || m === "Diamond" || m === "AC Gold" || m === "Shan Shan NK" ? m : "Diamond";
  });
  const [report, setReport] = useState<1 | 2 | 3>(() => {
    const n = Number(searchParams.get("report"));
    return n === 1 || n === 2 || n === 3 ? n : 1;
  });
  const [branchId, setBranchId] = useState<string>(
    () => lockedBranchId ?? (searchParams.get("branch_id") === "all" ? "" : searchParams.get("branch_id") ?? ""),
  );
  const [fromDate, setFromDate] = useState(initialFrom);
  const [toDate, setToDate] = useState(initialTo < initialFrom ? initialFrom : initialTo);
  const [datePreset, setDatePreset] = useState<DatePresetKey | null>(initialPreset);
  const [gramPriceInput, setGramPriceInput] = useState<string>("");
  const [gramPriceTouched, setGramPriceTouched] = useState(false);

  useLockedBranchSelection(setBranchId);

  // Persist shared filters in the URL so metal / report tab switches keep the range.
  useEffect(() => {
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("from_date", fromDate);
    qs.set("to_date", toDate);
    if (datePreset) qs.set("preset", datePreset);
    else qs.delete("preset");
    if (branchId) qs.set("branch_id", branchId);
    else qs.set("branch_id", "all");
    qs.set("metal", metal);
    qs.set("report", String(report));
    const next = qs.toString();
    if (next !== searchParams.toString()) {
      router.replace(`${pathname}?${next}`, { scroll: false });
    }
  }, [branchId, datePreset, fromDate, toDate, metal, report, pathname, router, searchParams]);

  const applyPreset = (key: DatePresetKey) => {
    const range = rangeForPreset(key);
    setDatePreset(key);
    setFromDate(range.from);
    setToDate(range.to);
  };

  const resetFilters = () => {
    const today = yangonIsoDate();
    if (!isBranchLocked) setBranchId("");
    setDatePreset("today");
    setFromDate(today);
    setToDate(today);
    setGramPriceTouched(false);
    setGramPriceInput("");
  };

  const filtersActive =
    (!isBranchLocked && !!branchId) ||
    datePreset !== "today" ||
    fromDate !== yangonIsoDate() ||
    toDate !== yangonIsoDate();

  const onFromChange = (value: string) => {
    const next = value || yangonIsoDate();
    setDatePreset(null);
    setFromDate(next);
    if (next > toDate) setToDate(next);
  };

  const onToChange = (value: string) => {
    const next = value || yangonIsoDate();
    setDatePreset(null);
    setToDate(next);
    if (next < fromDate) setFromDate(next);
  };

  const isDiamond = metal === "Diamond";
  const isPlatinum = metal === "Platinum";
  const isGold = metal === "Gold";
  const isAcGold = metal === "AC Gold";
  const isGoldNk = metal === "Shan Shan NK";
  const isLiveMetal = isDiamond || isPlatinum || isGold;
  const editableUnitRate =
    report === 3 && jewelleryConfig(metal)?.hasEditableUnitRate === true;

  const { data: branches } = useFaSrBranches();
  const diamond = useFaSrDiamondReport(report, {
    branchId: branchId || "all",
    fromDate,
    toDate,
    enabled: isDiamond,
  });
  const platinum = useFaSrPlatinumReport(report, {
    branchId: branchId || "all",
    fromDate,
    toDate,
    gramPrice:
      editableUnitRate && isPlatinum && gramPriceTouched && gramPriceInput !== ""
        ? gramPriceInput
        : undefined,
    enabled: isPlatinum,
  });
  const gold = useFaSrGoldReport(report, {
    branchId: branchId || "all",
    fromDate,
    toDate,
    enabled: isGold,
  });
  const { exportFile, busy: exportBusy } = useFaSrExport();

  const payload = (isDiamond ? diamond.data : isPlatinum ? platinum.data : isGold ? gold.data : null) as
    | FaSrDiamondReportPayload
    | FaSrPlatinumReportPayload
    | FaSrGoldReportPayload
    | null;
  const loading = isDiamond ? diamond.loading : isPlatinum ? platinum.loading : isGold ? gold.loading : false;

  useEffect(() => {
    if (!isPlatinum || gramPriceTouched) return;
    const gp = platinum.data?.kpis?.gram_price ?? platinum.data?.meta?.gram_price;
    if (gp !== undefined && gp !== null) {
      setGramPriceInput(String(gp));
    }
  }, [isPlatinum, gramPriceTouched, platinum.data]);

  useEffect(() => {
    if (!isPlatinum) {
      setGramPriceTouched(false);
    }
  }, [isPlatinum]);

  const scopedBranchRows = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? [])
          .filter((b) => (b.status ?? "active") !== "inactive")
          .map((b) => ({
            value: b.id,
            label: branchLabel(b),
            searchKeywords: `${b.name} ${b.code ?? ""} ${b.mtl_shop_no ?? ""}`,
          })),
      [branches],
    ),
  );
  const branchOptions = useMemo(
    () => [
      ...(isBranchLocked ? [] : [{ value: "all", label: "All Branches" }]),
      ...scopedBranchRows,
    ],
    [isBranchLocked, scopedBranchRows],
  );

  const meta = payload?.meta;
  const parsedUnitRate = Number(gramPriceInput);
  const unitRate =
    gramPriceInput !== "" && Number.isFinite(parsedUnitRate)
      ? parsedUnitRate
      : Number(meta?.gram_price ?? 0);
  const data = (() => {
    const raw = payload?.data;
    if (!editableUnitRate || !raw || !("gram_price" in raw)) return raw;
    return applyUnitRate(raw as FaSrPlatinumBalanceData, unitRate);
  })();
  const printPayload =
    isPlatinum && editableUnitRate && payload && data
      ? {
          ...(payload as FaSrPlatinumReportPayload),
          meta: { ...(payload as FaSrPlatinumReportPayload).meta, gram_price: unitRate },
          kpis: { ...(payload as FaSrPlatinumReportPayload).kpis, gram_price: unitRate },
          data,
        }
      : payload;
  const titles = isPlatinum ? PLATINUM_TITLES : isGold ? GOLD_TITLES : DIAMOND_TITLES;
  const exportRangeSlug = fromDate === toDate ? toDate : `${fromDate}_to_${toDate}`;
  const sharedExportParams = {
    branch_id: branchId || "all",
    from_date: fromDate,
    to_date: toDate,
    date: toDate,
  };

  const onExport = (section?: Report2Section) => {
    const sectionSuffix = report === 2 && section ? `_${section}` : "";
    void exportFile(
      `/fa-sr/reports/${metal.toLowerCase()}/${report}/export`,
      `${metal}_Report-${report}${sectionSuffix}_${exportRangeSlug}`,
      {
        ...sharedExportParams,
        ...(isPlatinum && editableUnitRate && gramPriceInput !== "" ? { gram_price: gramPriceInput } : {}),
        ...(report === 2 && section ? { section } : {}),
      },
    );
  };

  const onPrint = (section?: Report2Section) => {
    if (!payload) return;
    if (isPlatinum) {
      printPlatinumReport(
        report,
        (printPayload ?? payload) as FaSrPlatinumReportPayload,
        section ? { section } : undefined,
      );
      return;
    }
    if (isGold) {
      printGoldReport(report, payload as FaSrGoldReportPayload, section ? { section } : undefined);
      return;
    }
    printDiamondReport(report, payload as FaSrDiamondReportPayload, section ? { section } : undefined);
  };

  if (isAcGold || isGoldNk) {
    return (
      <div className="space-y-4 p-6">
        <PillTabs
          tabs={METAL_TABS.map((m) => ({ key: m as MetalTab, label: m }))}
          active={metal}
          onChange={setMetal}
        />
        <PillTabs
          tabs={
            isAcGold
              ? [{ key: 1 as 1 | 2 | 3, label: "Report" }]
              : [
                  { key: 1 as 1 | 2 | 3, label: "Report" },
                  { key: 2 as 1 | 2 | 3, label: "Report-1" },
                ]
          }
          active={isAcGold ? 1 : report === 2 ? 2 : 1}
          onChange={setReport}
        />
        {isAcGold ? <GoldAcReportWorkbench /> : <GoldNkReportWorkbench report={report === 2 ? 2 : 1} />}
      </div>
    );
  }

  return (
    <div className="space-y-4 p-6">
      {/* Primary metal pill tabs */}
      <PillTabs
        tabs={METAL_TABS.map((m) => ({ key: m as MetalTab, label: m }))}
        active={metal}
        onChange={setMetal}
      />

      {/* Secondary report pill tabs */}
      <PillTabs
        tabs={REPORT_TABS.map((t) => ({ key: t.no as 1 | 2 | 3, label: t.label }))}
        active={report}
        onChange={setReport}
        disabled={() => !isLiveMetal}
      />

      <PageHeader
        className="py-2"
        title={
          <span className="flex items-start gap-2">
            <BarChart3 className="mt-0.5 h-6 w-6 shrink-0 text-primary" />
            <span className="flex flex-col space-y-1.5">
              <span className="text-sm font-semibold leading-relaxed">
                {meta ? `${meta.company} ၊ ${meta.branch_label}` : "29 စိန်ရွှေ ရတနာဆိုင်"}
              </span>
            </span>
          </span>
        }
        subtitle={
          <span className="flex flex-col">
            <span>{titles[report]}</span>
            {meta ? (
              <span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                {meta.date_label}
              </span>
            ) : null}
            {editableUnitRate && meta ? (
              <span className="mt-1.5 text-xs text-muted-foreground">
                1 Gram Price: {fmtAmt(unitRate)} Ks
              </span>
            ) : null}
          </span>
        }
      />

      <FilterBar>
        <FilterField label="ဆိုင်အမှတ်" className="lg:col-span-3">
          <SearchableSelect
            value={branchId || "all"}
            onChange={(v) => setBranchId(v === "all" ? "" : v)}
            options={branchOptions}
            placeholder="All Branches"
            searchThreshold={6}
            disabled={isBranchLocked}
          />
        </FilterField>
        <FilterField label="From" className="lg:col-span-2">
          <Input
            type="date"
            className={inputCls}
            value={fromDate}
            max={toDate}
            onChange={(e) => onFromChange(e.target.value)}
          />
        </FilterField>
        <FilterField label="To" className="lg:col-span-2">
          <Input
            type="date"
            className={inputCls}
            value={toDate}
            min={fromDate}
            onChange={(e) => onToChange(e.target.value)}
          />
        </FilterField>
        <div className="flex flex-wrap items-center gap-2 pt-1 lg:col-span-12">
          {DATE_PRESETS.map((preset) => (
            <button
              key={preset.key}
              type="button"
              onClick={() => applyPreset(preset.key)}
              className={cn(
                "rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                datePreset === preset.key
                  ? "border-primary bg-primary/10 text-primary"
                  : "border-border/80 bg-background text-muted-foreground hover:bg-accent hover:text-foreground",
              )}
            >
              {preset.label}
            </button>
          ))}
          {filtersActive ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 shrink-0"
              onClick={resetFilters}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset
            </Button>
          ) : null}
        </div>
      </FilterBar>

      {isGold ? (
        <KpiGrid columns={4}>
          <KpiCard label="TOTAL CLOSING QTY" value={fmtQty((payload as FaSrGoldReportPayload | null)?.kpis?.closing_qty ?? 0)} />
          <KpiCard
            label="TOTAL CLOSING GRAM"
            value={fmtAmt((payload as FaSrGoldReportPayload | null)?.kpis?.closing_gram ?? 0)}
            tone="emerald"
          />
          <KpiCard
            label="TOTAL CLOSING GRAM (16 PE)"
            value={fmtAmt((payload as FaSrGoldReportPayload | null)?.kpis?.closing_gram16 ?? 0)}
            tone="blue"
          />
          <KpiCard
            label="SOLD QTY"
            value={fmtQty((payload as FaSrGoldReportPayload | null)?.kpis?.daily_sold_qty ?? 0)}
            tone="amber"
          />
        </KpiGrid>
      ) : isPlatinum ? (
        <KpiGrid columns={4}>
          <KpiCard label="TOTAL CLOSING QTY" value={fmtQty((payload as FaSrPlatinumReportPayload | null)?.kpis?.closing_qty ?? 0)} />
          <KpiCard
            label="TOTAL CLOSING GRAM"
            value={fmtAmt((payload as FaSrPlatinumReportPayload | null)?.kpis?.closing_gram ?? 0)}
            tone="emerald"
          />
          <KpiCard
            label="1 GRAM PRICE"
            value={fmtAmt(
              editableUnitRate
                ? unitRate
                : ((payload as FaSrPlatinumReportPayload | null)?.kpis?.gram_price ?? Number(gramPriceInput || 0)),
            )}
            unit="Ks"
            tone="blue"
          />
          <KpiCard
            label="SOLD QTY"
            value={fmtQty((payload as FaSrPlatinumReportPayload | null)?.kpis?.daily_sold_qty ?? 0)}
            tone="amber"
          />
        </KpiGrid>
      ) : (
        <KpiGrid columns={4}>
          <KpiCard label="TOTAL CLOSING QTY" value={fmtQty((payload as FaSrDiamondReportPayload | null)?.kpis?.closing_qty ?? 0)} />
          <KpiCard
            label="TOTAL CLOSING AMOUNT"
            value={fmtAmt((payload as FaSrDiamondReportPayload | null)?.kpis?.closing_amount ?? 0)}
            unit="Ks"
            tone="emerald"
          />
          <KpiCard
            label="DIAMOND (GIA) AMOUNT"
            value={fmtAmt((payload as FaSrDiamondReportPayload | null)?.kpis?.gia_amount ?? 0)}
            unit="Ks"
            tone="blue"
          />
          <KpiCard
            label="SOLD QTY"
            value={fmtQty((payload as FaSrDiamondReportPayload | null)?.kpis?.daily_sold_qty ?? 0)}
            tone="amber"
          />
        </KpiGrid>
      )}

      {!isLiveMetal ? (
        <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border/70 text-sm text-muted-foreground">
          {metal} reports — coming soon
        </div>
      ) : loading ? (
        <div className="flex h-40 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : !data ? null : (
        <>
          {report === 1 ? (
            <div>
              <ReportSectionBar
                title={titles[1]}
                onExport={() => onExport()}
                onPrint={() => onPrint()}
                exportBusy={exportBusy}
                disabled={loading || !payload}
              />
              <PriceRangeTable d={data as FaSrReportPriceRangeData} />
              <SignatureFooter labels={SIGS[1]} />
            </div>
          ) : null}
          {report === 2 ? (
            <MovementView
              d={data as FaSrReportMovementData}
              goldWeightBreakdown={isGold}
              onExportSection={(section) => onExport(section)}
              onPrintSection={(section) => onPrint(section)}
              exportBusy={exportBusy}
              disabled={loading || !payload}
            />
          ) : null}
          {report === 3 && isDiamond ? (
            <div>
              <ReportSectionBar
                title={titles[3]}
                onExport={() => onExport()}
                onPrint={() => onPrint()}
                exportBusy={exportBusy}
                disabled={loading || !payload}
              />
              <BalanceTable d={data as FaSrReportBalanceData} />
              <SignatureFooter labels={SIGS[3]} />
            </div>
          ) : null}
          {report === 3 && isPlatinum ? (
            <div>
              <ReportSectionBar
                title={titles[3]}
                onExport={() => onExport()}
                onPrint={() => onPrint()}
                exportBusy={exportBusy}
                disabled={loading || !payload}
                extra={
                  editableUnitRate ? (
                    <div className="flex w-full flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
                      <UnitRateNote />
                      <label
                        title="Edit 1 Gram Price (Ks) — recalculates the table"
                        className="flex h-10 w-full items-center overflow-hidden rounded-md border border-input bg-card shadow-sm focus-within:ring-2 focus-within:ring-ring/30 dark:bg-input/30 xl:h-9 xl:w-auto xl:shrink-0"
                      >
                      <span className="flex h-full shrink-0 items-center gap-1.5 whitespace-nowrap border-r border-input bg-muted/60 px-3 text-xs font-medium text-muted-foreground">
                        <Coins className="h-3.5 w-3.5" />
                        1 Gram Price
                      </span>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        inputMode="decimal"
                        aria-label="Edit 1 Gram Price (Ks)"
                        title="Edit 1 Gram Price (Ks) — recalculates the table"
                        value={gramPriceInput}
                        onChange={(e) => {
                          setGramPriceTouched(true);
                          setGramPriceInput(e.target.value);
                        }}
                        onFocus={(e) => e.currentTarget.select()}
                        placeholder="0"
                        className="h-full min-w-[140px] flex-1 bg-transparent px-3 text-right text-base font-semibold text-foreground tabular-nums outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none xl:w-56 xl:flex-none"
                      />
                      <span className="flex h-full shrink-0 select-none items-center whitespace-nowrap pr-3 text-xs font-medium text-muted-foreground">
                        Ks
                      </span>
                      </label>
                    </div>
                  ) : null
                }
              />
              <PlatinumBalanceTable d={data as FaSrPlatinumBalanceData} />
              <SignatureFooter labels={SIGS[3]} />
            </div>
          ) : null}
          {report === 3 && isGold ? (
            <div>
              <ReportSectionBar
                title={titles[3]}
                onExport={() => onExport()}
                onPrint={() => onPrint()}
                exportBusy={exportBusy}
                disabled={loading || !payload}
              />
              <GoldBalanceTable d={data as FaSrGoldBalanceData} />
              <SignatureFooter labels={SIGS[3]} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

function MovementView({
  d,
  goldWeightBreakdown,
  onExportSection,
  onPrintSection,
  exportBusy,
  disabled,
}: {
  d: FaSrReportMovementData;
  goldWeightBreakdown: boolean;
  onExportSection: (section: Report2Section) => void;
  onPrintSection: (section: Report2Section) => void;
  exportBusy: boolean;
  disabled: boolean;
}) {
  const isGram = d.value_label === "Gram";
  return (
    <div className="space-y-8">
      <div>
        <ReportSectionBar
          title={d.qty_title}
          onExport={() => onExportSection("qty")}
          onPrint={() => onPrintSection("qty")}
          exportBusy={exportBusy}
          disabled={disabled}
        />
        <MovementTable d={d} rows={d.qty_rows} grand={d.qty_grand_total} openLabel="Opening Qty" closeLabel="Closing Qty" />
        <SignatureFooter labels={SIGS[2]} />
      </div>
      <div>
        <ReportSectionBar
          title={d.amount_title}
          onExport={() => onExportSection("amount")}
          onPrint={() => onPrintSection("amount")}
          exportBusy={exportBusy}
          disabled={disabled}
        />
        <MovementTable
          d={d}
          rows={d.amount_rows}
          grand={d.amount_grand_total}
          openLabel={isGram ? "Opening Gram" : "Opening Amount"}
          closeLabel={isGram ? "Closing Gram" : "Closing Amount"}
          goldWeightBreakdown={goldWeightBreakdown}
        />
        <SignatureFooter labels={SIGS[2]} />
      </div>
    </div>
  );
}
