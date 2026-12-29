"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  useFaSrBranches,
  useFaSrOpeningBalances,
  useFaSrOpeningBalanceImportExport,
  useFaSrOpeningBalanceMutations,
  type OpeningBalanceFilters,
} from "@/modules/fa-sr/hooks";
import type { FaSrOpeningBalance } from "@/modules/fa-sr/types";
import {
  OpeningBalanceDrawer,
  bookLabel,
  openingAmount,
  sideLabel,
  type OpeningBalanceDrawerRequest,
} from "@/modules/fa-sr/components/opening-balance-drawer";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import {
  OpeningTh,
  openingBranchLabel,
  openingInputCls,
} from "@/modules/fa-sr/components/opening-setup-shared";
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
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ArrowLeft, Eye, Loader2, Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useLockedBranchFilters,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { OpeningStockPanel } from "@/modules/fa-sr/components/opening-stock-panel";
import { OpeningAdvancePanel } from "@/modules/fa-sr/components/opening-advance-panel";
import { OpeningSaleAdvancePanel } from "@/modules/fa-sr/components/opening-sale-advance-panel";

type OpeningTab = "cash" | "stock" | "advance" | "sale";

type OpeningCashIo = {
  downloadTemplate: () => void;
  importRows: (file: File) => Promise<void>;
  exportRows: () => void;
};

const ADD_LABEL: Record<OpeningTab, string> = {
  cash: "Add Opening Balance",
  stock: "Add Stock Opening",
  advance: "Add Advance Opening",
  sale: "Add Sale Advance Opening",
};

export function OpeningBalanceWorkbench() {
  const [tab, setTab] = useState<OpeningTab>("cash");
  const [ioBusy, setIoBusy] = useState(false);
  const cashIoRef = useRef<OpeningCashIo | null>(null);
  const addHandlers = useRef<Partial<Record<OpeningTab, () => void>>>({});

  const onCashIoReady = useCallback((io: OpeningCashIo) => {
    cashIoRef.current = io;
  }, []);

  const registerAdd = useCallback((key: OpeningTab, open: () => void) => {
    addHandlers.current[key] = open;
  }, []);

  const onTabChange = (value: string | number | null) => {
    if (value === "cash" || value === "stock" || value === "advance" || value === "sale") {
      setTab(value);
    }
  };

  return (
    <div className="space-y-4 p-6">
      <Link
        href="/dashboard/fa-sr/master"
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Master Data
      </Link>
      <PageHeader
        title="Opening Balance"
        subtitle="Go-live starting balances"
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            {tab === "cash" ? (
              <ImportExportButtons
                disabled={ioBusy}
                busy={ioBusy}
                onDownloadTemplate={() => cashIoRef.current?.downloadTemplate()}
                onImportFile={async (file) => {
                  await cashIoRef.current?.importRows(file);
                }}
                onExport={() => cashIoRef.current?.exportRows()}
              />
            ) : null}
            <Button size="sm" onClick={() => addHandlers.current[tab]?.()}>
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {ADD_LABEL[tab]}
            </Button>
          </div>
        }
      />
      <Tabs value={tab} onValueChange={onTabChange}>
        <TabsList className="h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="cash">Cash</TabsTrigger>
          <TabsTrigger value="stock">Stock</TabsTrigger>
          <TabsTrigger value="advance">Advance Payment</TabsTrigger>
          <TabsTrigger value="sale">Sale Advance</TabsTrigger>
        </TabsList>
        <TabsContent value="cash" className="pt-2">
          <OpeningCashPanel
            onAddReady={(open) => registerAdd("cash", open)}
            onIoReady={onCashIoReady}
            onIoBusy={setIoBusy}
          />
        </TabsContent>
        <TabsContent value="stock" className="pt-2">
          <OpeningStockPanel onAddReady={(open) => registerAdd("stock", open)} />
        </TabsContent>
        <TabsContent value="advance" className="pt-2">
          <OpeningAdvancePanel onAddReady={(open) => registerAdd("advance", open)} />
        </TabsContent>
        <TabsContent value="sale" className="pt-2">
          <OpeningSaleAdvancePanel onAddReady={(open) => registerAdd("sale", open)} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function OpeningCashPanel({
  onAddReady,
  onIoReady,
  onIoBusy,
}: {
  onAddReady: (open: () => void) => void;
  onIoReady: (io: OpeningCashIo) => void;
  onIoBusy: (busy: boolean) => void;
}) {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [filters, setFilters] = useState<OpeningBalanceFilters>({});
  const [searchText, setSearchText] = useState("");

  useLockedBranchFilters(setFilters);
  const [drawerReq, setDrawerReq] = useState<OpeningBalanceDrawerRequest | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  useEffect(() => {
    onAddReady(() => setDrawerReq({ row: null, mode: "edit" }));
  }, [onAddReady]);

  useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrOpeningBalances(filters);
  const { data: branches } = useFaSrBranches();
  const { deleteEntry } = useFaSrOpeningBalanceMutations();
  const { downloadTemplate, exportRows, importRows, busy: ioBusy } =
    useFaSrOpeningBalanceImportExport();

  useEffect(() => {
    onIoBusy(ioBusy);
  }, [ioBusy, onIoBusy]);

  useEffect(() => {
    onIoReady({
      downloadTemplate: () => {
        void downloadTemplate();
      },
      importRows: async (file) => {
        const result = await importRows(file);
        if (result) await refetch();
      },
      exportRows: () => {
        void exportRows(filters);
      },
    });
  }, [downloadTemplate, exportRows, filters, importRows, onIoReady, refetch]);

  const branchOptions = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? []).map((b) => ({
          value: b.id,
          label: openingBranchLabel(b),
          searchKeywords: `${b.name} ${b.code ?? ""}`,
        })),
      [branches],
    ),
  );

  const rows = data?.rows ?? [];
  const summary = data?.summary;
  const hasFilters = !!(searchText || filters.branchId);

  const onDelete = async (r: FaSrOpeningBalance) => {
    if (
      !(await confirm({
        title: "Delete opening balance?",
        description: `${bookLabel(r.book_type)} · ${r.entry_date ?? ""} · ${formatMoney(
          openingAmount(r),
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

  const COLS = 8;

  return (
    <div className="space-y-4">
      <FilterBar>
        <FilterField label="Search">
          <Input
            className={openingInputCls}
            placeholder="Account / Remark"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </FilterField>
        <FilterField label="Branch">
          <SearchableSelect
            value={filters.branchId ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, branchId: v || undefined }))}
            options={branchOptions}
            placeholder="All"
            searchThreshold={6}
            disabled={isBranchLocked}
          />
        </FilterField>
        {hasFilters ? (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="outline"
              className="h-9 shrink-0"
              onClick={() => {
                setSearchText("");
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
              <OpeningTh label="Book Type" />
              <OpeningTh label="Account Name" />
              <OpeningTh label="Side" />
              <OpeningTh label="Opening Date" />
              <OpeningTh label="Opening Amount" right />
              <OpeningTh label="Remarks" />
              <OpeningTh label="Branch" />
              <OpeningTh label="Actions" center sticky />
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
                  <TableCell className="max-w-[200px]">
                    <TruncatedText className="text-sm">
                      {r.coa_name || r.coa_id || "—"}
                    </TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {sideLabel(r)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {r.entry_date ?? "—"}
                  </TableCell>
                  <TableCell
                    className={cn(
                      "whitespace-nowrap text-right text-sm font-medium",
                      sideLabel(r) === "Payment"
                        ? "text-rose-600 dark:text-rose-400"
                        : "text-emerald-600 dark:text-emerald-400",
                    )}
                  >
                    {formatMoney(openingAmount(r) ?? 0)}
                  </TableCell>
                  <TableCell className="max-w-[180px]">
                    <TruncatedText className="text-sm">{r.remark ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {r.branch_name ?? "—"}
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
