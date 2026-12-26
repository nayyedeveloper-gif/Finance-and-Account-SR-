"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useFaSrBranches,
  useFaSrExport,
  useFaSrSalesPerformance,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrSalesPerformanceMetal,
  FaSrSalesPerformancePayload,
  FaSrSalesPerformanceUnit,
} from "@/modules/fa-sr/types";
import { printSalesPerformanceReport } from "@/modules/fa-sr/components/reports-print";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import {
  useInventoryBranchScope,
  useLockedBranchSelection,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { ReportFilterBar } from "@/modules/fa-sr/components/report-filter-bar";
import {
  isDatePresetKey,
  isValidIsoDate,
  rangeForPreset,
  yangonIsoDate,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/components/ui/table";
import { Download, Loader2, Printer } from "lucide-react";
import { cn } from "@/lib/utils";

const METALS: Array<{ tab: string; key: FaSrSalesPerformanceMetal }> = [
  { tab: "Diamond", key: "diamond" },
  { tab: "Platinum", key: "platinum" },
  { tab: "Gold", key: "gold" },
  { tab: "AC Gold", key: "gold-ac" },
  { tab: "Shan Shan NK", key: "gold-nk" },
];

const REPORT_TABS: Array<{ no: 1 | 2; label: string }> = [
  { no: 1, label: "New & Return" },
  { no: 2, label: "Net Sales" },
];

const SIGS = ["Prepared By", "Checked By", "Reviewed By", "Approved By"];

const UNIT_LABELS: Record<FaSrSalesPerformanceUnit, string> = {
  qty: "Qty",
  kyat: "K",
  pe: "P",
  ywe: "Y",
  gram: "Gram",
  amount: "Amount",
};

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

const fmtQty = (n: number) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const fmtAmt = (n: number) => formatMoney(Number(n || 0));
const cellText = (n: number | undefined, unit: FaSrSalesPerformanceUnit) => {
  const v = Number(n || 0);
  if (v === 0) return "";
  return unit === "amount" ? fmtAmt(v) : fmtQty(v);
};

const THEAD = "[&_tr]:border-b [&_tr]:hover:bg-transparent";
const TH_BASE =
  "border-r border-slate-200/80 bg-slate-50 dark:border-slate-700/80 dark:bg-slate-800/95";
const TH_TOTAL = "bg-amber-50/80 dark:bg-amber-950/30";
const TD_BASE = "border-r border-slate-200/80 dark:border-slate-700/80";
const TD_TOTAL = "bg-amber-50/60 dark:bg-amber-950/20";
const GT_ROW =
  "bg-slate-50 font-semibold hover:bg-slate-50 dark:bg-slate-800/95 dark:hover:bg-slate-800/95";

const isDerivedGroup = (key: string) => key === "total" || key === "net";

/** Top pill tab row — same shell as Reports / Sales Invoices. */
function PillTabs<T extends string | number>({
  tabs,
  active,
  onChange,
}: {
  tabs: ReadonlyArray<{ key: T; label: string }>;
  active: T;
  onChange: (k: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {tabs.map((t) => (
        <button
          key={String(t.key)}
          type="button"
          onClick={() => onChange(t.key)}
          className={cn(
            "flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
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

function SignatureFooter({ labels }: { labels: string[] }) {
  return (
    <div className="mt-14 flex items-end justify-between px-6 pb-4">
      {labels.map((s) => (
        <div
          key={s}
          className="w-40 border-t border-dashed border-border pt-2 text-center text-xs text-muted-foreground"
        >
          {s}
        </div>
      ))}
    </div>
  );
}

/** Title + Excel Export / Print sitting directly above the report table. */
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
    <div className="mb-3 flex flex-col gap-2 lg:flex-row lg:items-center lg:justify-between">
      <h3 className="min-w-0 text-sm font-semibold leading-snug">{title}</h3>
      <div className="flex shrink-0 items-center gap-2 self-end lg:self-auto">
        {extra}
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
  );
}

function SalesPerformanceTable({ payload }: { payload: FaSrSalesPerformancePayload }) {
  const { units, groups, rows, grand_total } = payload;

  const cellsFor = (map: Record<string, Record<string, number | undefined>>, derived = false) =>
    groups.map((g) =>
      units.map((u) => (
        <TableCell
          key={`${g.key}-${u}`}
          className={cn(
            TD_BASE,
            "text-right tabular-nums",
            (derived || isDerivedGroup(g.key)) && TD_TOTAL,
          )}
        >
          {cellText(map[g.key]?.[u], u)}
        </TableCell>
      )),
    );

  return (
    <Table containerClassName="max-h-none border-border/70">
      <thead className={THEAD}>
        <TableRow className="h-9 hover:bg-transparent">
          <TableHead rowSpan={2} className={cn(TH_BASE, "text-xs font-medium uppercase tracking-wide")}>
            Branch
          </TableHead>
          <TableHead rowSpan={2} className={cn(TH_BASE, "text-xs font-medium uppercase tracking-wide")}>
            Township
          </TableHead>
          <TableHead rowSpan={2} className={cn(TH_BASE, "text-center text-xs font-medium uppercase tracking-wide")}>
            Type
          </TableHead>
          {groups.map((g) => (
            <TableHead
              key={g.key}
              colSpan={units.length}
              className={cn(
                TH_BASE,
                "text-center text-xs font-medium uppercase tracking-wide",
                isDerivedGroup(g.key) && TH_TOTAL,
              )}
            >
              {g.label}
            </TableHead>
          ))}
        </TableRow>
        <TableRow className="h-9 hover:bg-transparent">
          {groups.map((g) =>
            units.map((u) => (
              <TableHead
                key={`${g.key}-${u}`}
                className={cn(
                  TH_BASE,
                  "text-center text-[11px] font-medium uppercase tracking-wide",
                  isDerivedGroup(g.key) && TH_TOTAL,
                )}
              >
                {UNIT_LABELS[u]}
              </TableHead>
            )),
          )}
        </TableRow>
      </thead>
      <TableBody>
        {rows.map((r, i) => {
          const pairedOnline = rows[i + 1]?.branch_id === r.branch_id && rows[i + 1]?.type === "Online";
          const showBranch = i === 0 || rows[i - 1]?.branch_id !== r.branch_id;
          return (
          <TableRow key={`${r.branch_id}-${r.type}`} className="hover:bg-transparent">
            {showBranch ? (
              <Fragment>
                <TableCell rowSpan={pairedOnline ? 2 : 1} className={cn(TD_BASE, "align-middle font-medium")}>
                  {r.branch}
                </TableCell>
                <TableCell rowSpan={pairedOnline ? 2 : 1} className={cn(TD_BASE, "align-middle text-muted-foreground")}>
                  {r.township ?? ""}
                </TableCell>
              </Fragment>
            ) : null}
            <TableCell className={cn(TD_BASE, "text-center text-muted-foreground")}>
              {r.type}
            </TableCell>
            {cellsFor(r.groups)}
          </TableRow>
          );
        })}
        <TableRow className={GT_ROW}>
          <TableCell colSpan={3} className={cn(TD_BASE, "font-semibold")}>
            Grand Total
          </TableCell>
          {cellsFor(grand_total, true)}
        </TableRow>
      </TableBody>
    </Table>
  );
}

/* ---------------------------------------------------------------- */
/*  Workbench                                                        */
/* ---------------------------------------------------------------- */

export function SalesPerformanceWorkbench() {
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
    ? (searchParams.get("preset") as ReportDatePresetKey)
    : initialFrom === initialTo && initialFrom === initialToday
      ? ("today" as ReportDatePresetKey)
      : null;

  const [metal, setMetal] = useState<string>(() => {
    const m = searchParams.get("metal");
    return METALS.some((x) => x.tab === m) ? m! : "Diamond";
  });
  const [report, setReport] = useState<1 | 2>(() =>
    Number(searchParams.get("report")) === 2 ? 2 : 1,
  );
  const [branchId, setBranchId] = useState<string>(
    () => lockedBranchId ?? (searchParams.get("branch_id") === "all" ? "" : searchParams.get("branch_id") ?? ""),
  );
  const [fromDate, setFromDate] = useState(initialFrom);
  const [toDate, setToDate] = useState(initialTo < initialFrom ? initialFrom : initialTo);
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(initialPreset);

  useLockedBranchSelection(setBranchId);

  // Persist shared filters in the URL so metal / report tab switches keep the range.
  useEffect(() => {
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("from_date", fromDate);
    qs.set("to_date", toDate);
    if (datePreset) qs.set("preset", datePreset);
    else qs.delete("preset");
    qs.set("branch_id", branchId || "all");
    qs.set("metal", metal);
    qs.set("report", String(report));
    const next = qs.toString();
    if (next !== searchParams.toString()) {
      router.replace(`${pathname}?${next}`, { scroll: false });
    }
  }, [branchId, datePreset, fromDate, toDate, metal, report, pathname, router, searchParams]);

  const applyPreset = (key: ReportDatePresetKey) => {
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

  const metalKey = METALS.find((m) => m.tab === metal)?.key ?? "diamond";

  const { data: branches } = useFaSrBranches();
  const perf = useFaSrSalesPerformance(metalKey, report, {
    branchId: branchId || "all",
    fromDate,
    toDate,
  });
  const { exportFile, busy: exportBusy } = useFaSrExport();

  const scopedBranchRows = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? [])
          .filter((b) => (b.status ?? "active") !== "inactive")
          .filter((b) => branchLabel(b).toLowerCase() !== "distribution" && b.name.trim().toLowerCase() !== "distribution")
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
  const reportFilters = {
    branchId,
    fromDate,
    toDate,
    datePreset,
    branchOptions,
    isBranchLocked,
    filtersActive,
    onBranchChange: setBranchId,
    onFromChange,
    onToChange,
    onPreset: applyPreset,
    onReset: resetFilters,
  };

  const payload = perf.data ?? null;
  const meta = payload?.meta;
  const exportRangeSlug = fromDate === toDate ? toDate : `${fromDate}_to_${toDate}`;

  const onExport = () => {
    void exportFile(
      `/fa-sr/sales-performance/${metalKey}/${report}/export`,
      `${metal}_Sales-Performance_${exportRangeSlug}`,
      {
        branch_id: branchId || "all",
        from_date: fromDate,
        to_date: toDate,
      },
    );
  };

  const onPrint = () => {
    if (payload) printSalesPerformanceReport(payload);
  };

  return (
    <div className="space-y-4 p-6">
      <PillTabs
        tabs={METALS.map((m) => ({ key: m.tab, label: m.tab }))}
        active={metal}
        onChange={setMetal}
      />

      <PillTabs
        tabs={REPORT_TABS.map((t) => ({ key: t.no as 1 | 2, label: t.label }))}
        active={report}
        onChange={setReport}
      />

      <PageHeader
        eyebrow="Sales Performance"
        title={meta ? `${meta.company} ၊ ${meta.branch_label}` : "29 စိန်ရွှေ ရတနာဆိုင်"}
        subtitle={
          meta ? (
            <span className="flex flex-col">
              <span>{meta.report_title}</span>
              <span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                {meta.date_label}
              </span>
            </span>
          ) : undefined
        }
      />

      <ReportFilterBar {...reportFilters} />

      {perf.loading ? (
        <div className="flex h-40 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : !payload ? null : (
        <div>
          <ReportSectionBar
            title={meta?.report_title ?? ""}
            onExport={onExport}
            onPrint={onPrint}
            exportBusy={exportBusy}
            disabled={perf.loading || !payload}
          />
          <SalesPerformanceTable payload={payload} />
          <SignatureFooter labels={SIGS} />
        </div>
      )}
    </div>
  );
}
