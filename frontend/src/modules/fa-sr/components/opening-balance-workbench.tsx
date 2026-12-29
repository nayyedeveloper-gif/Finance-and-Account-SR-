"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrOpeningBalances,
  useFaSrOpeningBalanceMutations,
  type OpeningBalanceFilters,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrLedgerBookType,
  FaSrOpeningBalance,
} from "@/modules/fa-sr/types";
import {
  OpeningBalanceDrawer,
  bookLabel,
  type OpeningBalanceDrawerRequest,
} from "@/modules/fa-sr/components/opening-balance-drawer";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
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
import { Eye, Loader2, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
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

const BOOK_FILTERS = [
  { value: "all", label: "All Books" },
  { value: "cash_book", label: "Cash Book" },
  { value: "director_office_book", label: "Director Office Book" },
];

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

export function OpeningBalanceWorkbench() {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [filters, setFilters] = useState<OpeningBalanceFilters>({});
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  const [searchText, setSearchText] = useState("");

  useLockedBranchFilters(setFilters);
  const [drawerReq, setDrawerReq] = useState<OpeningBalanceDrawerRequest | null>(
    null,
  );
  const { confirm, confirmDialog } = useConfirm();

  useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrOpeningBalances(filters);
  const { data: branches } = useFaSrBranches();
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");
  const { deleteEntry } = useFaSrOpeningBalanceMutations();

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

  const coaOptions = useMemo(
    () =>
      (coaRows ?? [])
        .filter((r) => r.account_id)
        .map((r) => ({
          value: r.account_id!,
          label: `${r.account_id} — ${r.account_name ?? ""}`,
          searchKeywords: `${r.account_id} ${r.account_name ?? ""}`,
        })),
    [coaRows],
  );

  const rows = data?.rows ?? [];
  const summary = data?.summary;

  const hasFilters = !!(
    searchText ||
    filters.branchId ||
    (filters.bookType && filters.bookType !== "all") ||
    filters.coaId ||
    filters.dateFrom ||
    filters.dateTo
  );

  const onDelete = async (r: FaSrOpeningBalance) => {
    if (
      !(await confirm({
        title: "Delete opening balance?",
        description: `${bookLabel(r.book_type)} · ${r.entry_date ?? ""} · ${formatMoney(
          (r.receipt_amount ?? 0) > 0 ? r.receipt_amount : r.payment_amount,
        )} Ks — this will change the books' opening balance.`,
        confirmText: "Delete",
        cancelText: "Cancel",
        variant: "destructive",
      }))
    )
      return;
    const res = await deleteEntry(r.id);
    if (res !== null) refetch();
  };

  const COLS = 11;

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Opening Balance"
        subtitle="Go-live starting balances for the cash books — rows here become the books' Opening Balance automatically"
        actions={
          <Button
            size="sm"
            onClick={() => setDrawerReq({ row: null, mode: "edit" })}
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            New Opening Balance
          </Button>
        }
      />

      <FilterBar>
        <FilterField label="Search" className="lg:col-span-3">
          <Input
            className={inputCls}
            placeholder="Description / COA / Bank / Remark"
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
        <FilterField label="Book" className="lg:col-span-2">
          <SearchableSelect
            value={filters.bookType ?? "all"}
            onChange={(v) =>
              setFilters((d) => ({
                ...d,
                bookType: v === "all" ? undefined : (v as FaSrLedgerBookType),
              }))
            }
            options={BOOK_FILTERS}
          />
        </FilterField>
        <FilterField label="COA" className="lg:col-span-2">
          <SearchableSelect
            value={filters.coaId ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, coaId: v || undefined }))}
            options={[{ value: "", label: "All" }, ...coaOptions]}
            placeholder="All"
            searchThreshold={6}
          />
        </FilterField>
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4 lg:col-span-3">
          <FilterField label="From">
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
          <FilterField label="To">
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

      <KpiGrid columns={4}>
        <KpiCard label="ENTRIES" value={String(data?.count ?? 0)} />
        <KpiCard
          label="TOTAL RECEIPT"
          value={formatMoney(summary?.total_receipt ?? 0)}
          unit="Ks"
          tone="emerald"
        />
        <KpiCard
          label="TOTAL PAYMENT"
          value={formatMoney(summary?.total_payment ?? 0)}
          unit="Ks"
          tone="rose"
        />
        <KpiCard
          label="NET OPENING"
          value={formatMoney(summary?.net ?? 0)}
          unit="Ks"
          tone="blue"
        />
      </KpiGrid>

      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <Th label="Branch" />
              <Th label="Book" />
              <Th label="Date" />
              <Th label="Description" />
              <Th label="COA" />
              <Th label="Method" />
              <Th label="Bank" />
              <Th label="Receipt" right />
              <Th label="Payment" right />
              <Th label="Remark" />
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
                  No opening balances yet — add your go-live starting balances here
                </TableCell>
              </TableRow>
            ) : (
              rows.map((r) => (
                <TableRow key={r.id} className="group">
                  <TableCell className="whitespace-nowrap text-sm">
                    {r.branch_name ?? "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    <span
                      className={cn(
                        "rounded-full px-2.5 py-0.5 text-xs font-medium",
                        r.book_type === "director_office_book"
                          ? "bg-purple-500/10 text-purple-600 dark:text-purple-400"
                          : "bg-blue-500/10 text-blue-600 dark:text-blue-400",
                      )}
                    >
                      {bookLabel(r.book_type)}
                    </span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {r.entry_date ?? "—"}
                  </TableCell>
                  <TableCell className="max-w-[220px]">
                    <TruncatedText className="text-sm">
                      {r.descriptions ?? "—"}
                    </TruncatedText>
                  </TableCell>
                  <TableCell className="max-w-[180px]">
                    <TruncatedText className="text-sm">
                      {[r.coa_id, r.coa_name].filter(Boolean).join(" — ") || "—"}
                    </TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {r.method ?? "—"}
                  </TableCell>
                  <TableCell className="max-w-[140px]">
                    <TruncatedText className="text-sm">
                      {[r.bank_code, r.bank_name].filter(Boolean).join(" — ") || "—"}
                    </TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium text-emerald-600 dark:text-emerald-400">
                    {(r.receipt_amount ?? 0) > 0 ? formatMoney(r.receipt_amount) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium text-rose-600 dark:text-rose-400">
                    {(r.payment_amount ?? 0) > 0 ? formatMoney(r.payment_amount) : "—"}
                  </TableCell>
                  <TableCell className="max-w-[160px]">
                    <TruncatedText className="text-sm">{r.remark ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="sticky right-0 bg-background">
                    <div className="flex items-center justify-center gap-1">
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="View"
                        onClick={() => setDrawerReq({ row: r, mode: "view" })}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                        title="Edit"
                        onClick={() => setDrawerReq({ row: r, mode: "edit" })}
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

      <OpeningBalanceDrawer
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={refetch}
      />
      {confirmDialog}
    </div>
  );
}
