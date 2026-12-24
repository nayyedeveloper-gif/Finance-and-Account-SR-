"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useFaSrBranches,
  useFaSrExport,
  useFaSrVoucherFileIo,
  useFaSrVoucherMutations,
  useFaSrVouchers,
  type VoucherFilters,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrVoucher,
  FaSrVoucherKind,
} from "@/modules/fa-sr/types";
import {
  printVoucher,
  VoucherDrawer,
  type VoucherDrawerRequest,
} from "@/modules/fa-sr/components/voucher-drawer";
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
  Eye,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
import { api } from "@/lib/api";
import { toast } from "sonner";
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

const PAID_BADGE: Record<string, string> = {
  Cash: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  Bank: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  Mixed: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
};

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

function kpiCard(
  label: string,
  value: string,
  tone?: "emerald" | "rose" | "blue",
  money = true,
) {
  return (
    <KpiCard label={label} value={value} unit={money ? "Ks" : undefined} tone={tone} />
  );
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

export function VoucherWorkbench({ kind }: { kind: FaSrVoucherKind }) {
  const t = tStatic;
  const isReceipt = kind === "receipt";
  const moduleName = isReceipt ? "Receipt Voucher" : "Payment Voucher";
  const partyCol = isReceipt ? "ငွေသွင်းသူအမည်" : "ငွေထုတ်သူအမည်";

  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [filters, setFilters] = useState<VoucherFilters>({});
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  const [searchText, setSearchText] = useState("");

  useLockedBranchFilters(setFilters);
  const [drawerReq, setDrawerReq] = useState<VoucherDrawerRequest | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  useEffect(() => {
    const t = setTimeout(
      () =>
        setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrVouchers(kind, filters);
  const { data: branches } = useFaSrBranches();
  const { deleteVoucher, bulkDelete } = useFaSrVoucherMutations(kind);
  const { exportFile, busy: exportBusy } = useFaSrExport();
  const { downloadTemplate, importFile, busy: ioBusy } =
    useFaSrVoucherFileIo(kind);

  const onExport = () =>
    void exportFile(
      `/fa-sr/${kind}-vouchers/export`,
      `${isReceipt ? "Receipt" : "Payment"}_Voucher_${new Date().toISOString().slice(0, 10)}`,
      {
        search: filters.search,
        book_target:
          filters.bookTarget && filters.bookTarget !== "all"
            ? filters.bookTarget
            : undefined,
        branch_id: filters.branchId,
        paid_type:
          filters.paidType && filters.paidType !== "all"
            ? filters.paidType
            : undefined,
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
    filters.bookTarget ||
    filters.branchId ||
    filters.paidType ||
    filters.dateFrom ||
    filters.dateTo
  );
  const summary = useMemo(
    () => ({
      total: rows.length,
      grand: rows.reduce((s, r) => s + r.grand_total_amount, 0),
      cash: rows.reduce((s, r) => s + r.cash_amount, 0),
      bank: rows.reduce((s, r) => s + r.bank_amount, 0),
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
    if (
      !(await confirm({
        title: `Delete ${selectedVisible.length} voucher(s)?`,
        description:
          "Their Cash Book / Director Office Book ledger entries will be removed.",
        confirmText: trField("Delete"),
        cancelText: trField("Cancel"),
        variant: "destructive",
      }))
    )
      return;
    setBulkBusy(true);
    try {
      await bulkDelete(selectedVisible);
      setSelectedIds(new Set());
      refetch();
    } finally {
      setBulkBusy(false);
    }
  };

  const [printBusy, setPrintBusy] = useState<string | null>(null);
  const onPrint = async (r: FaSrVoucher) => {
    if (printBusy) return;
    setPrintBusy(r.id);
    try {
      const res = await api.get<FaSrVoucher>(
        `/fa-sr/${kind}-vouchers/${r.id}`,
      );
      if (res.data) printVoucher(kind, res.data);
      else toast.error(trField("Could not load the voucher to print"));
    } catch {
      toast.error(trField("Could not load the voucher to print"));
    } finally {
      setPrintBusy(null);
    }
  };

  const onDelete = async (r: FaSrVoucher) => {
    if (
      !(await confirm({
        title: `Delete ${r.voucher_no}?`,
        description:
          "Its Cash Book / Director Office Book ledger entries will be removed.",
        confirmText: trField("Delete"),
        cancelText: trField("Cancel"),
        variant: "destructive",
      }))
    )
      return;
    const res = await deleteVoucher(r.id);
    if (res !== null) {
      refetch();
    }
  };

  const COLS = 10; // checkbox + 8 columns + Actions

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title={trField(moduleName)}
        subtitle={trField(
          isReceipt
            ? "Money received — posted to the Cash Book / Director Office Book"
            : "Money paid out — posted to the Cash Book / Director Office Book",
        )}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <ImportExportButtons
              busy={exportBusy || ioBusy}
              onDownloadTemplate={() => downloadTemplate()}
              onImportFile={async (file) => {
                if (await importFile(file)) await refetch();
              }}
              onExport={onExport}
            />
            <Button
              size="sm"
              onClick={() => setDrawerReq({ id: null, mode: "edit" })}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {trField(`New ${moduleName}`)}
            </Button>
          </div>
        }
      />

      <FilterBar>
        <FilterField label={trField("Search")} className="lg:col-span-3">
          <Input
            className={inputCls}
            placeholder={trField(
              "ပြေစာအမှတ် / ငွေသွင်းသူအမည် / Descriptions / Reference",
            )}
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </FilterField>
        <FilterField label={trField("Book Type")} className="lg:col-span-2">
          <SearchableSelect
            value={filters.bookTarget ?? ""}
            onChange={(v) =>
              setFilters((d) => ({ ...d, bookTarget: v || undefined }))
            }
            options={[
              { value: "cash_book", label: trField("Cash Book") },
              {
                value: "director_office_book",
                label: trField("Director Office Book"),
              },
            ]}
            placeholder={trField("All")}
            searchThreshold={99}
          />
        </FilterField>
        <FilterField label={trField("ဆိုင်အမှတ်")} className="lg:col-span-2">
          <SearchableSelect
            value={filters.branchId ?? ""}
            onChange={(v) =>
              setFilters((d) => ({ ...d, branchId: v || undefined }))
            }
            options={branchOptions}
            placeholder={trField("All")}
            searchThreshold={6}
            disabled={isBranchLocked}
          />
        </FilterField>
        <FilterField label={trField("Paid Type")} className="lg:col-span-2">
          <SearchableSelect
            value={filters.paidType ?? ""}
            onChange={(v) =>
              setFilters((d) => ({ ...d, paidType: v || undefined }))
            }
            options={[
              { value: "Cash", label: trField("Cash") },
              { value: "Bank", label: trField("Bank") },
            ]}
            placeholder={trField("All")}
            searchThreshold={99}
          />
        </FilterField>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4 lg:col-span-3">
          <FilterField label={trField("Date From")} className="sm:col-span-2">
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
            <FilterField label={trField("Date To")} className="flex-1">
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
              {trField("Reset")}
            </Button>
          </div>
        ) : null}
      </FilterBar>

      <KpiGrid columns={4}>
        {kpiCard(
          trField("TOTAL ပြေစာအမှတ်"),
          String(summary.total),
          undefined,
          false,
        )}
        {kpiCard(trField("GRAND TOTAL AMOUNT"), formatMoney(summary.grand))}
        {kpiCard(
          trField(isReceipt ? "CASH RECEIPT" : "CASH PAYMENT"),
          formatMoney(summary.cash),
          "emerald",
        )}
        {kpiCard(
          trField(isReceipt ? "BANK RECEIPT" : "BANK PAYMENT"),
          formatMoney(summary.bank),
          "blue",
        )}
      </KpiGrid>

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
              <Th label="ပြေစာအမှတ်" />
              <Th label="ရက်စွဲ" />
              <Th label="Book Type" />
              <Th label="ဆိုင်အမှတ်" />
              <Th label={partyCol} />
              <Th label="Descriptions" />
              <Th label="Paid Type" />
              <Th label="Grand Total Amount" right />
              <Th label="Actions" center sticky />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell
                  colSpan={COLS}
                  className="py-10 text-center text-muted-foreground"
                >
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : !rows.length ? (
              <TableRow>
                <TableCell
                  colSpan={COLS}
                  className="py-10 text-center text-muted-foreground"
                >
                  {trField("No vouchers found")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow
                  key={r.id}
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
                  <TableCell className="whitespace-nowrap text-sm">
                    <button
                      type="button"
                      className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                      onClick={() =>
                        setDrawerReq({ id: r.id, mode: "view" })
                      }
                    >
                      {r.voucher_no}
                    </button>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {r.voucher_date ?? "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {r.book_type}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {r.branch_label ?? "—"}
                  </TableCell>
                  <TableCell className="max-w-[160px]">
                    <TruncatedText className="text-sm">
                      {r.party_name ?? "—"}
                    </TruncatedText>
                  </TableCell>
                  <TableCell className="max-w-[220px]">
                    <TruncatedText className="text-sm">
                      {r.descriptions ?? "—"}
                    </TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap">
                    <Badge
                      className={cn(
                        "border-0",
                        PAID_BADGE[r.paid_type] ??
                          "bg-muted text-muted-foreground",
                      )}
                    >
                      {trField(r.paid_type)}
                    </Badge>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium">
                    {formatMoney(r.grand_total_amount)}
                  </TableCell>
                  <TableCell className="sticky right-0 bg-background">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title={trField("View")}
                        onClick={() =>
                          setDrawerReq({ id: r.id, mode: "view" })
                        }
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title={trField("Print Voucher")}
                        disabled={printBusy === r.id}
                        onClick={() => onPrint(r)}
                      >
                        {printBusy === r.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Printer className="h-3.5 w-3.5" />
                        )}
                      </button>
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title={trField("Edit")}
                        onClick={() =>
                          setDrawerReq({ id: r.id, mode: "edit" })
                        }
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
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

      <VoucherDrawer
        kind={kind}
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={refetch}
      />
      {confirmDialog}
    </div>
  );
}
