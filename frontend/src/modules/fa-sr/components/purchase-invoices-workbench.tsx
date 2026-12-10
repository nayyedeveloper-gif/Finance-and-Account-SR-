"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useFaSrBranches,
  useFaSrPurchaseInvoiceFileIo,
  useFaSrPurchaseInvoiceMutations,
  useFaSrPurchaseInvoices,
} from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrPurchaseInvoice } from "@/modules/fa-sr/types";
import {
  type PurchaseInvoiceDrawerRequest,
  PurchaseInvoiceDrawer,
} from "@/modules/fa-sr/components/purchase-invoice-drawer";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { InventoryBulkActionBar } from "@/modules/fa-sr/components/inventory-bulk-delete-dialog";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";
import { useAuthStore } from "@/lib/auth-store";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { trField, useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

const METAL_TABS = [
  { key: "diamond", label: "Diamond", ready: true },
  { key: "platinum", label: "Platinum", ready: false },
  { key: "gold", label: "Gold", ready: false },
  { key: "gem", label: "Gem", ready: false },
] as const;

const ALL_BRANCHES = "__all__";

const fmtMoney = (n: number | null | undefined) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });

export function PurchaseInvoicesWorkbench() {
  const { t } = useI18n();
  const [tab, setTab] = useState<string>("diamond");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState("");
  const [channel, setChannel] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [drawerReq, setDrawerReq] = useState<PurchaseInvoiceDrawerRequest | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FaSrPurchaseInvoice | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const headerCheckRef = useRef<HTMLInputElement>(null);

  const filters = useMemo(
    () => ({
      search: search.trim() || undefined,
      branchId: branchId || undefined,
      channel,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    }),
    [search, branchId, channel, dateFrom, dateTo],
  );

  const { data, loading, initialLoading, refetch } = useFaSrPurchaseInvoices(filters);
  const { deleteInvoice, bulkDeleteInvoices, loading: mutating } =
    useFaSrPurchaseInvoiceMutations();
  const authUser = useAuthStore((s) => s.user);
  const canBulk =
    !!authUser?.is_super_admin ||
    (authUser?.permissions ?? []).includes("fa_sr.purchase_invoices.delete");
  const { downloadTemplate, exportFile, importFile, busy: ioBusy } =
    useFaSrPurchaseInvoiceFileIo();
  const { data: branches } = useFaSrBranches();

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
    let net = 0;
    for (const r of rows) {
      sale += Number(r.sale_amount ?? 0);
      net += Number(r.net_receipt_amount ?? 0);
    }
    return { count: rows.length, sale, net };
  }, [rows]);

  const hasFilters = !!(search || branchId || channel !== "all" || dateFrom || dateTo);

  const resetFilters = () => {
    setSearch("");
    setBranchId("");
    setChannel("all");
    setDateFrom("");
    setDateTo("");
  };

  const exportQuery = () => {
    const q: Record<string, string> = {};
    if (filters.search) q.search = filters.search;
    if (filters.branchId) q.branch_id = filters.branchId;
    if (filters.channel && filters.channel !== "all") q.channel = filters.channel;
    if (filters.dateFrom) q.date_from = filters.dateFrom;
    if (filters.dateTo) q.date_to = filters.dateTo;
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

  const duplicateBranchNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of branches ?? []) {
      counts.set(b.name.trim(), (counts.get(b.name.trim()) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([n]) => n));
  }, [branches]);

  const branchLabel = (b: FaSrBranch): string =>
    duplicateBranchNames.has(b.name.trim()) && b.township?.trim()
      ? `${b.name} (${b.township})`
      : b.name;

  const rowBranch = (row: FaSrPurchaseInvoice) => {
    const b = branches?.find((x) => x.id === row.branch_id);
    return b ? branchLabel(b) : (row.branch_name ?? "—");
  };

  const kpiCard = (label: string, value: string, accent?: string) => (
    <div className="rounded-xl border border-border/80 bg-card/50 px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 text-xl font-semibold tabular-nums", accent)}>{value}</p>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Segmented metal tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {METAL_TABS.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setTab(m.key)}
            className={cn(
              "flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              tab === m.key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border/70 text-muted-foreground hover:bg-muted/50",
            )}
          >
            {m.label}
            {!m.ready ? (
              <Badge variant="secondary" className="rounded-full px-1.5 py-0 text-[10px]">
                {trField("Coming soon")}
              </Badge>
            ) : null}
          </button>
        ))}
      </div>

      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
            <ReceiptText className="h-6 w-6 text-primary" />
            {t("vouchers.purchaseInvoicesTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("vouchers.purchaseInvoicesDesc")}
          </p>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <ImportExportButtons
            disabled={mutating}
            busy={ioBusy}
            onDownloadTemplate={() => downloadTemplate()}
            onImportFile={onImportFile}
            onExport={() => exportFile("xlsx", exportQuery())}
          />
          <Button onClick={() => setDrawerReq({ id: null, mode: "edit" })}>
            <Plus className="mr-1 h-4 w-4" />
            {trField("New Purchase Invoice")}
          </Button>
        </div>
      </div>

      {tab !== "diamond" ? (
        <div className="rounded-xl border border-dashed border-border/80 bg-card/30 py-16 text-center text-muted-foreground">
          {trField("Coming soon")}
        </div>
      ) : (
        <>
          {/* Filter bar */}
          <div className="relative z-30 rounded-xl border border-border/80 bg-card/40 p-4">
            <div className="grid gap-4 sm:grid-cols-12">
              <div className="space-y-1.5 sm:col-span-6">
                <Label htmlFor="si-search">{t("common.search")}</Label>
                <Input
                  id="si-search"
                  placeholder={trField("ပြေစာအမှတ် / Item code / Customer / Phone")}
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="si-branch">{t("faSr.branch")}</Label>
                <Select value={branchId || ALL_BRANCHES} onValueChange={(v) => setBranchId(v === ALL_BRANCHES ? "" : v)}>
                  <SelectTrigger id="si-branch" className="w-full bg-background">
                    <SelectValue placeholder={t("faSr.allBranches")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_BRANCHES}>{t("faSr.allBranches")}</SelectItem>
                    {(branches ?? []).map((b) => (
                      <SelectItem key={b.id} value={b.id}>
                        {branchLabel(b)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="si-channel">Online/Offline</Label>
                <Select value={channel} onValueChange={setChannel}>
                  <SelectTrigger id="si-channel" className="w-full bg-background">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{trField("All")}</SelectItem>
                    <SelectItem value="online">Online</SelectItem>
                    <SelectItem value="offline">Offline</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="si-date-from">{trField("Date From")}</Label>
                <Input
                  id="si-date-from"
                  type="date"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-3">
                <Label htmlFor="si-date-to">{trField("Date To")}</Label>
                <Input
                  id="si-date-to"
                  type="date"
                  value={dateTo}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </div>
            </div>
            <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3">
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
          </div>

          {/* KPI strip */}
          <div className="grid gap-3 sm:grid-cols-3">
            {kpiCard(trField("Total Vouchers"), String(kpis.count))}
            {kpiCard(trField("Total Sale Amount"), fmtMoney(kpis.sale))}
            {kpiCard(
              trField("Net Receipt Amount"),
              fmtMoney(kpis.net),
              kpis.net < 0 ? "text-destructive" : "text-emerald-600 dark:text-emerald-400",
            )}
          </div>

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
                  <TableHead className="text-xs uppercase tracking-wide">ပြေစာအမှတ်</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">ရက်စွဲ</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">ဆိုင်ခွဲအမှတ်</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">ဝယ်ယူသူအမည်</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">ITEM CODE</TableHead>
                  <TableHead className="text-xs uppercase tracking-wide">BOOK TYPE</TableHead>
                  <TableHead className="text-right text-xs uppercase tracking-wide">SALE AMOUNT</TableHead>
                  <TableHead className="text-right text-xs uppercase tracking-wide">NET RECEIPT AMOUNT</TableHead>
                  <TableHead className="w-[8.5rem] text-xs uppercase tracking-wide">ACTIONS</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {initialLoading ? (
                  <TableRow>
                    <TableCell colSpan={canBulk ? 10 : 9} className="py-12 text-center text-muted-foreground">
                      <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                      {t("common.loading")}
                    </TableCell>
                  </TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={canBulk ? 10 : 9} className="py-12 text-center text-muted-foreground">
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
                      <TableCell>
                        <div className="font-medium">{row.customer_name || "—"}</div>
                        {row.customer_phone ? (
                          <div className="text-xs text-muted-foreground">
                            {row.customer_phone}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell>
                        <div className="font-medium">{row.item_code || "—"}</div>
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

      <PurchaseInvoiceDrawer
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={() => void refetch()}
      />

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
