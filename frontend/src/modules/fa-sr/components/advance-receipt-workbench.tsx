"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrAdvancePaymentMutations,
  useFaSrAdvanceReceiptVouchers,
  useFaSrBranches,
  useFaSrExport,
  type AdvanceReceiptFilters,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrAdvanceReceiptRow,
  FaSrBranch,
} from "@/modules/fa-sr/types";
import {
  AdvanceReceiptDrawer,
  type AdvanceReceiptDrawerRequest,
} from "@/modules/fa-sr/components/advance-receipt-drawer";
import { AdvanceReceiptViewDrawer } from "@/modules/fa-sr/components/advance-receipt-view-drawer";
import { printAdvanceReceiptVoucher } from "@/modules/fa-sr/components/advance-payment-print";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TruncatedText } from "@/components/ui/truncated-text";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Download,
  Eye,
  Loader2,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useLockedBranchFilters,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { DatePresetChips } from "@/modules/fa-sr/components/date-preset-chips";
import {
  rangeForPreset,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

function Th({
  label,
  right,
  center,
  sticky,
  className,
}: {
  label: string;
  right?: boolean;
  center?: boolean;
  sticky?: boolean;
  className?: string;
}) {
  return (
    <TableHead
      className={cn(
        "whitespace-nowrap text-xs font-medium uppercase tracking-wide",
        right && "text-right",
        center && "text-center",
        sticky && "sticky right-0 bg-background",
        className,
      )}
    >
      {label}
    </TableHead>
  );
}

/** Advance Receipt — the standalone "Advance Receipt Vr" sheet listing
 *  every settlement/return voucher recorded against Advance Payments. */
export function AdvanceReceiptWorkbench() {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [filters, setFilters] = useState<AdvanceReceiptFilters>({});
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  const [searchText, setSearchText] = useState("");

  useLockedBranchFilters(setFilters);
  const [settleReq, setSettleReq] = useState<AdvanceReceiptDrawerRequest | null>(null);
  const [receiptView, setReceiptView] = useState<FaSrAdvanceReceiptRow | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrAdvanceReceiptVouchers(filters);
  const { data: branches } = useFaSrBranches();
  const { deleteReceiptVoucher } = useFaSrAdvancePaymentMutations();
  const { exportFile, busy: exportBusy } = useFaSrExport();

  const onExport = () =>
    void exportFile(
      "/fa-sr/advance-payments/receipt-vouchers/export",
      `Advance_Receipt_${new Date().toISOString().slice(0, 10)}`,
      {
        search: filters.search,
        book_target: filters.bookTarget && filters.bookTarget !== "all" ? filters.bookTarget : undefined,
        branch_id: filters.branchId,
        paid_type: filters.paidType && filters.paidType !== "all" ? filters.paidType : undefined,
        date_from: filters.dateFrom,
        date_to: filters.dateTo,
      },
    );

  const branchOptions = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? []).map((b) => ({
          value: b.id,
          label: branchLabel(b),
          searchKeywords: `${b.name} ${b.code ?? ""}`,
        })),
      [branches],
    ),
  );

  const rows = data ?? [];

  const hasFilters = !!(
    searchText ||
    filters.branchId ||
    filters.bookTarget ||
    filters.paidType ||
    filters.dateFrom ||
    filters.dateTo
  );

  const onDelete = async (r: FaSrAdvanceReceiptRow) => {
    if (!(await confirm({
      title: `Delete ${r.receipt_vr ?? ""}?`,
      description: "Its Cash Book / Director Office Book entry will be removed and the Advance Payment balance recalculated.",
      confirmText: "Delete",
      cancelText: "Cancel",
      variant: "destructive",
    }))) return;
    const res = await deleteReceiptVoucher(r.advance_payment_id, r.id);
    if (res !== null) {
      refetch();
    }
  };

  const COLS = 10; // 9 sheet columns + Actions

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Advance Receipt"
        subtitle="Settlement and return vouchers recorded against Advance Payments"
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={exportBusy}
              onClick={onExport}
            >
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Excel
            </Button>
            <Button
              size="sm"
              onClick={() => setSettleReq({ advance: null })}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              New Advance Receipt
            </Button>
          </div>
        }
      />

      <FilterBar>
        <FilterField label="Search" className="lg:col-span-3">
          <Input
            className={inputCls}
            placeholder="ပြေစာအမှတ် / Reference / ငွေသွင်းသူအမည် / Descriptions"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </FilterField>
        <FilterField label="ဆိုင်အမှတ်" className="lg:col-span-2">
          <SearchableSelect
            value={filters.branchId ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, branchId: v || undefined }))}
            options={branchOptions}
            placeholder="All"
            searchThreshold={6}
            disabled={isBranchLocked}
          />
        </FilterField>
        <FilterField label="Book Type" className="lg:col-span-2">
          <SearchableSelect
            value={filters.bookTarget ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, bookTarget: v || undefined }))}
            options={[
              { value: "cash_book", label: "Cash Book" },
              { value: "director_office_book", label: "Director Office Book" },
            ]}
            placeholder="All"
            searchThreshold={99}
          />
        </FilterField>
        <FilterField label="Paid Type" className="lg:col-span-1">
          <SearchableSelect
            value={filters.paidType ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, paidType: v || undefined }))}
            options={[
              { value: "Cash", label: "Cash" },
              { value: "Bank", label: "Bank" },
            ]}
            placeholder="All"
            searchThreshold={99}
          />
        </FilterField>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4 lg:col-span-4">
          <FilterField label="From" className="sm:col-span-2">
            <Input
              type="date"
              className={cn(inputCls, "min-w-[130px]")}
              value={filters.dateFrom ?? ""}
              onChange={(e) => {
                setDatePreset(null);
                setFilters((d) => ({ ...d, dateFrom: e.target.value }));
              }}
            />
          </FilterField>
          <div className="flex items-end gap-2 sm:col-span-2">
            <FilterField label="To" className="flex-1">
              <Input
                type="date"
                className={cn(inputCls, "min-w-[130px]")}
                value={filters.dateTo ?? ""}
                onChange={(e) => {
                  setDatePreset(null);
                  setFilters((d) => ({ ...d, dateTo: e.target.value }));
                }}
              />
            </FilterField>
          </div>
        </div>
        <div className="lg:col-span-12">
          <DatePresetChips
            datePreset={datePreset}
            onPreset={(key) => {
              const range = rangeForPreset(key);
              setDatePreset(key);
              setFilters((d) => ({ ...d, dateFrom: range.from, dateTo: range.to }));
            }}
          />
        </div>
        {hasFilters ? (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="outline"
              className="h-9 shrink-0"
              onClick={() => {
                setSearchText("");
                setDatePreset(null);
                setFilters(lockedBranchId ? { branchId: lockedBranchId } : {});
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset
            </Button>
          </div>
        ) : null}
      </FilterBar>

      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <Th label="ပြေစာအမှတ်" />
              <Th label="ရက်စွဲ" />
              <Th label="ဆိုင်အမှတ်" />
              <Th label="Book Type" />
              <Th label="ငွေသွင်းသူအမည်" />
              <Th label="Reference" />
              <Th label="Descriptions" />
              <Th label="Paid Type" />
              <Th label="Advance Receipt Amount" right />
              <Th label="Actions" center sticky />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={COLS} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : !rows.length ? (
              <TableRow>
                <TableCell colSpan={COLS} className="py-10 text-center text-muted-foreground">
                  No advance receipts found
                </TableCell>
              </TableRow>
            ) : (
              rows.map((v) => (
                <TableRow key={v.id} className="group">
                  <TableCell className="whitespace-nowrap text-sm">
                    <button
                      type="button"
                      className="rounded-full bg-primary/10 px-2.5 py-0.5 font-mono text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                      onClick={() => setReceiptView(v)}
                    >
                      {v.receipt_vr ?? "—"}
                    </button>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{v.receipt_date ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{v.branch_name ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{v.book_type ?? "—"}</TableCell>
                  <TableCell className="max-w-[160px]">
                    <TruncatedText className="text-sm">{v.name ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    <span className="rounded bg-slate-500/10 px-1.5 py-px font-mono text-xs text-slate-700 dark:text-slate-300">
                      {v.reference ?? "—"}
                    </span>
                  </TableCell>
                  <TableCell className="max-w-[200px]">
                    <TruncatedText className="text-sm">{v.descriptions ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{v.paid_type ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium text-emerald-600 dark:text-emerald-400">
                    {formatMoney(v.amount)}
                  </TableCell>
                  <TableCell className="sticky right-0 bg-background">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="View"
                        onClick={() => setReceiptView(v)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="Print Voucher"
                        onClick={() => v.advance && printAdvanceReceiptVoucher(v.advance, v)}
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                        title="Delete"
                        onClick={() => onDelete(v)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <AdvanceReceiptDrawer
        request={settleReq}
        onClose={() => setSettleReq(null)}
        onSaved={refetch}
      />
      <AdvanceReceiptViewDrawer
        receipt={receiptView}
        onClose={() => setReceiptView(null)}
      />
      {confirmDialog}
    </div>
  );
}
