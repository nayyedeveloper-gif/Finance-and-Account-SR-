"use client";

import { useState } from "react";
import { Download, Loader2, Printer } from "lucide-react";
import { useFaSrBranches, useFaSrExport, useFaSrGoldAcReport } from "@/modules/fa-sr/hooks";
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
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";

const ALL = "all";

function todayIso(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function fmt(n: number | null | undefined, digits = 2): string {
  if (n == null || Number.isNaN(n)) return "—";
  return Number(n).toLocaleString(undefined, { maximumFractionDigits: digits });
}

function MeasureCells({ m }: { m: FaSrGoldAcMeasure }) {
  return (
    <>
      <TableCell className="text-right tabular-nums">{fmt(m.qty, 2)}</TableCell>
      <TableCell className="text-right tabular-nums">{fmt(m.k, 2)}</TableCell>
      <TableCell className="text-right tabular-nums">{fmt(m.p, 2)}</TableCell>
      <TableCell className="text-right tabular-nums">{fmt(m.y, 2)}</TableCell>
      <TableCell className="text-right tabular-nums">{fmt(m.gram, 2)}</TableCell>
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
    window.print();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow="Reports"
        title="Daily Gold AC Stock Quantity Movement & Balance Report"
        subtitle={payload?.meta.company ?? "29 စိန်ရွှေ ရတနာဆိုင်"}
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
          <Button type="button" size="sm" variant="outline" className="h-9" onClick={onPrint}>
            <Printer className="mr-1.5 h-3.5 w-3.5" />
            Print
          </Button>
        </div>
      </div>

      <div className="overflow-x-auto rounded-xl border border-border/80 print:border-0">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead rowSpan={2} className="align-bottom">Branch</TableHead>
              {["Opening", "Internal Purchase", "Internal Sale", "Sale", "Closing"].map((g) => (
                <TableHead key={g} colSpan={5} className="text-center">
                  {g}
                </TableHead>
              ))}
            </TableRow>
            <TableRow>
              {Array.from({ length: 5 }).flatMap((_, i) =>
                ["Qty", "K", "P", "Y", "Gram"].map((h) => (
                  <TableHead key={`${i}-${h}`} className="text-right text-xs">
                    {h}
                  </TableHead>
                )),
              )}
            </TableRow>
          </TableHeader>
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
                {rows.map((row: FaSrGoldAcReportRow) => (
                  <TableRow key={row.branch_id ?? row.branch}>
                    <TableCell className="whitespace-nowrap font-medium">{row.branch}</TableCell>
                    <MeasureCells m={row.opening} />
                    <MeasureCells m={row.internal_purchase} />
                    <MeasureCells m={row.internal_sale} />
                    <MeasureCells m={row.sale} />
                    <MeasureCells m={row.closing} />
                  </TableRow>
                ))}
                {grand ? (
                  <TableRow className="font-semibold">
                    <TableCell>Grand Total</TableCell>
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
    </div>
  );
}
