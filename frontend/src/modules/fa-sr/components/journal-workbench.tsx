"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import {
  useFaSrBranches,
  useFaSrExport,
  useFaSrJournalMutations,
  useFaSrJournals,
  useFaSrJournalFileIo,
  type JournalFilters,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrJournalListRow,
} from "@/modules/fa-sr/types";
import {
  JournalDrawer,
  type JournalDrawerRequest,
} from "@/modules/fa-sr/components/journal-drawer";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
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
import {
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  ChevronsUpDown,
  Eye,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";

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

type JournalGroup = {
  journalId: string;
  jrNo: string;
  rows: FaSrJournalListRow[];
};

export function JournalWorkbench() {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [filters, setFilters] = useState<JournalFilters>({});
  const [searchText, setSearchText] = useState("");

  useEffect(() => {
    if (lockedBranchId) {
      setFilters((f) => ({ ...f, branchId: lockedBranchId }));
    }
  }, [lockedBranchId]);
  const [drawerReq, setDrawerReq] = useState<JournalDrawerRequest | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrJournals(filters);
  const { data: branches } = useFaSrBranches();
  const { deleteJournal } = useFaSrJournalMutations();
  const { exportFile, busy: exportBusy } = useFaSrExport();
  const { downloadTemplate, importFile, busy: ioBusy } = useFaSrJournalFileIo();

  const onExport = () =>
    void exportFile(
      "/fa-sr/journals/export",
      `Journal_${new Date().toISOString().slice(0, 10)}`,
      {
        search: filters.search,
        book_target: filters.bookTarget && filters.bookTarget !== "all" ? filters.bookTarget : undefined,
        branch_id: filters.branchId,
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

  const lineRows = data ?? [];

  // Flat line rows → per-JR-No groups (rows arrive journal-grouped already).
  const groups = useMemo<JournalGroup[]>(() => {
    const out: JournalGroup[] = [];
    for (const r of lineRows) {
      const last = out[out.length - 1];
      if (last && last.journalId === r.journal_id) {
        last.rows.push(r);
      } else {
        out.push({ journalId: r.journal_id, jrNo: r.jr_no, rows: [r] });
      }
    }
    return out;
  }, [lineRows]);

  // Grouped line sub-rows: expanded by default for multi-line journals;
  // explicit user choice wins over the default.
  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  const [dismissedIds, setDismissedIds] = useState<ReadonlySet<string>>(new Set());
  const expandable = (g: JournalGroup) => g.rows.length > 1;
  const isExpanded = (g: JournalGroup) => {
    if (g.rows.length <= 1) return false;
    if (expandedIds.has(g.journalId)) return true;
    if (dismissedIds.has(g.journalId)) return false;
    return true;
  };
  const toggleExpand = (g: JournalGroup) => {
    if (isExpanded(g)) {
      setExpandedIds((s) => { const n = new Set(s); n.delete(g.journalId); return n; });
      setDismissedIds((s) => new Set(s).add(g.journalId));
    } else {
      setDismissedIds((s) => { const n = new Set(s); n.delete(g.journalId); return n; });
      setExpandedIds((s) => new Set(s).add(g.journalId));
    }
  };
  const expandableIds = useMemo(
    () => new Set(groups.filter(expandable).map((g) => g.journalId)),
    [groups],
  );
  const anyCollapsed = groups.some((g) => expandableIds.has(g.journalId) && !isExpanded(g));
  const setAllExpanded = (open: boolean) => {
    setExpandedIds(open ? new Set(expandableIds) : new Set());
    setDismissedIds(open ? new Set() : new Set(expandableIds));
  };

  const hasFilters = !!(
    searchText ||
    filters.bookTarget ||
    filters.branchId ||
    filters.dateFrom ||
    filters.dateTo
  );
  const summary = useMemo(
    () => ({
      total_jr: groups.length,
      total_debit: lineRows.reduce((s, r) => s + (r.debit ?? 0), 0),
      total_credit: lineRows.reduce((s, r) => s + (r.credit ?? 0), 0),
    }),
    [groups, lineRows],
  );

  const onDelete = async (g: JournalGroup) => {
    if (!(await confirm({
      title: `Delete ${g.jrNo}?`,
      description: "Its Cash Book / Director Office Book entries will also be removed.",
      confirmText: "Delete",
      cancelText: "Cancel",
      variant: "destructive",
    }))) return;
    const res = await deleteJournal(g.journalId);
    if (res !== null) {
      refetch();
    }
  };

  const COLS = 13; // 12 Excel columns + Actions

  return (
    <div className="space-y-4 p-6">
      <PageHeader
        title="Journal"
        subtitle="Double-entry adjustments — posted to the Cash Book / Director Office Book"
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
              New Journal Entry
            </Button>
          </div>
        }
      />

      <FilterBar>
        <FilterField label="Search" className="lg:col-span-3">
          <Input
            className={inputCls}
            placeholder="JR No / Product Code / Description / COA"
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
        <div className="grid grid-cols-2 items-end gap-3 sm:grid-cols-4 lg:col-span-5">
          <FilterField label="From" className="sm:col-span-2">
            <Input
              type="date"
              className={cn(inputCls, "min-w-[140px]")}
              value={filters.dateFrom ?? ""}
              onChange={(e) => setFilters((d) => ({ ...d, dateFrom: e.target.value }))}
            />
          </FilterField>
          <div className="flex items-end gap-2 sm:col-span-2">
            <FilterField label="To" className="flex-1">
              <Input
                type="date"
                className={cn(inputCls, "min-w-[140px]")}
                value={filters.dateTo ?? ""}
                onChange={(e) => setFilters((d) => ({ ...d, dateTo: e.target.value }))}
              />
            </FilterField>
            {hasFilters ? (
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
            ) : null}
          </div>
        </div>
      </FilterBar>

      <KpiGrid columns={4}>
        <KpiCard label="TOTAL JR NO" value={String(summary.total_jr)} />
        <KpiCard label="DEBIT" value={formatMoney(summary.total_debit)} unit="Ks" tone="emerald" />
        <KpiCard label="CREDIT" value={formatMoney(summary.total_credit)} unit="Ks" tone="rose" />
        <KpiCard
          label="DIFFERENCE"
          value={formatMoney(Math.round((summary.total_debit - summary.total_credit) * 100) / 100)}
          unit="Ks"
          tone="blue"
        />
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
            {anyCollapsed ? "Expand All" : "Collapse All"}
          </Button>
        </div>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <Th label="Branch" />
              <Th label="Date" />
              <Th label="Book Type" />
              <Th label="JR No" />
              <Th label="Product Code/ Reference" />
              <Th label="Description" />
              <Th label="Debit" right />
              <Th label="Credit" right />
              <Th label="COA ID" />
              <Th label="COA Name" />
              <Th label="CF" center />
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
            ) : !groups.length ? (
              <TableRow>
                <TableCell colSpan={COLS} className="py-10 text-center text-muted-foreground">
                  No journal entries found
                </TableCell>
              </TableRow>
            ) : (
              groups.map((g) => {
                const open = isExpanded(g);
                const visibleRows = open ? g.rows : g.rows.slice(0, 1);
                return (
                  <Fragment key={g.journalId}>
                    {visibleRows.map((r, i) => {
                      const head = i === 0;
                      const sub = g.rows.length > 1 && i > 0;
                      return (
                        <TableRow
                          key={r.id}
                          className={cn(
                            "group",
                            sub &&
                              "border-b border-slate-200/60 bg-slate-50/70 hover:bg-slate-100/70 dark:border-slate-800/70 dark:bg-slate-900/50 dark:hover:bg-slate-800/50",
                          )}
                        >
                          <TableCell
                            className={cn(
                              "whitespace-nowrap text-sm",
                              sub && "border-l-2 border-blue-500/60",
                            )}
                          >
                            {head ? r.branch_name ?? "—" : ""}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">
                            {head ? r.date ?? "—" : ""}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">
                            {head ? r.book_type : ""}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">
                            {head ? (
                              <span className="inline-flex items-center gap-1">
                                {expandable(g) ? (
                                  <button
                                    type="button"
                                    className="rounded p-0.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                    title={open ? "Collapse lines" : "Expand lines"}
                                    onClick={() => toggleExpand(g)}
                                  >
                                    {open ? (
                                      <ChevronDown className="h-3.5 w-3.5" />
                                    ) : (
                                      <ChevronRight className="h-3.5 w-3.5" />
                                    )}
                                  </button>
                                ) : null}
                                <button
                                  type="button"
                                  className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                                  onClick={() => setDrawerReq({ id: g.journalId, mode: "view" })}
                                >
                                  {g.jrNo}
                                </button>
                                {expandable(g) ? (
                                  <span className="rounded-full bg-blue-500/10 px-1.5 py-px text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                                    {g.rows.length} {g.rows.length === 1 ? "line" : "lines"}
                                  </span>
                                ) : null}
                              </span>
                            ) : (
                              <span className="pl-4 text-xs text-slate-500 dark:text-slate-400">
                                ↳ Line {i + 1}
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">
                            {r.product_code_ref ?? "—"}
                          </TableCell>
                          <TableCell className="max-w-[200px]">
                            <TruncatedText className="text-sm">{r.description ?? "—"}</TruncatedText>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right text-sm font-medium text-emerald-600 dark:text-emerald-400">
                            {r.debit > 0 ? formatMoney(r.debit) : "—"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-right text-sm font-medium text-rose-600 dark:text-rose-400">
                            {r.credit > 0 ? formatMoney(r.credit) : "—"}
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">{r.coa_id ?? "—"}</TableCell>
                          <TableCell className="max-w-[180px]">
                            <TruncatedText className="text-sm">{r.coa_name ?? "—"}</TruncatedText>
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-center text-sm">
                            {r.cf ? (
                              <span className="rounded bg-blue-500/10 px-1.5 py-px text-[10px] font-semibold text-blue-600 dark:text-blue-400">
                                CF
                              </span>
                            ) : "—"}
                          </TableCell>
                          <TableCell className="max-w-[160px]">
                            <TruncatedText className="text-sm">{r.remark ?? "—"}</TruncatedText>
                          </TableCell>
                          <TableCell
                            className={cn(
                              "sticky right-0",
                              sub ? "bg-slate-50 dark:bg-slate-900" : "bg-background",
                            )}
                          >
                            {head ? (
                              <div className="flex items-center justify-center gap-1">
                                <button
                                  type="button"
                                  className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                  title="View"
                                  onClick={() => setDrawerReq({ id: g.journalId, mode: "view" })}
                                >
                                  <Eye className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                  title="Edit"
                                  onClick={() => setDrawerReq({ id: g.journalId, mode: "edit" })}
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                                  title="Delete"
                                  onClick={() => onDelete(g)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            ) : null}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </Fragment>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <JournalDrawer
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={refetch}
      />
      {confirmDialog}
    </div>
  );
}
