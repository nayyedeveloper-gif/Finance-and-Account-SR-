"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrAdvancePaymentFileIo,
  useFaSrAdvancePaymentMutations,
  useFaSrAdvancePayments,
  useFaSrBranches,
  useFaSrExport,
  type AdvancePaymentFilters,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrAdvancePayment,
  FaSrBranch,
} from "@/modules/fa-sr/types";
import {
  AdvancePaymentDrawer,
  type AdvancePaymentDrawerRequest,
} from "@/modules/fa-sr/components/advance-payment-drawer";
import {
  AdvanceReceiptDrawer,
  type AdvanceReceiptDrawerRequest,
} from "@/modules/fa-sr/components/advance-receipt-drawer";
import { printAdvancePaymentVoucher } from "@/modules/fa-sr/components/advance-payment-print";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { KpiCard, KpiGrid } from "@/components/layout/kpi-grid";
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
  Banknote,
  Eye,
  Loader2,
  Pencil,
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

const STATUS_BADGE: Record<string, string> = {
  open: "bg-slate-500/15 text-slate-600 dark:text-slate-400",
  partial: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  settled: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  overdue: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
};

const STATUS_LABEL: Record<string, string> = {
  open: "Open",
  partial: "Partial",
  settled: "Settled",
  overdue: "Overdue",
};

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

export function AdvancePaymentWorkbench() {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [filters, setFilters] = useState<AdvancePaymentFilters>({});
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  const [searchText, setSearchText] = useState("");

  useLockedBranchFilters(setFilters);
  const [drawerReq, setDrawerReq] = useState<AdvancePaymentDrawerRequest | null>(null);
  const [settleReq, setSettleReq] = useState<AdvanceReceiptDrawerRequest | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrAdvancePayments(filters);
  const { data: branches } = useFaSrBranches();
  const { deleteAdvance } = useFaSrAdvancePaymentMutations();
  const { exportFile, busy: exportBusy } = useFaSrExport();
  const { downloadTemplate, importFile, busy: ioBusy } = useFaSrAdvancePaymentFileIo();

  const onExport = () =>
    void exportFile(
      "/fa-sr/advance-payments/export",
      `Advance_Payment_${new Date().toISOString().slice(0, 10)}`,
      {
        search: filters.search,
        book_target: filters.bookTarget && filters.bookTarget !== "all" ? filters.bookTarget : undefined,
        branch_id: filters.branchId,
        status: filters.status && filters.status !== "all" ? filters.status : undefined,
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
    filters.status ||
    filters.dateFrom ||
    filters.dateTo
  );
  const summary = useMemo(
    () => ({
      total: rows.length,
      advance: rows.reduce((s, r) => s + (r.advance_amount ?? 0), 0),
      receipt: rows.reduce((s, r) => s + (r.receipt_amount ?? 0), 0),
      balance: rows.reduce((s, r) => s + (r.balance ?? 0), 0),
      // Only applied fines (overdue or manual override) — never muted previews.
      fine: rows.reduce((s, r) => {
        const applied =
          r.fine_override != null || (r.overdue_days ?? 0) > 0;
        return applied ? s + (r.fine_amount ?? 0) : s;
      }, 0),
    }),
    [rows],
  );

  const dueLabel = (r: FaSrAdvancePayment) => {
    if (!r.due_date) return "—";
    if (r.overdue_days > 0) return `${r.due_date} (+${r.overdue_days}d)`;
    return r.due_date;
  };

  const onDelete = async (r: FaSrAdvancePayment) => {
    if (!(await confirm({
      title: `Delete ${r.advance_vr}?`,
      description: "Its Advance Receipt Vouchers and Cash Book / Director Office Book entries will also be removed.",
      confirmText: "Delete",
      cancelText: "Cancel",
      variant: "destructive",
    }))) return;
    const res = await deleteAdvance(r.id);
    if (res !== null) {
      refetch();
    }
  };

  const COLS = 15; // 13 Excel columns + Status + Actions

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Advance Payment"
        subtitle="Staff advances — claimed or returned through Advance Receipt Vouchers"
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ImportExportButtons
              busy={exportBusy || ioBusy}
              onDownloadTemplate={() => downloadTemplate()}
              onImportFile={async (file) => { if (await importFile(file)) await refetch(); }}
              onExport={onExport}
            />
            <Button
              size="sm"
              onClick={() => setDrawerReq({ id: null, mode: "edit" })}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              New Advance Payment
            </Button>
          </div>
        }
      />

      <FilterBar>
        <FilterField label="Search" className="lg:col-span-3">
          <Input
            className={inputCls}
            placeholder="Advance Payment Vr / Name / Descriptions / Receipt Vr"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </FilterField>
        <FilterField label="Branch" className="lg:col-span-2">
          <SearchableSelect
            value={filters.branchId ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, branchId: v || undefined }))}
            options={branchOptions}
            placeholder="All"
            searchThreshold={6}
            disabled={isBranchLocked}
          />
        </FilterField>
        <FilterField label="Status" className="lg:col-span-2">
          <SearchableSelect
            value={filters.status ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, status: v || undefined }))}
            options={[
              { value: "open", label: "Open" },
              { value: "partial", label: "Partial" },
              { value: "settled", label: "Settled" },
              { value: "overdue", label: "Overdue" },
            ]}
            placeholder="All"
            searchThreshold={99}
          />
        </FilterField>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4 lg:col-span-5">
          <FilterField label="From" className="sm:col-span-2">
            <Input
              type="date"
              className={cn(inputCls, "min-w-[140px]")}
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
                className={cn(inputCls, "min-w-[140px]")}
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

      <KpiGrid columns={5}>
        <KpiCard label="TOTAL ADVANCE VR" value={String(summary.total)} />
        <KpiCard label="ADVANCE PAYMENT AMOUNT" value={formatMoney(summary.advance)} unit="Ks" />
        <KpiCard label="ADVANCE RECEIPT AMOUNT" value={formatMoney(summary.receipt)} unit="Ks" tone="emerald" />
        <KpiCard label="ADVANCE PAYMENT BALANCE" value={formatMoney(summary.balance)} unit="Ks" tone="rose" />
        <KpiCard label="2% FINE" value={formatMoney(summary.fine)} unit="Ks" tone="blue" />
      </KpiGrid>

      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <Th label="Branch" />
              <Th label="Date" />
              <Th label="Advance Payment Vr" />
              <Th label="Name" />
              <Th label="Descriptions" />
              <Th label="Advance Payment Amount" right />
              <Th label="Claim Date" />
              <Th label="Advance Receipt Voucher" />
              <Th label="Advance Receipt Amount" right />
              <Th label="Advance Payment Balance" right />
              <Th label="Remark" />
              <Th label="Due Information" />
              <Th label="2% Fine" right />
              <Th label="Status" className="min-w-[100px]" />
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
                  No advances found
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.id} className="group">
                  <TableCell className="whitespace-nowrap text-sm">{r.branch_name ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{r.advance_date ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    <button
                      type="button"
                      className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                      onClick={() => setDrawerReq({ id: r.id, mode: "view", onSettle: (a) => { setDrawerReq(null); setSettleReq({ advance: a }); } })}
                    >
                      {r.advance_vr}
                    </button>
                    {r.is_opening ? (
                      <span className="ml-1.5 rounded-full bg-amber-500/10 px-1.5 py-px text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                        Opening
                      </span>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-[160px]">
                    <TruncatedText className="text-sm">{r.name ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="max-w-[180px]">
                    <TruncatedText className="text-sm">{r.descriptions ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm">
                    {formatMoney(r.advance_amount)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{r.claim_date ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    <span className="inline-flex items-center gap-1.5">
                      {r.receipt_vr ?? "—"}
                      {(r.settlement_vouchers?.length ?? 0) > 1 ? (
                        <span
                          className="rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary"
                          title={`${r.settlement_vouchers!.length} settlements received`}
                        >
                          +{r.settlement_vouchers!.length - 1}
                        </span>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm text-emerald-600 dark:text-emerald-400">
                    {formatMoney(r.receipt_amount)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-semibold text-rose-600 dark:text-rose-400">
                    {formatMoney(r.balance)}
                  </TableCell>
                  <TableCell className="max-w-[140px]">
                    <TruncatedText className="text-sm">{r.remark ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell
                    className={cn(
                      "whitespace-nowrap text-sm",
                      r.overdue_days > 0 && r.balance > 0.005
                        ? "font-medium text-rose-600 dark:text-rose-400"
                        : "",
                    )}
                  >
                    {dueLabel(r)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm text-amber-600 dark:text-amber-400">
                    {r.fine_amount > 0 ? formatMoney(r.fine_amount) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge
                      className={cn(
                        "border-0 capitalize",
                        STATUS_BADGE[r.effective_status] ?? "bg-muted text-muted-foreground",
                      )}
                    >
                      {STATUS_LABEL[r.effective_status] ?? r.effective_status}
                    </Badge>
                  </TableCell>
                  <TableCell className="sticky right-0 bg-background">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="View"
                        onClick={() => setDrawerReq({ id: r.id, mode: "view", onSettle: (a) => { setDrawerReq(null); setSettleReq({ advance: a }); } })}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      {r.balance > 0.005 ? (
                        <button
                          type="button"
                          className="rounded p-1.5 text-emerald-600 transition-colors hover:bg-emerald-500/10 dark:text-emerald-400"
                          title="Settle / Receive Advance"
                          onClick={() => setSettleReq({ advance: r })}
                        >
                          <Banknote className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="Print Advance Payment Vr"
                        onClick={() => printAdvancePaymentVoucher(r)}
                      >
                        <Printer className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="Edit"
                        onClick={() => setDrawerReq({ id: r.id, mode: "edit" })}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                        title="Delete"
                        onClick={() => onDelete(r)}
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

      <AdvancePaymentDrawer
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={refetch}
      />
      <AdvanceReceiptDrawer
        request={settleReq}
        onClose={() => setSettleReq(null)}
        onSaved={refetch}
      />
      {confirmDialog}
    </div>
  );
}
