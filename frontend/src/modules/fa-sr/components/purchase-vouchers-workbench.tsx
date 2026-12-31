"use client";

import { useMemo, useState } from "react";
import {
  useFaSrBranches,
  useFaSrPurchaseVoucherFileIo,
  useFaSrPurchaseVoucherMutations,
  useFaSrPurchaseVouchers,
} from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrPurchaseJewelleryType, FaSrPurchaseVoucher } from "@/modules/fa-sr/types";
import { DatePresetChips } from "@/modules/fa-sr/components/date-preset-chips";
import {
  rangeForPreset,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";
import {
  type PurchaseVoucherDrawerRequest,
  PurchaseVoucherDrawer,
} from "@/modules/fa-sr/components/purchase-voucher-drawer";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";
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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Loader2, Plus, ReceiptText } from "lucide-react";
import { TruncatedText } from "@/components/ui/truncated-text";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useLockedBranchSelection,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { PURCHASE_METAL_TABS } from "@/modules/fa-sr/jewellery-type-config";

// Labels from JEWELLERY_TYPE_CONFIG — mirrored from Purchase Voucher.xlsx.
const METAL_TABS = PURCHASE_METAL_TABS;

const MODE_OPTIONS = [
  { value: "all", label: "All" },
  { value: "Return", label: "Return" },
  { value: "Return Old", label: "Return Old" },
  { value: "Repurchase", label: "Repurchase" },
];

const CHANNEL_OPTIONS = [
  { value: "all", label: "All" },
  { value: "Online", label: "Online" },
  { value: "Offline", label: "Offline" },
];

const OPERATION_GROUP_OPTIONS = [
  { value: "all", label: "All" },
  { value: "Operation Sale", label: "Operation Sale" },
  { value: "Key Account Sale", label: "Key Account Sale" },
];

const ALL_BRANCHES = "__all__";

const fmtMoney = (n: number | null | undefined) =>
  n == null ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });

const branchLabel = (b: FaSrBranch): string => b.mtl_shop_no?.trim() || b.name;

export function PurchaseVouchersWorkbench() {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [tab, setTab] = useState<FaSrPurchaseJewelleryType>("Diamond");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState(lockedBranchId ?? "");
  const [mode, setMode] = useState("all");
  const [channel, setChannel] = useState("all");
  const [operationGroup, setOperationGroup] = useState("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  const [drawerReq, setDrawerReq] = useState<PurchaseVoucherDrawerRequest | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FaSrPurchaseVoucher | null>(null);

  const filters = useMemo(
    () => ({
      metal: tab,
      search: search.trim() || undefined,
      branchId: branchId || undefined,
      purchaseMode: mode,
      onlineOffline: channel,
      operationGroup,
      dateFrom: dateFrom || undefined,
      dateTo: dateTo || undefined,
    }),
    [tab, search, branchId, mode, channel, operationGroup, dateFrom, dateTo],
  );

  const { data, loading, initialLoading, refetch } = useFaSrPurchaseVouchers(filters);
  const { deleteVoucher, loading: mutating } = useFaSrPurchaseVoucherMutations();
  const { downloadTemplate, exportFile, importFile, busy: ioBusy } =
    useFaSrPurchaseVoucherFileIo();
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

  const kpis = useMemo(() => {
    let due = 0;
    let payable = 0;
    let net = 0;
    for (const r of rows) {
      due += Number(r.total_due_voucher ?? 0);
      payable += Number(r.net_payable_voucher ?? 0);
      net += Number(r.net_paid_amount ?? 0);
    }
    return { count: rows.length, due, payable, net };
  }, [rows]);

  const hasFilters = !!(
    search ||
    branchId ||
    mode !== "all" ||
    channel !== "all" ||
    operationGroup !== "all" ||
    dateFrom ||
    dateTo
  );

  const resetFilters = () => {
    setSearch("");
    setBranchId(lockedBranchId ?? "");
    setMode("all");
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
    const q: Record<string, string> = { metal: tab };
    if (filters.search) q.search = filters.search;
    if (filters.branchId) q.branch_id = filters.branchId;
    if (mode !== "all") q.purchase_mode = mode;
    if (channel !== "all") q.online_offline = channel;
    if (operationGroup !== "all") q.operation_group = operationGroup;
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
    const ok = await deleteVoucher(deleteTarget.id);
    if (ok) {
      setDeleteTarget(null);
      await refetch();
    }
  };

  const rowBranch = (row: FaSrPurchaseVoucher) => {
    const b = branches?.find((x) => x.id === row.branch_id);
    return b ? branchLabel(b) : (row.branch_label ?? row.branch_name ?? "—");
  };

  return (
    <div className="space-y-5">
      {/* Jewellery-type pill tabs — same shell as Sales Invoices */}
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
          </button>
        ))}
      </div>

      <PageHeader
        title={
          <>
            <ReceiptText className="h-6 w-6 shrink-0 text-primary" />
            Purchase Vouchers
          </>
        }
        subtitle="Create and manage customer return, old return, and repurchase vouchers."
        actions={
          <>
            <ImportExportButtons
              disabled={mutating}
              busy={ioBusy}
              onDownloadTemplate={() => downloadTemplate()}
              onImportFile={onImportFile}
              onExport={() => exportFile("xlsx", exportQuery())}
            />
            <Button onClick={() => setDrawerReq({ id: null, mode: "edit", metal: tab })}>
              <Plus className="mr-1 h-4 w-4" />
              New Purchase Voucher
            </Button>
          </>
        }
      />

      {/* Filter bar */}
      <FilterBar className="relative z-30">
        <FilterField label="SEARCH" className="sm:col-span-2 lg:col-span-2">
          <Input
            id="pv-search"
            placeholder="ပြေစာအမှတ် / Item code / Customer / Phone"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </FilterField>
        <FilterField label="ဆိုင်ခွဲအမှတ်">
          <Select
            value={branchId || ALL_BRANCHES}
            onValueChange={(v) => setBranchId(v === ALL_BRANCHES ? "" : v)}
            disabled={isBranchLocked}
          >
            <SelectTrigger id="pv-branch" className="w-full bg-background">
              <SelectValue placeholder="All Branches" />
            </SelectTrigger>
            <SelectContent>
              {!isBranchLocked ? <SelectItem value={ALL_BRANCHES}>All Branches</SelectItem> : null}
              {branchSelectOptions.map((b) => (
                <SelectItem key={b.value} value={b.value}>
                  {b.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label="PURCHASE MODE">
          <Select value={mode} onValueChange={setMode}>
            <SelectTrigger id="pv-mode" className="w-full bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {MODE_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label="ONLINE/OFFLINE">
          <Select value={channel} onValueChange={setChannel}>
            <SelectTrigger id="pv-channel" className="w-full bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CHANNEL_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label="OPERATION GROUP">
          <Select value={operationGroup} onValueChange={setOperationGroup}>
            <SelectTrigger id="pv-operation-group" className="w-full bg-background">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OPERATION_GROUP_OPTIONS.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {o.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label="FROM">
          <Input
            id="pv-date-from"
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDatePreset(null);
              setDateFrom(e.target.value);
            }}
          />
        </FilterField>
        <FilterField label="TO">
          <Input
            id="pv-date-to"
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
            {loading && !rows.length ? "Searching…" : `${rows.length} voucher(s) found`}
          </p>
          {hasFilters ? (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </FilterBar>

      {/* KPI strip */}
      <KpiGrid columns={4}>
        <KpiCard label="TOTAL ပြေစာအမှတ်" value={String(kpis.count)} />
        <KpiCard label="စုစုပေါင်းကျသင့်ငွေ" value={fmtMoney(kpis.due)} unit="Ks" tone="blue" />
        <KpiCard label="အသားတင်ပေးရသည့်ငွေပမာဏ" value={fmtMoney(kpis.payable)} unit="Ks" />
        <KpiCard
          label="NET PAID AMOUNT"
          value={fmtMoney(kpis.net)}
          unit="Ks"
          tone={kpis.net < 0 ? "rose" : "emerald"}
        />
      </KpiGrid>

      {/* Table */}
      <div className="overflow-hidden rounded-xl border border-border/80">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wide">ပြေစာအမှတ်</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">ရက်စွဲ</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">ဆိုင်ခွဲအမှတ်</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">Purchase Type</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">ဝယ်ယူသူအမည်</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">Item Code</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">စုစုပေါင်းကျသင့်ငွေ</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">အသားတင်ပေးရသည့်ငွေပမာဏ</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">NET PAID AMOUNT</TableHead>
              <TableHead className="w-[8.5rem] text-xs uppercase tracking-wide">Actions</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialLoading ? (
              <TableRow>
                <TableCell colSpan={10} className="py-12 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  Loading…
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={10} className="py-12 text-center text-muted-foreground">
                  {loading ? "Searching…" : "No purchase vouchers yet."}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <span>{row.voucher_no}</span>
                      <Badge
                        variant={row.online_offline === "Online" ? "default" : "secondary"}
                        className="rounded-full px-2 py-0 text-[10px]"
                      >
                        {row.online_offline === "Online" ? "Online" : "Offline"}
                      </Badge>
                    </div>
                  </TableCell>
                  <TableCell>{row.voucher_date?.slice(0, 10)}</TableCell>
                  <TableCell>{rowBranch(row)}</TableCell>
                  <TableCell>
                    <TruncatedText className="font-medium">{row.purchase_type || "—"}</TruncatedText>
                    <div className="text-xs text-muted-foreground">{row.purchase_mode}</div>
                  </TableCell>
                  <TableCell className="max-w-[12rem]">
                    <TruncatedText className="font-medium">{row.customer_name || "—"}</TruncatedText>
                    {row.phone_no ? (
                      <div className="text-xs text-muted-foreground">{row.phone_no}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="max-w-[10rem]">
                    <TruncatedText className="font-medium">{row.item_code || "—"}</TruncatedText>
                    {row.item_category ? (
                      <div className="text-xs text-muted-foreground">{row.item_category}</div>
                    ) : null}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{fmtMoney(row.total_due_voucher)}</TableCell>
                  <TableCell className="text-right tabular-nums">{fmtMoney(row.net_payable_voucher)}</TableCell>
                  <TableCell
                    className={cn(
                      "text-right tabular-nums font-medium",
                      Number(row.net_paid_amount) < 0 && "text-destructive",
                    )}
                  >
                    {fmtMoney(row.net_paid_amount)}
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

      <PurchaseVoucherDrawer
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={() => void refetch()}
      />

      <ConfirmDialog
        open={!!deleteTarget}
        title="Delete purchase voucher?"
        description={`This removes ${deleteTarget?.voucher_no ?? "the voucher"} and its synced book entries.`}
        confirmText={mutating ? "Deleting…" : "Delete"}
        onConfirm={() => void confirmDelete()}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
