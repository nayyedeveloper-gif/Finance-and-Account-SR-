"use client";

import { useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import { useFaSrBranches, useFaSrExport, useFaSrGoldAcReport } from "@/modules/fa-sr/hooks";
import { printGoldAcReport } from "@/modules/fa-sr/components/reports-print";
import type { FaSrGoldAcMeasure, FaSrGoldAcReportRow } from "@/modules/fa-sr/types";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/components/ui/table";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { cn } from "@/lib/utils";

const ALL = "all";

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

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmt(n: number | null | undefined, digits = 2): string {
  if (n == null || Number.isNaN(n) || Number(n) === 0) return "";
  return Number(n).toLocaleString("en-US", { maximumFractionDigits: digits });
}

function MeasureCells({ m }: { m: FaSrGoldAcMeasure }) {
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

export function GoldAcReportWorkbench() {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [branchId, setBranchId] = useState(lockedBranchId ?? ALL);
  const [fromDate, setFromDate] = useState(todayIso());
  const [toDate, setToDate] = useState(todayIso());
  const { data: branches } = useFaSrBranches();
  const report = useFaSrGoldAcReport({
    branchId: isBranchLocked ? lockedBranchId ?? undefined : branchId,
    fromDate,
    toDate,
  });
  const { exportFile, busy } = useFaSrExport();

  const payload = report.data;
  const rows = payload?.data.rows ?? [];
  const grand = payload?.data.grand_total;

  const onPrint = () => {
    if (!payload) return;
    printGoldAcReport(payload);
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
            <span>Daily Gold AC Stock Quantity Movement & Balance Report</span>
            {payload?.meta.date_label ? (
              <span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                {payload.meta.date_label}
              </span>
            ) : null}
          </span>
        }
      />

      <FilterBar>
        {!isBranchLocked ? (
          <FilterField label="Branch">
            <Select value={branchId || ALL} onValueChange={setBranchId}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All Branches</SelectItem>
                {(branches ?? []).map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.mtl_shop_no?.trim() || b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        ) : null}
        <FilterField label="From">
          <Input type="date" value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
        </FilterField>
        <FilterField label="To">
          <Input type="date" value={toDate} onChange={(e) => setToDate(e.target.value)} />
        </FilterField>
      </FilterBar>

      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <h3 className="min-w-0 text-sm font-semibold leading-snug">
          {payload?.data.title ?? "Daily Gold AC Stock Quantity Movement & Balance Report"}
        </h3>
        <div className="flex shrink-0 items-center gap-2 self-end lg:self-auto">
          <Button
            type="button"
            size="sm"
            className="h-9 bg-teal-600 text-white hover:bg-teal-700"
            disabled={busy}
            onClick={() =>
              void exportFile("/fa-sr/reports/gold-ac/export", `Gold_AC_Movement_${fromDate}_${toDate}`, {
                branch_id: branchId,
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
              <TableHead rowSpan={2} className={TH_CORNER}>Branch</TableHead>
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
                  rows.map((row: FaSrGoldAcReportRow) => (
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
