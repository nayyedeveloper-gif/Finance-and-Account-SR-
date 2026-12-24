"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  useFaSrAccountReceivableMutations,
  useFaSrAccountReceivables,
  useFaSrBranches,
  useFaSrExport,
  type AccountReceivableFilters,
} from "@/modules/fa-sr/hooks";
import type { FaSrAccountReceivable, FaSrBranch } from "@/modules/fa-sr/types";
import {
  AccountReceivableDrawer,
  type AccountReceivableDrawerRequest,
} from "@/modules/fa-sr/components/account-receivable-drawer";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { InventoryBulkActionBar } from "@/modules/fa-sr/components/inventory-bulk-delete-dialog";
import { useFaSrAccountReceivableFileIo } from "@/modules/fa-sr/hooks";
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
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  Loader2,
  Pencil,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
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
  open: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  partial: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  paid: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
};

const METAL_BADGE: Record<string, string> = {
  diamond: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  platinum: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  gold: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
};

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

function kpiCard(label: string, value: string, tone?: "emerald" | "rose" | "blue", money = true) {
  return <KpiCard label={label} value={value} unit={money ? "Ks" : undefined} tone={tone} />;
}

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
      {trField(label)}
    </TableHead>
  );
}

export function AccountReceivableWorkbench() {
  const t = tStatic;
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [filters, setFilters] = useState<AccountReceivableFilters>({});
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  const [searchText, setSearchText] = useState("");

  useLockedBranchFilters(setFilters);
  const [drawerReq, setDrawerReq] = useState<AccountReceivableDrawerRequest | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrAccountReceivables(filters);
  const { data: branches } = useFaSrBranches();
  const { deleteReceivable, deleteReceiptVoucher, bulkDelete } = useFaSrAccountReceivableMutations();
  const { exportFile, busy: exportBusy } = useFaSrExport();
  const { downloadTemplate, importFile, busy: ioBusy } = useFaSrAccountReceivableFileIo();

  const onExport = () =>
    void exportFile(
      "/fa-sr/account-receivables/export",
      `Account_Receivable_${new Date().toISOString().slice(0, 10)}`,
      {
        search: filters.search,
        book_target: filters.bookTarget && filters.bookTarget !== "all" ? filters.bookTarget : undefined,
        branch_id: filters.branchId,
        inventory_type: filters.inventoryType && filters.inventoryType !== "all" ? filters.inventoryType : undefined,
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

  // Grouped installment sub-rows: expanded by default for multi-payment
  // receivables; explicit user choice wins over the default.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const [dismissedIds, setDismissedIds] = useState<ReadonlySet<string>>(new Set());
  const expandable = (r: FaSrAccountReceivable) =>
    (r.receipt_vouchers?.length ?? 0) >= 1;
  const isExpanded = (r: FaSrAccountReceivable) => {
    const n = r.receipt_vouchers?.length ?? 0;
    if (n < 1) return false;
    if (expandedIds.has(r.id)) return true;
    if (dismissedIds.has(r.id)) return false;
    return true;
  };
  const toggleExpand = (r: FaSrAccountReceivable) => {
    if (isExpanded(r)) {
      setExpandedIds((s) => { const n = new Set(s); n.delete(r.id); return n; });
      setDismissedIds((s) => new Set(s).add(r.id));
    } else {
      setDismissedIds((s) => { const n = new Set(s); n.delete(r.id); return n; });
      setExpandedIds((s) => new Set(s).add(r.id));
    }
  };
  const expandableIds = useMemo(
    () => new Set(rows.filter(expandable).map((r) => r.id)),
    [rows],
  );
  const anyCollapsed = rows.some((r) => expandableIds.has(r.id) && !isExpanded(r));
  const setAllExpanded = (open: boolean) => {
    setExpandedIds(open ? new Set(expandableIds) : new Set());
    setDismissedIds(open ? new Set() : new Set(expandableIds));
  };
  const hasFilters = !!(
    searchText ||
    filters.bookTarget ||
    filters.branchId ||
    filters.inventoryType ||
    filters.status ||
    filters.dateFrom ||
    filters.dateTo
  );
  const summary = useMemo(
    () => ({
      total_invoices: rows.length,
      total_invoice_amount: rows.reduce((s, r) => s + r.invoice_amount, 0),
      total_credit_sale: rows.reduce((s, r) => s + r.credit_sale, 0),
      total_receipt: rows.reduce((s, r) => s + r.receipt_amount, 0),
      total_balance: rows.reduce((s, r) => s + r.ar_balance, 0),
    }),
    [rows],
  );

  // Row selection (mirrors the inventory workbenches' checkbox column).
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const headerCheckRef = useRef<HTMLInputElement>(null);
  const selectableIds = useMemo(() => new Set(rows.map((r) => r.id)), [rows]);
  const selectedVisible = useMemo(
    () => [...selectedIds].filter((id) => selectableIds.has(id)),
    [selectedIds, selectableIds],
  );
  const allVisibleSelected =
    selectableIds.size > 0 && selectedVisible.length === selectableIds.size;

  useEffect(() => {
    if (headerCheckRef.current) {
      headerCheckRef.current.indeterminate =
        selectedVisible.length > 0 && !allVisibleSelected;
    }
  }, [selectedVisible.length, allVisibleSelected]);

  useEffect(() => {
    setSelectedIds((prev) => {
      const keep = new Set([...prev].filter((id) => selectableIds.has(id)));
      return keep.size === prev.size ? prev : keep;
    });
  }, [selectableIds]);

  const toggleRowSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of selectableIds) {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const onBulkDelete = async () => {
    if (!selectedVisible.length || bulkBusy) return;
    if (!(await confirm({
      title: `Delete ${selectedVisible.length} receivable(s)?`,
      description: "Their repayment ledger entries will be removed. Invoice-linked rows are skipped.",
      confirmText: trField("Delete"),
      cancelText: trField("Cancel"),
      variant: "destructive",
    }))) return;
    setBulkBusy(true);
    try {
      await bulkDelete(selectedVisible);
      setSelectedIds(new Set());
      refetch();
    } finally {
      setBulkBusy(false);
    }
  };

  const onDelete = async (r: FaSrAccountReceivable) => {
    if (!(await confirm({
      title: `Delete ${r.invoice_no}?`,
      description: "Its repayment ledger entries will be removed.",
      confirmText: trField("Delete"),
      cancelText: trField("Cancel"),
      variant: "destructive",
    }))) return;
    const res = await deleteReceivable(r.id);
    if (res !== null) {
      refetch();
    }
  };

  const onDeleteReceiptVoucher = async (r: FaSrAccountReceivable, vr: string | null) => {
    if (!(await confirm({
      title: `Remove receipt ${vr ?? ""} on ${r.invoice_no}?`,
      description: "All its payment lines and Cash Book / Director Office Book entries will also be removed.",
      confirmText: trField("Remove"),
      cancelText: trField("Cancel"),
      variant: "destructive",
    }))) return;
    const res = await deleteReceiptVoucher(r.id, vr);
    if (res !== null) {
      refetch();
    }
  };

  const COLS = 20; // checkbox + 17 Excel columns + Status + Actions

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title={trField("Account Receivable")}
        subtitle={trField("Credit sales owed by customers — collected in installments")}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ImportExportButtons
              busy={exportBusy || ioBusy}
              onDownloadTemplate={() => downloadTemplate()}
              onImportFile={async (file) => { if (await importFile(file)) await refetch(); }}
              onExport={onExport}
            />
          </div>
        }
      />

      <FilterBar>
        <FilterField label={trField("Search")} className="lg:col-span-2">
          <Input
            className={inputCls}
            placeholder={trField("Invoice / customer / phone / item")}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </FilterField>
        <FilterField label={trField("Book Type")}>
          <SearchableSelect
            value={filters.bookTarget ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, bookTarget: v || undefined }))}
            options={[
              { value: "cash_book", label: trField("Cash Book") },
              { value: "director_office_book", label: trField("Director Office Book") },
            ]}
            placeholder={trField("All")}
            searchThreshold={99}
          />
        </FilterField>
        <FilterField label={trField("Branch")}>
          <SearchableSelect
            value={filters.branchId ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, branchId: v || undefined }))}
            options={branchOptions}
            placeholder={trField("All")}
            searchThreshold={6}
            disabled={isBranchLocked}
          />
        </FilterField>
        <FilterField label={trField("Inventory Type")}>
          <SearchableSelect
            value={filters.inventoryType ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, inventoryType: v || undefined }))}
            options={[
              { value: "diamond", label: trField("Diamond") },
              { value: "gold", label: trField("Gold") },
              { value: "platinum", label: trField("Platinum") },
            ]}
            placeholder={trField("All")}
            searchThreshold={99}
          />
        </FilterField>
        <FilterField label={trField("Status")}>
          <SearchableSelect
            value={filters.status ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, status: v || undefined }))}
            options={[
              { value: "open", label: trField("Open") },
              { value: "partial", label: trField("Partial") },
              { value: "paid", label: trField("Paid") },
            ]}
            placeholder={trField("All")}
            searchThreshold={99}
          />
        </FilterField>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4 lg:col-span-7">
          <FilterField label={trField("Sale Date From")} className="sm:col-span-2">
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
            <FilterField label={trField("Sale Date To")} className="flex-1">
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
              {trField("Reset")}
            </Button>
          </div>
        ) : null}
      </FilterBar>

      <KpiGrid columns={5}>
        {kpiCard(trField("TOTAL INVOICES"), String(summary.total_invoices), undefined, false)}
        {kpiCard(trField("INVOICE AMOUNT"), formatMoney(summary.total_invoice_amount))}
        {kpiCard(trField("CREDIT SALE"), formatMoney(summary.total_credit_sale), "blue")}
        {kpiCard(trField("RECEIPT AMOUNT"), formatMoney(summary.total_receipt), "emerald")}
        {kpiCard(trField("AR BALANCE"), formatMoney(summary.total_balance), "rose")}
      </KpiGrid>

      {expandableIds.size > 0 ? (
        <div className="flex items-center justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={() => setAllExpanded(anyCollapsed)}
          >
            {anyCollapsed ? (
              <ChevronsUpDown className="mr-1.5 h-3.5 w-3.5" />
            ) : (
              <ChevronsDownUp className="mr-1.5 h-3.5 w-3.5" />
            )}
            {anyCollapsed ? trField("Expand All") : trField("Collapse All")}
          </Button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="w-9 min-w-9 text-center">
                <input
                  ref={headerCheckRef}
                  type="checkbox"
                  className="h-4 w-4 cursor-pointer accent-slate-600"
                  checked={allVisibleSelected}
                  disabled={selectableIds.size === 0}
                  onChange={toggleAllVisible}
                  title={t("faSr.selectAllRows")}
                />
              </TableHead>
              <Th label="Book Type" />
              <Th label="Branch" />
              <Th label="Sale Date" />
              <Th label="Invoice No" />
              <Th label="Item Code" />
              <Th label="Item Category" />
              <Th label="Inventory Type" />
              <Th label="Customer Name" />
              <Th label="Phone No" />
              <Th label="Invoice Amount" right />
              <Th label="Credit Sale" right />
              <Th label="Sale Name" />
              <Th label="Manager" />
              <Th label="Receipt Date" />
              <Th label="Receipt Vr" />
              <Th label="Receipt Amount" right />
              <Th label="AR Balance" right />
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
                  {trField("No receivables found")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <Fragment key={r.id}>
                <TableRow
                  className={cn(
                    "group",
                    selectedIds.has(r.id) && "bg-blue-50/70 dark:bg-blue-500/10",
                  )}
                >
                  <TableCell className="w-9 min-w-9 text-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-slate-600"
                      checked={selectedIds.has(r.id)}
                      onChange={() => toggleRowSelected(r.id)}
                      title={t("faSr.selectRow")}
                    />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{r.book_type}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{r.branch_name ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{r.sale_date ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    <span className="inline-flex items-center gap-1">
                      {expandable(r) ? (
                        <button
                          type="button"
                          className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          title={isExpanded(r) ? trField("Collapse payments") : trField("Expand payments")}
                          onClick={() => toggleExpand(r)}
                        >
                          {isExpanded(r) ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                        onClick={() => setDrawerReq({ id: r.id, mode: "view" })}
                      >
                        {r.invoice_no}
                      </button>
                      {expandable(r) ? (
                        <span className="rounded-full bg-blue-500/10 px-1.5 py-px text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                          {r.receipt_vouchers!.length}{" "}
                          {trField(r.receipt_vouchers!.length === 1 ? "payment" : "payments")}
                        </span>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{r.item_code ?? "—"}</TableCell>
                  <TableCell className="max-w-[160px]">
                    <TruncatedText className="text-sm">{r.item_category ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {r.inventory_type ? (
                      <Badge
                        className={cn(
                          "border-0 capitalize",
                          METAL_BADGE[r.inventory_type] ?? "bg-muted text-muted-foreground",
                        )}
                      >
                        {r.inventory_type}
                      </Badge>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="max-w-[160px]">
                    <TruncatedText className="text-sm">{r.customer_name ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{r.phone_no ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm">
                    {formatMoney(r.invoice_amount)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium text-blue-600 dark:text-blue-400">
                    {formatMoney(r.credit_sale)}
                  </TableCell>
                  <TableCell className="max-w-[140px]">
                    <TruncatedText className="text-sm">{r.sale_name ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="max-w-[140px]">
                    <TruncatedText className="text-sm">{r.manager ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{r.receipt_date ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    <span className="inline-flex items-center gap-1.5">
                      {r.receipt_vr ?? "—"}
                      {(r.receipt_vouchers?.length ?? 0) > 1 ? (
                        <span
                          className="rounded-full bg-primary/10 px-1.5 py-px text-[10px] font-semibold text-primary"
                          title={`${r.receipt_vouchers!.length} ${trField("repayments received")}`}
                        >
                          +{r.receipt_vouchers!.length - 1}
                        </span>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm text-emerald-600 dark:text-emerald-400">
                    {formatMoney(r.receipt_amount)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-semibold text-rose-600 dark:text-rose-400">
                    {formatMoney(r.ar_balance)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge
                      className={cn(
                        "border-0 capitalize",
                        STATUS_BADGE[r.status] ?? "bg-muted text-muted-foreground",
                      )}
                    >
                      {trField(r.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="sticky right-0 bg-background">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title={trField("View")}
                        onClick={() => setDrawerReq({ id: r.id, mode: "view" })}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      {r.ar_balance > 0.005 ? (
                        <button
                          type="button"
                          className="rounded p-1.5 text-emerald-600 transition-colors hover:bg-emerald-500/10 dark:text-emerald-400"
                          title={trField("Receive Payment")}
                          onClick={() => setDrawerReq({ id: r.id, mode: "view", receive: true })}
                        >
                          <Banknote className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      {!r.sales_invoice_id ? (
                        <button
                          type="button"
                          className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          title={trField("Edit")}
                          onClick={() => setDrawerReq({ id: r.id, mode: "edit" })}
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                        title={trField("Delete")}
                        onClick={() => onDelete(r)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </TableCell>
                </TableRow>
                {isExpanded(r)
                  ? r.receipt_vouchers!.map((v, i) => {
                      const running =
                        Math.round(
                          (r.credit_sale -
                            r.receipt_vouchers!
                              .slice(0, i + 1)
                              .reduce((s, x) => s + (x.amount ?? 0), 0)) * 100,
                        ) / 100;
                      const remarks = v.lines
                        .map((l) => l.remark)
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <TableRow
                          key={v.receipt_vr ?? i}
                          className="border-b border-slate-200/60 bg-slate-50/70 hover:bg-slate-100/70 dark:border-slate-800/70 dark:bg-slate-900/50 dark:hover:bg-slate-800/50"
                        >
                          <TableCell className="w-9 min-w-9 border-l-2 border-blue-500/60" />
                          <TableCell />
                          <TableCell />
                          <TableCell />
                          <TableCell colSpan={10} className="whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 pl-4 text-xs">
                              <span className="font-medium text-slate-500 dark:text-slate-400">
                                ↳ {trField("Payment")} #{i + 1}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300">
                                {v.method_summary}
                              </span>
                              {remarks ? (
                                <span className="italic text-slate-500 dark:text-slate-400">
                                  · {trField("Remark")}: {remarks}
                                </span>
                              ) : null}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{v.receipt_date ?? "—"}</TableCell>
                          <TableCell className="whitespace-nowrap">
                            <span className="rounded bg-slate-500/10 px-1.5 py-px font-mono text-xs text-slate-700 dark:text-slate-300">
                              {v.receipt_vr ?? "—"}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right text-sm font-medium text-emerald-600 dark:text-emerald-400">
                            {formatMoney(v.amount)}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right text-sm font-medium text-rose-600 dark:text-rose-400">
                            {formatMoney(running)}
                          </TableCell>
                          <TableCell />
                          <TableCell className="sticky right-0 bg-slate-50 text-center dark:bg-slate-900">
                            <button
                              type="button"
                              className="rounded p-1 text-muted-foreground/60 transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                              title={trField("Remove this receipt voucher")}
                              onClick={() => onDeleteReceiptVoucher(r, v.receipt_vr)}
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  : null}
                </Fragment>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <InventoryBulkActionBar
        count={selectedVisible.length}
        busy={bulkBusy}
        onClear={() => setSelectedIds(new Set())}
        onDelete={onBulkDelete}
      />

      <AccountReceivableDrawer
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={refetch}
      />
      {confirmDialog}
    </div>
  );
}
