"use client";

import { Download, Loader2, Printer } from "lucide-react";
import { useFaSrExport, useFaSrGoldNkRangeReport, useFaSrGoldNkReport } from "@/modules/fa-sr/hooks";
import { printGoldNkRangeReport, printGoldNkReport } from "@/modules/fa-sr/components/reports-print";
import type { FaSrGoldAcReportKpis, FaSrGoldNkMeasure, FaSrGoldNkReportRow } from "@/modules/fa-sr/types";
import { KpiCard, KpiGrid } from "@/components/layout/kpi-grid";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/components/ui/table";
import { visibleQtyTierIndexes } from "@/modules/fa-sr/components/reports-filters";
import { ReportFilterBar, type ReportFilterBarProps } from "@/modules/fa-sr/components/report-filter-bar";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import { cn } from "@/lib/utils";

/* Shared TableHeader pins every th to top-0, which stacks the two header rows.
   Row 1 stays at the top; row 2 sticks just below it. Branch stays pinned on the left. */
const THEAD = "[&_tr]:border-b [&_tr]:hover:bg-transparent";
const TH_BASE = "sticky z-20 border-b border-slate-200 bg-muted dark:border-slate-700";
const TH_MAIN = `${TH_BASE} border-r`;
const TH1 = `${TH_MAIN} top-0 h-9`;
const TH2 = `${TH_BASE} top-9 h-9`;
const TH2_MAIN = `${TH2} border-r border-slate-200 dark:border-slate-700`;
const TH_CORNER = `${TH_MAIN} left-0 top-0 z-30 h-[4.5rem] align-middle`;
const TD_LINE = "border-b border-slate-200/80 dark:border-slate-700/80";
const TD_BRANCH = `sticky left-0 z-10 border-r border-slate-200 bg-card dark:border-slate-700 ${TD_LINE}`;
const TD_BRANCH_GT = `sticky left-0 z-10 border-r border-slate-200 bg-muted dark:border-slate-700 ${TD_LINE}`;
const TD_MEASURE = `${TD_LINE} text-right tabular-nums`;
const TD_GROUP = `${TD_MEASURE} border-r border-slate-200/80 dark:border-slate-700/80`;
const TH_RANGE = "border-r border-slate-200 bg-muted dark:border-slate-700";
const TH_RANGE_FIRST = `sticky left-0 z-20 min-w-[9rem] ${TH_RANGE}`;
const TD_RANGE = "border-r border-slate-200/80 dark:border-slate-700/80";
const TD_RANGE_FIRST = `sticky left-0 z-10 min-w-[9rem] bg-card group-hover:bg-muted/60 ${TD_RANGE}`;
const TD_RANGE_FIRST_GT = `sticky left-0 z-10 min-w-[9rem] bg-muted ${TD_RANGE}`;

function fmt(n: number | null | undefined, digits = 2): string {
  if (n == null || Number.isNaN(n) || Number(n) === 0) return "";
  return Number(n).toLocaleString("en-US", { maximumFractionDigits: digits });
}

function fmtKpiQty(n: number | null | undefined): string {
  return Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function GoldNkKpiCards({ kpis }: { kpis?: FaSrGoldAcReportKpis | null }) {
  return (
    <KpiGrid columns={4}>
      <KpiCard label="TOTAL CLOSING QTY" value={fmtKpiQty(kpis?.closing_qty)} />
      <KpiCard
        label="TOTAL CLOSING GRAM"
        value={formatMoney(Number(kpis?.closing_gram || 0))}
        tone="emerald"
      />
      <KpiCard label="SOLD QTY" value={fmtKpiQty(kpis?.sold_qty)} tone="amber" />
      <KpiCard
        label="SOLD GRAM"
        value={formatMoney(Number(kpis?.sold_gram || 0))}
        tone="blue"
      />
    </KpiGrid>
  );
}

function MeasureCells({ m }: { m: FaSrGoldNkMeasure }) {
  return (
    <>
      <TableCell className={TD_MEASURE}>{fmt(m.qty, 2)}</TableCell>
      <TableCell className={TD_MEASURE}>{fmt(m.k, 2)}</TableCell>
      <TableCell className={TD_MEASURE}>{fmt(m.p, 2)}</TableCell>
      <TableCell className={TD_MEASURE}>{fmt(m.y, 2)}</TableCell>
      <TableCell className={TD_GROUP}>{fmt(m.gram, 2)}</TableCell>
    </>
  );
}

export function GoldNkReportWorkbench({
  report = 1,
  filters,
}: {
  report?: 1 | 2;
  filters: ReportFilterBarProps;
}) {
  if (report === 2) return <GoldNkRangeReport filters={filters} />;
  return <GoldNkMovementReport filters={filters} />;
}

function GoldNkMovementReport({ filters }: { filters: ReportFilterBarProps }) {
  const { branchId, fromDate, toDate } = filters;
  const report = useFaSrGoldNkReport({
    branchId: branchId || "all",
    fromDate,
    toDate,
  });
  const { exportFile, busy } = useFaSrExport();

  const payload = report.data;
  const rows = payload?.data.rows ?? [];
  const grand = payload?.data.grand_total;

  const onPrint = () => {
    if (!payload) return;
    printGoldNkReport(payload);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Reports"
        title={
          payload
            ? `${payload.meta.company} ၊ ${payload.meta.branch_label}`
            : "29 စိန်ရွှေ ရတနာဆိုင်"
        }
        subtitle={
          <span className="flex flex-col">
            <span>Daily Shan Shan NK Stock Quantity Movement & Balance Report</span>
            {payload?.meta.date_label ? (
              <span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                {payload.meta.date_label}
              </span>
            ) : null}
          </span>
        }
      />

      <ReportFilterBar {...filters} />

      <GoldNkKpiCards kpis={payload?.kpis} />

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <h3 className="min-w-0 text-sm font-semibold leading-snug">
          {payload?.data.title ?? "Daily Shan Shan NK Stock Quantity Movement & Balance Report"}
        </h3>
        <div className="flex shrink-0 items-center gap-2 self-end lg:self-auto">
          <Button
            type="button"
            size="sm"
            className="h-9 bg-teal-600 text-white hover:bg-teal-700"
            disabled={busy}
            onClick={() =>
              void exportFile("/fa-sr/reports/gold-nk/export", `Shan_Shan_NK_Movement_${fromDate}_${toDate}`, {
                branch_id: branchId || "all",
                from_date: fromDate,
                to_date: toDate,
              })
            }
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Excel Export
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9"
            disabled={report.initialLoading || !payload}
            onClick={onPrint}
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border/80 print:border-0">
        <Table
          containerClassName="max-h-[calc(100vh-22rem)] rounded-xl border-0 print:max-h-none"
        >
          <thead className={THEAD}>
            <TableRow className="hover:bg-transparent">
              <TableHead rowSpan={2} className={TH_CORNER}>Item Category</TableHead>
              {["Opening", "Internal Purchase", "Internal Sale", "Sale", "Closing"].map((g) => (
                <TableHead key={g} colSpan={5} className={cn(TH1, "text-center")}>
                  {g}
                </TableHead>
              ))}
            </TableRow>
            <TableRow className="hover:bg-transparent">
              {Array.from({ length: 5 }).flatMap((_, i) =>
                ["Qty", "K", "P", "Y", "Gram"].map((h) => (
                  <TableHead key={`${i}-${h}`} className={cn(h === "Gram" ? TH2_MAIN : TH2, "text-right text-xs")}>
                    {h}
                  </TableHead>
                )),
              )}
            </TableRow>
          </thead>
          <TableBody>
            {report.initialLoading ? (
              <TableRow>
                <TableCell colSpan={26} className="py-16 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  Loading...
                </TableCell>
              </TableRow>
            ) : (
              <>
                {rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={26} className="py-6 text-center text-sm text-muted-foreground">
                      No data found for the selected branch and date range.
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row: FaSrGoldNkReportRow) => (
                    <TableRow key={row.branch_id ?? row.branch}>
                      <TableCell className={cn(TD_BRANCH, "whitespace-nowrap font-medium")}>{row.branch}</TableCell>
                      <MeasureCells m={row.opening} />
                      <MeasureCells m={row.internal_purchase} />
                      <MeasureCells m={row.internal_sale} />
                      <MeasureCells m={row.sale} />
                      <MeasureCells m={row.closing} />
                    </TableRow>
                  ))
                )}
                {grand ? (
                  <TableRow className="font-semibold">
                    <TableCell className={TD_BRANCH_GT}>Grand Total</TableCell>
                    <MeasureCells m={grand.opening} />
                    <MeasureCells m={grand.internal_purchase} />
                    <MeasureCells m={grand.internal_sale} />
                    <MeasureCells m={grand.sale} />
                    <MeasureCells m={grand.closing} />
                  </TableRow>
                ) : null}
              </>
            )}
          </TableBody>
        </Table>
      </div>

      <div className="mt-14 flex items-end justify-between px-6 pb-4">
        {["Prepared By", "Checked By", "Reviewed By"].map((label) => (
          <div key={label} className="w-40 border-t border-dashed border-border pt-2 text-center text-xs text-muted-foreground">
            {label}
          </div>
        ))}
      </div>
    </div>
  );
}

function GoldNkRangeReport({ filters }: { filters: ReportFilterBarProps }) {
  const { branchId, fromDate, toDate } = filters;
  const report = useFaSrGoldNkRangeReport({
    branchId: branchId || "all",
    fromDate,
    toDate,
  });
  const { exportFile, busy } = useFaSrExport();
  const payload = report.data;
  const tiers = payload?.data.tiers ?? [];
  const rows = payload?.data.rows ?? [];
  const grand = payload?.data.grand_total;
  const tierIndexes = grand ? visibleQtyTierIndexes(grand.buckets) : tiers.map((_, index) => index);

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Reports"
        title={
          payload
            ? `${payload.meta.company} ၊ ${payload.meta.branch_label}`
            : "29 စိန်ရွှေ ရတနာဆိုင်"
        }
        subtitle={
          <span className="flex flex-col">
            <span>Gold Stock Quantity Range Analysis Report</span>
            {payload?.meta.date_label ? (
              <span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                {payload.meta.date_label}
              </span>
            ) : null}
          </span>
        }
      />
      <ReportFilterBar {...filters} />
      <GoldNkKpiCards kpis={payload?.kpis} />
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <h3 className="min-w-0 text-sm font-semibold leading-snug">
          {payload?.data.title ?? "Gold Stock Quantity Range Analysis Report"}
        </h3>
        <div className="flex shrink-0 items-center gap-2 self-end lg:self-auto">
          <Button
            type="button"
            size="sm"
            className="h-9 bg-teal-600 text-white hover:bg-teal-700"
            disabled={busy}
            onClick={() =>
              void exportFile("/fa-sr/reports/gold-nk/1/export", `Shan_Shan_NK_Report-1_${fromDate}_${toDate}`, {
                branch_id: branchId || "all",
                from_date: fromDate,
                to_date: toDate,
              })
            }
          >
            <Download className="mr-1.5 h-3.5 w-3.5" />
            Excel Export
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9"
            disabled={report.initialLoading || !payload}
            onClick={() => {
              if (!payload) return;
              printGoldNkRangeReport(payload);
            }}
          >
            <Printer className="mr-1.5 h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border/80">
        <Table>
          <thead>
            <TableRow>
              <TableHead className={TH_RANGE_FIRST}>Item Category</TableHead>
              {tierIndexes.map((index) => (
                <TableHead key={tiers[index]} className={cn(TH_RANGE, "text-right text-xs")}>{tiers[index]}</TableHead>
              ))}
              <TableHead className={cn(TH_RANGE, "text-right")}>Total</TableHead>
            </TableRow>
          </thead>
          <TableBody>
            {report.initialLoading ? (
              <TableRow>
                <TableCell colSpan={tierIndexes.length + 2} className="py-10 text-center text-muted-foreground">Loading...</TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={Math.max(tierIndexes.length + 2, 2)} className="py-6 text-center text-sm text-muted-foreground">
                  No data found for the selected branch and date range.
                </TableCell>
              </TableRow>
            ) : (
              <>
                {rows.map((row) => (
                  <TableRow key={row.category} className="group">
                    <TableCell className={cn(TD_RANGE_FIRST, "font-medium")}>{row.category}</TableCell>
                    {tierIndexes.map((index) => (
                      <TableCell key={index} className={cn(TD_RANGE, "text-right tabular-nums")}>{fmt(row.buckets[index], 2)}</TableCell>
                    ))}
                    <TableCell className={cn(TD_RANGE, "text-right tabular-nums font-medium")}>{fmt(row.total_qty, 2)}</TableCell>
                  </TableRow>
                ))}
                {grand ? (
                  <TableRow className="font-semibold">
                    <TableCell className={TD_RANGE_FIRST_GT}>Grand Total</TableCell>
                    {tierIndexes.map((index) => (
                      <TableCell key={index} className={cn(TD_RANGE, "text-right tabular-nums")}>{fmt(grand.buckets[index], 2)}</TableCell>
                    ))}
                    <TableCell className={cn(TD_RANGE, "text-right tabular-nums")}>{fmt(grand.total_qty, 2)}</TableCell>
                  </TableRow>
                ) : null}
              </>
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
