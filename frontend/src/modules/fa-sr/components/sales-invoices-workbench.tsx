"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useFaSrBranches,
  useFaSrSalesInvoiceFileIo,
  useFaSrSalesInvoiceMutations,
  useFaSrSalesInvoices,
} from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrSalesInvoice } from "@/modules/fa-sr/types";
import {
  type SalesInvoiceDrawerRequest,
  SalesInvoiceDrawer,
} from "@/modules/fa-sr/components/sales-invoice-drawer";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { InventoryBulkActionBar } from "@/modules/fa-sr/components/inventory-bulk-delete-dialog";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";
import { useAuthStore } from "@/lib/auth-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { KpiCard, KpiGrid } from "@/components/layout/kpi-grid";
import { PageHeader } from "@/components/layout/page-header";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, Plus, ReceiptText } from "lucide-react";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
import { TruncatedText } from "@/components/ui/truncated-text";
import { cn } from "@/lib/utils";
import { useFaSrCanMutate } from "@/modules/fa-sr/use-fa-sr-mutation-access";
import {
  useInventoryBranchScope,
  useLockedBranchSelection,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { INVOICE_METAL_TABS } from "@/modules/fa-sr/jewellery-type-config";
import { AccessorySalesInvoiceDrawer } from "@/modules/fa-sr/components/accessory-sales-invoice-drawer";
import type { FaSrInvoiceMetal } from "@/modules/fa-sr/types";
import { DatePresetChips } from "@/modules/fa-sr/components/date-preset-chips";
import {
  rangeForPreset,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";

const METAL_TABS = [...INVOICE_METAL_TABS, { key: "accessories" as const, label: "Accessories" }];

const ALL_BRANCHES = "__all__";

const OPERATION_GROUP_OPTIONS = [
  { value: "Operation Sale", label: "Operation Sale" },
  { value: "Key Account Sale", label: "Key Account Sale" },
];

const fmtMoney = (n: number | null | undefined) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });

const branchLabel = (b: FaSrBranch): string => b.mtl_shop_no?.trim() || b.name;

export function SalesInvoicesWorkbench() {
  const t = tStatic;
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [tab, setTab] = useState<string>("diamond");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState(lockedBranchId ?? "");
  const [channel, setChannel] = useState("all");
  const [operationGroup, setOperationGroup] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  const [drawerReq, setDrawerReq] = useState<SalesInvoiceDrawerRequest | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FaSrSalesInvoice | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const headerCheckRef = useRef<HTMLInputElement>(null);

  const filters = useMemo(
    () => ({
      metal: tab as FaSrInvoiceMetal,
      search: search.trim() || undefined,
      branchId: branchId || undefined,
      channel,
      operationGroup: tab === "accessories" ? undefined : operationGroup,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    }),
    [tab, search, branchId, channel, operationGroup, dateFrom, dateTo],
  );

  const { data, loading, initialLoading, refetch } = useFaSrSalesInvoices(filters);
  const { deleteInvoice, bulkDeleteInvoices, loading: mutating } =
    useFaSrSalesInvoiceMutations();
  const authUser = useAuthStore((s) => s.user);
  const canBulk = useFaSrCanMutate("sales_invoices");
  const { downloadTemplate, exportFile, importFile, busy: ioBusy } =
    useFaSrSalesInvoiceFileIo();
  const { data: branches } = useFaSrBranches();

  useLockedBranchSelection(setBranchId);

  const branchSelectOptions = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? []).map((b) => ({
          value: b.id,
          label: branchLabel(b),
        })),
      [branches],
    ),
  );

  const rows = data ?? [];

  // Bulk selection — super admin / delete-permission holders only.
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

  const toggleAllVisible = () =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of selectableIds) {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });

  const toggleRowSelected = (id: string) =>
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const clearSelection = () => setSelectedIds(new Set());

  const kpis = useMemo(() => {
    let sale = 0;
    let payable = 0;
    let net = 0;
    for (const r of rows) {
      sale += Number(r.sale_amount ?? 0);
      payable += Number(r.total_due_voucher ?? 0);
      net += Number(r.net_receipt_amount ?? 0);
    }
    return { count: rows.length, sale, payable, net };
  }, [rows]);

  const hasFilters = !!(
    search ||
    branchId ||
    channel !== "all" ||
    (tab !== "accessories" && operationGroup !== "all") ||
    dateFrom ||
    dateTo
  );

  const resetFilters = () => {
    setSearch("");
    setBranchId(lockedBranchId ?? "");
    setChannel("all");
    setOperationGroup("all");
    setDateFrom("");
    setDateTo("");
    setDatePreset(null);
  };

  const applyDatePreset = (key: ReportDatePresetKey) => {
    const range = rangeForPreset(key);
    setDatePreset(key);
    setDateFrom(range.from);
    setDateTo(range.to);
  };

  const exportQuery = () => {
    const q: Record<string, string> = {};
    if (filters.search) q.search = filters.search;
    if (filters.branchId) q.branch_id = filters.branchId;
    if (filters.channel && filters.channel !== "all") q.channel = filters.channel;
    if (filters.operationGroup && filters.operationGroup !== "all") {
      q.operation_group = filters.operationGroup;
    }
    if (filters.dateFrom) q.date_from = filters.dateFrom;
    if (filters.dateTo) q.date_to = filters.dateTo;
    if (filters.metal) q.metal = filters.metal;
    return q;
  };

  const onImportFile = async (file: File) => {
    await importFile(file);
    await refetch();
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await deleteInvoice(deleteTarget.id);
    if (ok) {
      setDeleteTarget(null);
      await refetch();
    }
  };

  const confirmBulkDelete = async () => {
    if (!selectedVisible.length) return;
    const ok = await bulkDeleteInvoices(selectedVisible);
    if (ok) {
      setBulkDeleteOpen(false);
      clearSelection();
      await refetch();
    }
  };

  const exportSelected = () =>
    exportFile("xlsx", { ...exportQuery(), ids: selectedVisible.join(",") });

  const rowBranch = (row: FaSrSalesInvoice) => {
    const b = branches?.find((x) => x.id === row.branch_id);
    return b ? branchLabel(b) : (row.branch_name ?? "—");
  };

  const kpiCard = (label: string, value: string, tone?: "emerald" | "rose" | "blue", money = true) => (
    <KpiCard label={label} value={value} unit={money ? "Ks" : undefined} tone={tone} />
  );

  return (
    <div className="space-y-5">
      {/* Segmented metal tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {METAL_TABS.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => {
              setTab(m.key);
              setDrawerReq(null);
            }}
            className={cn(
              "flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              tab === m.key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border/70 text-muted-foreground hover:bg-muted/50",
            )}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Header */}
      <PageHeader
        title={
          <>
            <ReceiptText className="h-6 w-6 shrink-0 text-primary" />
            {t("vouchers.salesInvoicesTitle")}
          </>
        }
        subtitle={t("vouchers.salesInvoicesDesc")}
        actions={
          <>
            {tab !== "accessories" ? (
              <ImportExportButtons
                disabled={mutating}
                busy={ioBusy}
                onDownloadTemplate={() => downloadTemplate()}
                onImportFile={onImportFile}
                onExport={() => exportFile("xlsx", exportQuery())}
              />
            ) : null}
            <Button onClick={() => setDrawerReq({ id: null, mode: "edit", metal: tab as FaSrInvoiceMetal })}>
              <Plus className="mr-1 h-4 w-4" />
              {trField("New Sale Invoice")}
            </Button>
          </>
        }
      />

      {(
        <>
          {/* Filter bar */}
          <FilterBar className="relative z-30">
            <FilterField label={t("common.search")} className="sm:col-span-2 lg:col-span-2">
              <Input
                id="si-search"
                placeholder={trField("ပြေစာအမှတ် / Item code / Customer / Phone")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </FilterField>
            <FilterField label={trField("ဆိုင်ခွဲအမှတ်")}>
              <Select
                value={branchId || ALL_BRANCHES}
                onValueChange={(v) => setBranchId(v === ALL_BRANCHES ? "" : v)}
                disabled={isBranchLocked}
              >
                <SelectTrigger id="si-branch" className="w-full bg-background">
                  <SelectValue placeholder={t("faSr.allBranches")} />
                </SelectTrigger>
                <SelectContent>
                  {!isBranchLocked ? (
                    <SelectItem value={ALL_BRANCHES}>{t("faSr.allBranches")}</SelectItem>
                  ) : null}
                  {branchSelectOptions.map((b) => (
                    <SelectItem key={b.value} value={b.value}>
                      {b.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
            <FilterField label={trField("Online/Offline")}>
              <Select value={channel} onValueChange={setChannel}>
                <SelectTrigger id="si-channel" className="w-full bg-background">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{trField("All")}</SelectItem>
                  <SelectItem value="online">{trField("Online")}</SelectItem>
                  <SelectItem value="offline">{trField("Offline")}</SelectItem>
                </SelectContent>
              </Select>
            </FilterField>
            {tab !== "accessories" ? (
              <FilterField label={trField("Operation Group")}>
                <Select value={operationGroup} onValueChange={setOperationGroup}>
                  <SelectTrigger id="si-operation-group" className="w-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{trField("All")}</SelectItem>
                    {OPERATION_GROUP_OPTIONS.map((o) => (
                      <SelectItem key={o.value} value={o.value}>
                        {trField(o.label)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FilterField>
            ) : null}
            <FilterField label={trField("From")}>
              <Input
                id="si-date-from"
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setDatePreset(null);
                  setDateFrom(e.target.value);
                }}
              />
            </FilterField>
            <FilterField label={trField("To")}>
              <Input
                id="si-date-to"
                type="date"
                value={dateTo}
                onChange={(e) => {
                  setDatePreset(null);
                  setDateTo(e.target.value);
                }}
              />
            </FilterField>
            <div className="sm:col-span-2 md:col-span-3 lg:col-span-12">
              <DatePresetChips datePreset={datePreset} onPreset={applyDatePreset} />
            </div>
            <div className="flex items-center justify-between gap-2 sm:col-span-2 md:col-span-3 lg:col-span-12">
              <p className="text-xs text-muted-foreground">
                {loading && !rows.length
                  ? t("faSr.searching")
                  : t("faSr.filterFoundCount", { count: rows.length })}
              </p>
              {hasFilters ? (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                >
                  {t("common.clearFilters")}
                </button>
              ) : null}
            </div>
          </FilterBar>

          {/* KPI strip */}
          <KpiGrid columns={4}>
            {kpiCard(trField("TOTAL ပြေစာအမှတ်"), String(kpis.count), undefined, false)}
            {kpiCard(trField("SALE AMOUNT"), fmtMoney(kpis.sale))}
            {kpiCard(trField("စုစုပေါင်းကျသင့်ငွေ"), fmtMoney(kpis.payable), "blue")}
            {kpiCard(
              trField("NET RECEIPT AMOUNT"),
              fmtMoney(kpis.net),
              kpis.net < 0 ? "rose" : "emerald",
            )}
          </KpiGrid>

          {/* Table */}
          <div className="overflow-hidden rounded-xl border border-border/80">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  {canBulk ? (
                    <TableHead className="w-9 px-2">
                      <input
                        ref={headerCheckRef}
                        type="checkbox"
                        className="h-4 w-4 cursor-pointer accent-primary"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                        disabled={mutating}
                      />
                    </TableHead>
                  ) : null}
                  <TableHead className="text-xs uppercase tracking-wide">{trField("ပြေစာအမှတ်")}</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">{trField("ရက်စွဲ")}</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">{trField("ဆိုင်ခွဲအမှတ်")}</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">{trField("ဝယ်ယူသူအမည်")}</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">{trField("Item Code")}</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">{trField("Book Type")}</TableHead>
                  <TableHead className="text-right text-xs uppercase tracking-wide">{trField("Sale Amount")}</TableHead>
                  <TableHead className="text-right text-xs uppercase tracking-wide">{trField("စုစုပေါင်းကျသင့်ငွေ")}</TableHead>
                  <TableHead className="text-right text-xs uppercase tracking-wide">{trField("Net Receipt")}</TableHead>
                  <TableHead className="w-[8.5rem] text-xs uppercase tracking-wide">{trField("Actions")}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {initialLoading ? (
                  <TableRow>
                    <TableCell colSpan={canBulk ? 11 : 10} className="py-12 text-center text-muted-foreground">
                      <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                      {t("common.loading")}
                    </TableCell>
                  </TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canBulk ? 11 : 10} className="py-12 text-center text-muted-foreground">
                      {loading ? t("faSr.searching") : t("vouchers.emptyInvoices")}
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row) => (
                    <TableRow
                      key={row.id}
                      className={cn(selectedIds.has(row.id) && "bg-muted/40")}
                    >
                      {canBulk ? (
                        <TableCell className="w-9 px-2">
                          <input
                            type="checkbox"
                            className="h-4 w-4 cursor-pointer accent-primary"
                            checked={selectedIds.has(row.id)}
                            onChange={() => toggleRowSelected(row.id)}
                            disabled={mutating}
                          />
                        </TableCell>
                      ) : null}
                      <TableCell className="font-medium">
                        <div className="flex items-center gap-2">
                          <span>{row.invoice_no}</span>
                          <Badge
                            variant={row.channel === "online" ? "default" : "secondary"}
                            className="rounded-full px-2 py-0 text-[10px]"
                          >
                            {row.channel === "online" ? "Online" : "Offline"}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell>{row.invoice_date?.slice(0, 10)}</TableCell>
                      <TableCell>{rowBranch(row)}</TableCell>
                      <TableCell className="max-w-[12rem]">
                        <TruncatedText className="font-medium">{row.customer_name || "—"}</TruncatedText>
                        {row.customer_phone ? (
                          <div className="text-xs text-muted-foreground">
                            {row.customer_phone}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="max-w-[10rem]">
                        <TruncatedText className="font-medium">
                          {(tab === "gold-ac" ? row.display_label || row.item_code : row.item_code) || "—"}
                        </TruncatedText>
                        {row.item_category ? (
                          <div className="text-xs text-muted-foreground">
                            {row.item_category}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>{row.book_type || "—"}</TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtMoney(row.sale_amount)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">
                        {fmtMoney(row.total_due_voucher)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          "text-right tabular-nums font-medium",
                          Number(row.net_receipt_amount) < 0 && "text-destructive",
                        )}
                      >
                        {fmtMoney(row.net_receipt_amount)}
                      </TableCell>
                      <TableCell>
                        <CrudRowActions
                          disabled={mutating}
                          onView={() => setDrawerReq({ id: row.id, mode: "view" })}
                          onEdit={() => setDrawerReq({ id: row.id, mode: "edit" })}
                          onDelete={() => setDeleteTarget(row)}
                        />
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      {tab === "accessories" ? (
        <AccessorySalesInvoiceDrawer
          request={drawerReq}
          onClose={() => setDrawerReq(null)}
          onSaved={() => void refetch()}
        />
      ) : (
        <SalesInvoiceDrawer
          request={drawerReq}
          onClose={() => setDrawerReq(null)}
          onSaved={() => void refetch()}
        />
      )}

      {canBulk ? (
        <InventoryBulkActionBar
          count={selectedVisible.length}
          busy={mutating || ioBusy}
          onClear={clearSelection}
          onExport={exportSelected}
          onDelete={() => setBulkDeleteOpen(true)}
        />
      ) : null}

      <Dialog open={bulkDeleteOpen} onOpenChange={(open) => !open && setBulkDeleteOpen(false)}>
        <DialogContent className="sm:max-w-md" showCloseButton>
          <DialogHeader>
            <DialogTitle>{t("vouchers.deleteTitle")}</DialogTitle>
            <DialogDescription>
              {t("vouchers.bulkDeleteMsg", { count: selectedVisible.length })}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-48 overflow-y-auto rounded-lg border border-border/60 p-3">
            <ul className="space-y-1 text-sm text-muted-foreground">
              {rows
                .filter((r) => selectedIds.has(r.id))
                .map((r) => (
                  <li key={r.id} className="font-medium text-foreground">
                    {r.invoice_no}
                  </li>
                ))}
            </ul>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setBulkDeleteOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={mutating || !selectedVisible.length}
              onClick={() => void confirmBulkDelete()}
            >
              {mutating ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {t("common.delete")} ({selectedVisible.length})
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md" showCloseButton>
          <DialogHeader>
            <DialogTitle>{t("vouchers.deleteTitle")}</DialogTitle>
            <DialogDescription>
              {t("vouchers.deleteMsg", { code: deleteTarget?.invoice_no ?? "" })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={mutating}
              onClick={() => void confirmDelete()}
            >
              {mutating ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
