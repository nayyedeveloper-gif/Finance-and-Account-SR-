"use client";

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  useFaSrBranches,
  useFaSrSaleAdvanceFileIo,
  useFaSrSaleAdvanceMutations,
  useFaSrSaleAdvanceVouchers,
  type SaleAdvanceFilters,
} from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrSaleAdvanceVoucher } from "@/modules/fa-sr/types";
import {
  SaleAdvanceVoucherDrawer,
  type SaleAdvanceDrawerRequest,
} from "@/modules/fa-sr/components/sale-advance-voucher-drawer";
import { SaleAdvanceRefundDrawer } from "@/modules/fa-sr/components/sale-advance-refund-drawer";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { InventoryBulkActionBar } from "@/modules/fa-sr/components/inventory-bulk-delete-dialog";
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
  ChevronDown,
  ChevronRight,
  Eye,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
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
import {
  SALE_ADVANCE_CATEGORY_BADGE,
  SALE_ADVANCE_JEWELLERY_TYPES,
  saleAdvanceJewelleryLabel,
} from "@/modules/fa-sr/jewellery-type-config";

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const STATUS_BADGE: Record<string, string> = {
  Pending: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  Partial: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  Used: "bg-slate-500/15 text-slate-600 dark:text-slate-400",
  Refunded: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
};

const CATEGORY_BADGE = SALE_ADVANCE_CATEGORY_BADGE;

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

function kpiCard(label: string, value: string, tone?: "emerald" | "rose" | "blue", money = true) {
  return <KpiCard label={label} value={value} unit={money ? "Ks" : undefined} tone={tone} />;
}

/** Two-line bilingual header cell — Myanmar label + muted English tag. */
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

export function SaleAdvanceWorkbench() {
  const t = tStatic;
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [filters, setFilters] = useState<SaleAdvanceFilters>({});
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  const [searchText, setSearchText] = useState("");

  useLockedBranchFilters(setFilters);
  const [drawerReq, setDrawerReq] = useState<SaleAdvanceDrawerRequest | null>(null);
  const [refundTarget, setRefundTarget] = useState<FaSrSaleAdvanceVoucher | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  // Type-to-search: debounce the free-text field; selects/dates apply instantly.
  useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrSaleAdvanceVouchers(filters);
  const { data: branches } = useFaSrBranches();
  const { deleteVoucher, deleteRefundVoucher } = useFaSrSaleAdvanceMutations();
  const { downloadTemplate, exportFile, importFile, busy: ioBusy } =
    useFaSrSaleAdvanceFileIo();

  const onExport = () => {
    const query: Record<string, string> = {};
    if (filters.search) query.search = filters.search;
    if (filters.branchId) query.branch_id = filters.branchId;
    if (filters.coaId && filters.coaId !== "all") query.coa_id = filters.coaId;
    if (filters.jewelleryType && filters.jewelleryType !== "all") query.jewellery_type = filters.jewelleryType;
    if (filters.status && filters.status !== "all") query.status = filters.status;
    if (filters.dateFrom) query.date_from = filters.dateFrom;
    if (filters.dateTo) query.date_to = filters.dateTo;
    void exportFile("xlsx", query);
  };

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

  // Grouped refund sub-rows: expanded by default whenever a voucher has
  // >= 1 refund Payment Vr; explicit user choice wins over the default.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const [dismissedIds, setDismissedIds] = useState<ReadonlySet<string>>(new Set());
  const expandable = (v: FaSrSaleAdvanceVoucher) =>
    (v.refund_vouchers?.length ?? 0) >= 1;
  const isExpanded = (v: FaSrSaleAdvanceVoucher) => {
    const n = v.refund_vouchers?.length ?? 0;
    if (n < 1) return false;
    if (expandedIds.has(v.id)) return true;
    if (dismissedIds.has(v.id)) return false;
    return true;
  };
  const toggleExpand = (v: FaSrSaleAdvanceVoucher) => {
    if (isExpanded(v)) {
      setExpandedIds((s) => { const n = new Set(s); n.delete(v.id); return n; });
      setDismissedIds((s) => new Set(s).add(v.id));
    } else {
      setDismissedIds((s) => { const n = new Set(s); n.delete(v.id); return n; });
      setExpandedIds((s) => new Set(s).add(v.id));
    }
  };
  const expandableIds = useMemo(
    () => new Set(rows.filter(expandable).map((v) => v.id)),
    [rows],
  );
  const anyCollapsed = rows.some((v) => expandableIds.has(v.id) && !isExpanded(v));
  const setAllExpanded = (open: boolean) => {
    setExpandedIds(open ? new Set(expandableIds) : new Set());
    setDismissedIds(open ? new Set() : new Set(expandableIds));
  };

  const onDeleteRefundVoucher = async (
    v: FaSrSaleAdvanceVoucher,
    vr: string | null,
  ) => {
    if (!(await confirm({
      title: `Remove refund ${vr ?? ""} on ${v.voucher_no}?`,
      description: "All its refund lines and Cash Book / Director Office Book entries will also be removed.",
      confirmText: trField("Remove"),
      cancelText: trField("Cancel"),
      variant: "destructive",
    }))) return;
    const res = await deleteRefundVoucher(v.id, vr);
    if (res !== null) {
      refetch();
    }
  };

  const hasFilters = !!(
    searchText ||
    filters.branchId ||
    filters.coaId ||
    filters.jewelleryType ||
    filters.status ||
    filters.dateFrom ||
    filters.dateTo
  );
  const summary = useMemo(
    () => ({
      total_vouchers: rows.length,
      total_receipt: rows.reduce((s, v) => s + v.total_receipt_amount, 0),
      total_used: rows.reduce((s, v) => s + v.used_amount, 0),
      total_refund: rows.reduce((s, v) => s + v.refund_amount, 0),
      total_balance: rows.reduce((s, v) => s + v.balance_amount, 0),
    }),
    [rows],
  );

  // Row selection (mirrors the inventory workbenches' checkbox column).
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkBusy, setBulkBusy] = useState(false);
  const headerCheckRef = useRef<HTMLInputElement>(null);
  const selectableIds = useMemo(
    () => new Set(rows.map((v) => v.id)),
    [rows],
  );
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
      title: `Void ${selectedVisible.length} voucher(s)?`,
      description: "Their ledger entries will be removed.",
      confirmText: trField("Void"),
      cancelText: trField("Cancel"),
      variant: "destructive",
    }))) return;
    setBulkBusy(true);
    try {
      for (const id of selectedVisible) {
        await deleteVoucher(id);
      }
      setSelectedIds(new Set());
      refetch();
    } finally {
      setBulkBusy(false);
    }
  };

  const onDelete = async (v: FaSrSaleAdvanceVoucher) => {
    if (!(await confirm({
      title: `Void ${v.voucher_no}?`,
      description: "Its ledger entries will be removed.",
      confirmText: trField("Void"),
      cancelText: trField("Cancel"),
      variant: "destructive",
    }))) return;
    const res = await deleteVoucher(v.id);
    if (res !== null) {
      refetch();
    }
  };

  return (
    <div className="space-y-4 p-6">
      {/* Header */}
      <PageHeader
        title={trField("Sale Advance Voucher")}
        subtitle={trField("Customer deposits held on account — redeemable against Sales Invoices")}
        actions={
          <>
            <ImportExportButtons
              busy={ioBusy}
              onDownloadTemplate={() => downloadTemplate()}
              onImportFile={async (file) => { if (await importFile(file)) await refetch(); }}
              onExport={onExport}
            />
            <Button onClick={() => setDrawerReq({ id: null, mode: "edit" })}>
              <Plus className="mr-1.5 h-4 w-4" />
              {trField("New Advance")}
            </Button>
          </>
        }
      />

      {/* Filters — applied live; Reset only appears once something is set */}
      <FilterBar>
        <FilterField label={trField("Search")} className="lg:col-span-2">
          <Input
            className={inputCls}
            placeholder={trField("Voucher / customer / phone / NRC")}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </FilterField>
        <FilterField label={trField("ဆိုင်ခွဲအမှတ်")}>
          <SearchableSelect
            value={filters.branchId ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, branchId: v || undefined }))}
            options={branchOptions}
            placeholder={trField("All")}
            searchThreshold={6}
            disabled={isBranchLocked}
          />
        </FilterField>
        <FilterField label={trField("COA")}>
          <SearchableSelect
            value={filters.coaId ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, coaId: v || undefined }))}
            options={[
              { value: "2003", label: "2003 - Cash Book" },
              { value: "2037", label: "2037 - Director Office Book" },
            ]}
            placeholder={trField("All")}
            searchThreshold={99}
          />
        </FilterField>
        <FilterField label={trField("Status")}>
          <SearchableSelect
            value={filters.status ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, status: v || undefined }))}
            options={["Pending", "Partial", "Used", "Refunded"].map((s) => ({
              value: s,
              label: trField(s),
            }))}
            placeholder={trField("All")}
            searchThreshold={99}
          />
        </FilterField>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4 lg:col-span-12">
          <FilterField label={trField("From")} className="sm:col-span-2">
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
            <FilterField label={trField("To")} className="flex-1">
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

      {/* Category pills — same pattern as the ledger books' All/Cash/Bank tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {["all", ...SALE_ADVANCE_JEWELLERY_TYPES.map((tab) => tab.key)].map((key) => (
          <button
            key={key}
            type="button"
            onClick={() =>
              setFilters((d) => ({
                ...d,
                jewelleryType: key === "all" ? undefined : key,
              }))
            }
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              (filters.jewelleryType ?? "all") === key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border/70 text-muted-foreground hover:bg-muted/50",
            )}
          >
            {key === "all" ? trField("All") : trField(saleAdvanceJewelleryLabel(key))}
          </button>
        ))}
      </div>

      {/* KPI strip */}
      <KpiGrid columns={5}>
        {kpiCard(trField("TOTAL VOUCHERS"), String(summary?.total_vouchers ?? 0), undefined, false)}
        {kpiCard(trField("RECEIPT AMOUNT"), formatMoney(summary?.total_receipt ?? 0), "emerald")}
        {kpiCard(trField("USE AMOUNT"), formatMoney(summary?.total_used ?? 0))}
        {kpiCard(trField("REFUND"), formatMoney(summary?.total_refund ?? 0), "rose")}
        {kpiCard(trField("BALANCE"), formatMoney(summary?.total_balance ?? 0), "blue")}
      </KpiGrid>

      {/* Sale Advance Detail table */}
      {expandableIds.size > 0 ? (
        <div className="flex justify-end">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setAllExpanded(anyCollapsed)}
          >
            {anyCollapsed ? (
              <ChevronDown className="mr-1 h-3.5 w-3.5" />
            ) : (
              <ChevronRight className="mr-1 h-3.5 w-3.5" />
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
              <Th label="Voucher No" />
              <Th label="စာရင်းသွင်း ရက်စွဲ" />
              <Th label="ဆိုင်ခွဲအမှတ်" />
              <Th label="Category" />
              <Th label="ဝယ်ယူသူအမည်" />
              <Th label="နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်" />
              <Th label="ဖုန်းနံမှတ်" />
              <Th label="COA" />
              <Th label="Receipt Amount" right />
              <Th label="Use Amount" right />
              <Th label="Refund" right />
              <Th label="Balance" right />
              <Th label="Status" className="min-w-[110px]" />
              <Th label="Actions" center sticky />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={15} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : !rows.length ? (
              <TableRow>
                <TableCell colSpan={15} className="py-10 text-center text-muted-foreground">
                  {trField("No sale advance vouchers found")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((v) => (
                <Fragment key={v.id}>
                <TableRow
                  className={cn(
                    "group",
                    selectedIds.has(v.id) && "bg-blue-50/70 dark:bg-blue-500/10",
                  )}
                >
                  <TableCell className="w-9 min-w-9 text-center">
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-slate-600"
                      checked={selectedIds.has(v.id)}
                      onChange={() => toggleRowSelected(v.id)}
                      title={t("faSr.selectRow")}
                    />
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    <span className="inline-flex items-center gap-1">
                      {expandable(v) ? (
                        <button
                          type="button"
                          className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                          title={isExpanded(v) ? trField("Collapse refunds") : trField("Expand refunds")}
                          onClick={() => toggleExpand(v)}
                        >
                          {isExpanded(v) ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronRight className="h-3.5 w-3.5" />
                          )}
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                        onClick={() => setDrawerReq({ id: v.id, mode: "view" })}
                      >
                        {v.voucher_no}
                      </button>
                      {v.is_opening ? (
                        <span className="rounded-full bg-amber-500/10 px-1.5 py-px text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                          Opening
                        </span>
                      ) : null}
                      {expandable(v) ? (
                        <span className="rounded-full bg-rose-500/10 px-1.5 py-px text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                          {v.refund_vouchers!.length}{" "}
                          {trField(v.refund_vouchers!.length === 1 ? "refund" : "refunds")}
                        </span>
                      ) : null}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{v.entry_date}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{v.branch_name ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge
                      className={cn(
                        "rounded-full px-2 py-0 text-[10px] font-medium",
                        CATEGORY_BADGE[v.jewellery_type] ?? "bg-muted text-muted-foreground",
                      )}
                    >
                      {trField(saleAdvanceJewelleryLabel(v.jewellery_type))}
                    </Badge>
                  </TableCell>
                  <TableCell className="max-w-[11rem] text-sm">
                    <TruncatedText>{v.customer_name ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="max-w-[10rem] text-sm">
                    <TruncatedText>{v.nrc_no ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{v.phone ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{v.coa_id}</TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">
                    {formatMoney(v.total_receipt_amount)}
                    <span className="ml-1 text-[10px] text-muted-foreground">Ks</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">
                    {v.used_amount ? (
                      <>
                        {formatMoney(v.used_amount)}
                        <span className="ml-1 text-[10px] text-muted-foreground">Ks</span>
                      </>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm tabular-nums text-rose-600 dark:text-rose-400">
                    {v.refund_amount ? (
                      <>
                        {formatMoney(v.refund_amount)}
                        <span className="ml-1 text-[10px] text-muted-foreground">Ks</span>
                      </>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium tabular-nums">
                    {formatMoney(v.balance_amount)}
                    <span className="ml-1 text-[10px] font-normal text-muted-foreground">Ks</span>
                  </TableCell>
                  <TableCell>
                    <Badge className={cn("rounded-full px-2 py-0 text-[10px] font-medium", STATUS_BADGE[v.status] ?? "bg-muted text-muted-foreground")}>
                      {trField(v.status)}
                    </Badge>
                  </TableCell>
                  <TableCell className="sticky right-0 bg-background text-center">
                    <div className="flex items-center justify-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={trField("View")}
                        onClick={() => setDrawerReq({ id: v.id, mode: "view" })}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {v.balance_amount > 0 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-amber-600"
                          title={trField("Refund Balance")}
                          onClick={() => setRefundTarget(v)}
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={trField("Edit")}
                        onClick={() => setDrawerReq({ id: v.id, mode: "edit" })}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        title={trField("Void")}
                        onClick={() => onDelete(v)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
                {isExpanded(v)
                  ? v.refund_vouchers!.map((rv, i) => {
                      const running =
                        Math.round(
                          (v.total_receipt_amount -
                            v.used_amount -
                            v.refund_vouchers!
                              .slice(0, i + 1)
                              .reduce((s, x) => s + (x.amount ?? 0), 0)) * 100,
                        ) / 100;
                      const remarks = rv.lines
                        .map((l) => l.remark)
                        .filter(Boolean)
                        .join(" · ");
                      return (
                        <TableRow
                          key={rv.payment_vr ?? i}
                          className="border-b border-slate-200/60 bg-slate-50/70 hover:bg-slate-100/70 dark:border-slate-800/70 dark:bg-slate-900/50 dark:hover:bg-slate-800/50"
                        >
                          <TableCell className="w-9 min-w-9 border-l-2 border-rose-500/60" />
                          <TableCell className="whitespace-nowrap">
                            <span className="rounded bg-slate-500/10 px-1.5 py-px font-mono text-xs text-slate-700 dark:text-slate-300">
                              {rv.payment_vr ?? "—"}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{rv.refund_date ?? "—"}</TableCell>
                          <TableCell colSpan={8} className="whitespace-nowrap">
                            <span className="inline-flex items-center gap-2 pl-2 text-xs">
                              <span className="font-medium text-slate-500 dark:text-slate-400">
                                ↳ {trField("Refund")} #{i + 1}
                              </span>
                              <span className="text-slate-600 dark:text-slate-300">
                                {rv.method_summary}
                              </span>
                              {remarks ? (
                                <span className="italic text-slate-500 dark:text-slate-400">
                                  · {trField("Remark")}: {remarks}
                                </span>
                              ) : null}
                            </span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right text-sm font-medium tabular-nums text-rose-600 dark:text-rose-400">
                            {formatMoney(rv.amount)}
                            <span className="ml-1 text-[10px] font-normal text-muted-foreground">Ks</span>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right text-sm font-medium tabular-nums">
                            {formatMoney(Math.max(0, running))}
                            <span className="ml-1 text-[10px] font-normal text-muted-foreground">Ks</span>
                          </TableCell>
                          <TableCell />
                          <TableCell className="sticky right-0 bg-slate-50 text-center dark:bg-slate-900">
                            <button
                              type="button"
                              className="rounded p-1 text-muted-foreground/60 transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                              title={trField("Remove this refund voucher")}
                              onClick={() => onDeleteRefundVoucher(v, rv.payment_vr)}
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
        onDelete={() => void onBulkDelete()}
      />

      <SaleAdvanceVoucherDrawer
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={() => refetch()}
      />
      <SaleAdvanceRefundDrawer
        voucher={refundTarget}
        onClose={() => setRefundTarget(null)}
        onSaved={() => refetch()}
      />
      {confirmDialog}
    </div>
  );
}
