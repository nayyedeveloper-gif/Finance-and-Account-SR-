"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Eye, Loader2 } from "lucide-react";
import { useFaSrBranches, useFaSrPlatinumStockTransfers, useFaSrExport } from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrPlatinumStockTransfer, FaSrPlatinumStockTransferItemStatus } from "@/modules/fa-sr/types";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Input } from "@/components/ui/input";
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
import { TruncatedText } from "@/components/ui/truncated-text";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { InventoryBulkActionBar } from "@/modules/fa-sr/components/inventory-bulk-delete-dialog";
import { downloadCsv } from "@/lib/csv";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";

const ALL_BRANCHES = "__all__";
const ALL_STATUSES = "__all__";

const DATE_PRESETS = [
  { key: "today", label: "Today" },
  { key: "7d", label: "Last 7 Days" },
  { key: "month", label: "This Month" },
] as const;

type DatePresetKey = (typeof DATE_PRESETS)[number]["key"];

function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function displayText(value: string | number | null | undefined): string {
  if (value == null || value === "") return "—";
  return String(value);
}

const STATUS_META: Record<
  FaSrPlatinumStockTransferItemStatus,
  { label: string; badgeClass: string }
> = {
  in_stock: {
    label: "In stock",
    badgeClass: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  },
  sold_out: {
    label: "Sold out",
    badgeClass: "bg-destructive/15 text-destructive",
  },
  deleted: {
    label: "Deleted",
    badgeClass: "bg-muted text-muted-foreground",
  },
};

function statusOf(
  value: FaSrPlatinumStockTransferItemStatus | undefined,
): FaSrPlatinumStockTransferItemStatus {
  if (value === "in_stock" || value === "sold_out" || value === "deleted") {
    return value;
  }
  return "deleted";
}

type TransferDirection = "all" | "out" | "in";

export function PlatinumTransferHistoryWorkbench() {
  const t = tStatic;
  const { lockedBranchId, lockedBranchLabel, isBranchLocked } = useInventoryBranchScope();
  const { data: masterBranches } = useFaSrBranches();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);
  const [fromBranchKey, setFromBranchKey] = useState(ALL_BRANCHES);
  const [toBranchKey, setToBranchKey] = useState(ALL_BRANCHES);
  const [direction, setDirection] = useState<TransferDirection>("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [statusKey, setStatusKey] = useState(ALL_STATUSES);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [viewRow, setViewRow] = useState<FaSrPlatinumStockTransfer | null>(null);
  const headerCheckRef = useRef<HTMLInputElement>(null);

  const applyDatePreset = (key: DatePresetKey) => {
    const now = new Date();
    if (key === "today") {
      setFromDate(isoDate(now));
      setToDate(isoDate(now));
    } else if (key === "7d") {
      const start = new Date(now);
      start.setDate(start.getDate() - 6);
      setFromDate(isoDate(start));
      setToDate(isoDate(now));
    } else {
      setFromDate(isoDate(new Date(now.getFullYear(), now.getMonth(), 1)));
      setToDate(isoDate(now));
    }
  };

  const filtersActive =
    draftSearch.trim() !== "" ||
    fromBranchKey !== ALL_BRANCHES ||
    toBranchKey !== ALL_BRANCHES ||
    direction !== "all" ||
    fromDate !== "" ||
    toDate !== "" ||
    statusKey !== ALL_STATUSES;

  const resetFilters = () => {
    setDraftSearch("");
    setSearch("");
    setFromBranchKey(ALL_BRANCHES);
    setToBranchKey(ALL_BRANCHES);
    setDirection("all");
    setFromDate("");
    setToDate("");
    setStatusKey(ALL_STATUSES);
  };

  const activeFromBranch =
    !isBranchLocked && fromBranchKey !== ALL_BRANCHES
      ? fromBranchKey.startsWith("name:")
        ? fromBranchKey.slice(5)
        : fromBranchKey
      : "";
  const activeToBranch =
    !isBranchLocked && toBranchKey !== ALL_BRANCHES
      ? toBranchKey.startsWith("name:")
        ? toBranchKey.slice(5)
        : toBranchKey
      : "";

  const scopedBranchParams = useMemo(() => {
    if (!isBranchLocked || !lockedBranchId) return null;
    if (direction === "out") {
      return { from_branch: lockedBranchId, direction: "out" as const };
    }
    if (direction === "in") {
      return { to_branch: lockedBranchId, direction: "in" as const };
    }
    return { branch: lockedBranchId, direction: "all" as const };
  }, [isBranchLocked, lockedBranchId, direction]);

  const transferListParams = useMemo(
    () =>
      scopedBranchParams
        ? {
            search: search || undefined,
            ...scopedBranchParams,
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
          }
        : {
            search: search || undefined,
            from_branch: activeFromBranch || undefined,
            to_branch: activeToBranch || undefined,
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
          },
    [scopedBranchParams, search, activeFromBranch, activeToBranch, fromDate, toDate],
  );

  const { data, initialLoading, loading, error } =
    useFaSrPlatinumStockTransfers(transferListParams);
  const { exportFile, busy: exportBusy } = useFaSrExport();
  const onExport = () =>
    void exportFile(
      "/fa-sr/platinum-stock-transfers/export",
      `Transfer_History_${isoDate(new Date())}`,
      scopedBranchParams
        ? {
            search: search || undefined,
            ...scopedBranchParams,
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
            status: statusKey === ALL_STATUSES ? undefined : statusKey,
          }
        : {
            search: search || undefined,
            from_branch: activeFromBranch || undefined,
            to_branch: activeToBranch || undefined,
            from_date: fromDate || undefined,
            to_date: toDate || undefined,
            status: statusKey === ALL_STATUSES ? undefined : statusKey,
          },
    );
  const allRows = useMemo(() => data ?? [], [data]);
  const rows = useMemo(
    () =>
      statusKey === ALL_STATUSES
        ? allRows
        : allRows.filter((row) => statusOf(row.item_status) === statusKey),
    [allRows, statusKey],
  );

  // Branch names may repeat (e.g. two ဆိုင်အမှတ်-၇ shops) — suffix township when needed.
  const branchById = useMemo(
    () => new Map((masterBranches ?? []).map((b) => [b.id, b])),
    [masterBranches],
  );
  const branchLabel = (b: FaSrBranch): string => b.mtl_shop_no?.trim() || b.name;

  const scopeLabel = useMemo(() => {
    if (!lockedBranchId) return "";
    if (lockedBranchLabel?.trim()) return lockedBranchLabel.trim();
    const linked = branchById.get(lockedBranchId);
    return linked ? branchLabel(linked) : lockedBranchId;
  }, [lockedBranchId, lockedBranchLabel, branchById]);

  const displayBranch = (id: string | null | undefined, fallback: string | null | undefined): string | null => {
    const linked = id ? branchById.get(id) : undefined;
    return linked ? branchLabel(linked) : fallback ?? null;
  };

  // Options are keyed by branch id so duplicate names (two ဆိုင်အမှတ်-၇ shops) stay distinct.
  // Row-only legacy names that no longer exist in the master list are offered as name filters.
  const branchOptions = useMemo(() => {
    const options: { value: string; label: string }[] = [];
    const knownNames = new Set<string>();
    for (const b of masterBranches ?? []) {
      options.push({ value: b.id, label: branchLabel(b) });
      knownNames.add(b.name.trim());
    }
    const legacyNames = new Set<string>();
    for (const row of allRows) {
      for (const v of [row.from_branch, row.to_branch]) {
        const name = v?.trim();
        if (name && !knownNames.has(name)) {
          legacyNames.add(name);
        }
      }
    }
    for (const name of legacyNames) {
      options.push({ value: `name:${name}`, label: name });
    }
    return options.sort((a, b) => a.label.localeCompare(b.label));
  }, [masterBranches, allRows]);

  const scopedBranchOptions = useScopedBranchOptions(branchOptions);

  // Bulk selection — read-only actions only (view / export); history stays intact.
  const selectableGroups = useMemo(
    () => new Set(rows.map((r) => r.transfer_group)),
    [rows],
  );
  const selectedVisible = useMemo(
    () => [...selectedIds].filter((id) => selectableGroups.has(id)),
    [selectedIds, selectableGroups],
  );
  const allVisibleSelected =
    selectableGroups.size > 0 && selectedVisible.length === selectableGroups.size;

  useEffect(() => {
    if (headerCheckRef.current) {
      headerCheckRef.current.indeterminate = selectedVisible.length > 0 && !allVisibleSelected;
    }
  }, [selectedVisible.length, allVisibleSelected]);

  useEffect(() => {
    setSelectedIds((prev) => {
      const keep = new Set([...prev].filter((id) => selectableGroups.has(id)));
      return keep.size === prev.size ? prev : keep;
    });
  }, [selectableGroups]);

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
      for (const id of selectableGroups) {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const exportSelected = () => {
    const picked = rows.filter((r) => selectedIds.has(r.transfer_group));
    if (!picked.length) return;
    downloadCsv(
      "platinum-stock-transfers.csv",
      ["Date", "Item Code", "From Branch", "To Branch", "Qty", "Item Status", "Reference", "Notes"],
      picked.map((r) => [
        r.movement_date,
        r.item_code,
        displayBranch(r.from_branch_id, r.from_branch),
        displayBranch(r.to_branch_id, r.to_branch),
        r.quantity,
        statusOf(r.item_status),
        r.reference_no,
        r.notes,
      ]),
    );
    toast.success(t("faSr.exportedRows", { count: picked.length }));
  };

  return (
    <div className="space-y-6">
<PageHeader
        eyebrow={t("nav.faSrTransferHistory")}
        title={t("faSr.platinumStockTransferHistoryTitle")}
        subtitle={t("faSr.platinumStockTransferHistoryDesc")}
        badge={
          isBranchLocked ? (
            <span className="inline-flex max-w-full truncate rounded-md border border-border/80 bg-muted/50 px-2.5 py-1 text-xs font-medium text-foreground">
              {trField("Branch")}: {scopeLabel || lockedBranchId}
            </span>
          ) : null
        }
        actions={
          <Button
            variant="outline"
            size="sm"
            className="whitespace-nowrap"
            disabled={exportBusy}
            onClick={onExport}
          >
            <Download className="mr-1.5 h-4 w-4" />
            {t("faSr.exportExcel")}
          </Button>
        }
      />

      <FilterBar>
        <FilterField
          label={t("common.search")}
          className="[&_input]:!h-10 [&_button]:!h-10"
        >
          <Input
            id="th-search"
            className="h-10"
            placeholder={t("faSr.thSearchPh")}
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
          />
        </FilterField>
        {isBranchLocked ? (
          <FilterField
            label={trField("Direction")}
            className="[&_input]:!h-10 [&_button]:!h-10"
          >
            <Select
              value={direction}
              onValueChange={(v) => setDirection(v as TransferDirection)}
            >
              <SelectTrigger id="th-direction" className="h-10 w-full bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{trField("All (In & Out)")}</SelectItem>
                <SelectItem value="out">{trField("Outgoing")}</SelectItem>
                <SelectItem value="in">{trField("Incoming")}</SelectItem>
              </SelectContent>
            </Select>
          </FilterField>
        ) : (
          <>
            <FilterField
              label={trField("From Branch")}
              className="[&_input]:!h-10 [&_button]:!h-10"
            >
              <Select value={fromBranchKey} onValueChange={setFromBranchKey}>
                <SelectTrigger id="th-from-branch" className="h-10 w-full bg-background">
                  <SelectValue placeholder={t("faSr.allBranches")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_BRANCHES}>{t("faSr.allBranches")}</SelectItem>
                  {scopedBranchOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
            <FilterField
              label={trField("To Branch")}
              className="[&_input]:!h-10 [&_button]:!h-10"
            >
              <Select value={toBranchKey} onValueChange={setToBranchKey}>
                <SelectTrigger id="th-to-branch" className="h-10 w-full bg-background">
                  <SelectValue placeholder={t("faSr.allBranches")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL_BRANCHES}>{t("faSr.allBranches")}</SelectItem>
                  {scopedBranchOptions.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
          </>
        )}
        <FilterField
          label={trField("Item Status")}
          className="[&_input]:!h-10 [&_button]:!h-10"
        >
          <Select value={statusKey} onValueChange={setStatusKey}>
            <SelectTrigger id="th-status" className="h-10 w-full bg-background">
              <SelectValue placeholder={t("faSr.allStatuses")} />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={ALL_STATUSES}>{t("faSr.allStatuses")}</SelectItem>
              {(Object.keys(STATUS_META) as FaSrPlatinumStockTransferItemStatus[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {trField(STATUS_META[key].label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>

        <div className="flex flex-wrap items-end justify-between gap-3 border-t border-slate-200/70 pt-3 dark:border-slate-800/70">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex min-w-0 flex-col gap-1.5">
              <label
                htmlFor="th-from"
                className="block whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                {t("common.fromDate")}
              </label>
              <Input
                id="th-from"
                type="date"
                className="h-9 w-[155px]"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="flex min-w-0 flex-col gap-1.5">
              <label
                htmlFor="th-to"
                className="block whitespace-nowrap text-[11px] font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-400"
              >
                {t("common.toDate")}
              </label>
              <Input
                id="th-to"
                type="date"
                className="h-9 w-[155px]"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
            {DATE_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => applyDatePreset(preset.key)}
                className="inline-flex h-9 items-center rounded-full border border-border/80 bg-background px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                {trField(preset.label)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 self-center">
            <p className="whitespace-nowrap text-xs text-slate-500 dark:text-slate-400">
              {loading && !rows.length
                ? t("faSr.searching")
                : t("faSr.filterFoundCount", { count: rows.length })}
            </p>
            {filtersActive ? (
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
      </FilterBar>

      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}

      <div className="flex flex-wrap items-center justify-end gap-2 text-xs text-muted-foreground">
        {(Object.keys(STATUS_META) as FaSrPlatinumStockTransferItemStatus[]).map((key) => (
          <span
            key={key}
            className={cn(
              "inline-flex rounded-full px-2 py-0.5 font-medium",
              STATUS_META[key].badgeClass,
            )}
          >
            {trField(STATUS_META[key].label)}
          </span>
        ))}
      </div>

      <div className="overflow-hidden rounded-xl border border-border/80">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-10">
                <input
                  ref={headerCheckRef}
                  type="checkbox"
                  className="h-4 w-4 cursor-pointer accent-slate-600"
                  checked={allVisibleSelected}
                  disabled={selectableGroups.size === 0}
                  onChange={toggleAllVisible}
                  title={t("faSr.selectAllRows")}
                />
              </TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Date")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Item Code")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Transfer Route (From → To)")}</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">{trField("Qty")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Current Item Status")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Reference")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Notes")}</TableHead>
              <TableHead className="w-16 text-right text-xs uppercase tracking-wide">{t("common.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialLoading ? (
              <TableRow>
                <TableCell colSpan={9} className="py-16 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  {t("common.loading")}
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={9} className="py-16 text-center text-muted-foreground">
                  {t("common.noData")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => {
                const status = statusOf(row.item_status);
                const meta = STATUS_META[status];
                const toBranch = displayBranch(row.to_branch_id, row.to_branch);
                return (
                  <TableRow key={row.transfer_group}>
                    <TableCell className="w-10">
                      <input
                        type="checkbox"
                        className="h-4 w-4 cursor-pointer accent-slate-600"
                        checked={selectedIds.has(row.transfer_group)}
                        onChange={() => toggleRowSelected(row.transfer_group)}
                        title={t("faSr.selectRow")}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {displayText(row.movement_date)}
                    </TableCell>
                    <TableCell className="font-medium">
                      {displayText(row.item_code)}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">
                      {displayText(displayBranch(row.from_branch_id, row.from_branch))}
                      <span className="mx-1.5 text-muted-foreground">→</span>
                      {displayText(toBranch)}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {displayText(row.quantity)}
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          "inline-flex rounded-full px-2 py-0.5 text-xs font-medium",
                          meta.badgeClass,
                        )}
                      >
                        {status === "in_stock" && toBranch
                          ? t("faSr.statusAtBranch", { label: trField(meta.label), branch: toBranch })
                          : meta.label}
                      </span>
                    </TableCell>
                    <TableCell>{displayText(row.reference_no)}</TableCell>
                    <TableCell className="max-w-[16rem]">
                      <TruncatedText>{displayText(row.notes)}</TruncatedText>
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8"
                        onClick={() => setViewRow(row)}
                        title={t("common.view")}
                      >
                        <Eye className="h-4 w-4" />
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <InventoryBulkActionBar
        count={selectedVisible.length}
        onClear={() => setSelectedIds(new Set())}
        onExport={exportSelected}
      />

      <Dialog open={!!viewRow} onOpenChange={(o) => { if (!o) setViewRow(null); }}>
        <DialogContent className="sm:max-w-md" showCloseButton>
          <DialogHeader>
            <DialogTitle>
              {t("faSr.transferDetailTitle")}{viewRow?.item_code ? ` — ${viewRow.item_code}` : ""}
            </DialogTitle>
          </DialogHeader>
          {viewRow ? (
            <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Date")}</dt>
                <dd className="font-medium">{displayText(viewRow.movement_date)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Item Code")}</dt>
                <dd className="font-medium">{displayText(viewRow.item_code)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("From Branch")}</dt>
                <dd className="font-medium">{displayText(displayBranch(viewRow.from_branch_id, viewRow.from_branch))}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("To Branch")}</dt>
                <dd className="font-medium">{displayText(displayBranch(viewRow.to_branch_id, viewRow.to_branch))}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Qty")}</dt>
                <dd className="font-medium tabular-nums">{displayText(viewRow.quantity)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Current Item Status")}</dt>
                <dd>
                  <span className={cn("inline-flex rounded-full px-2 py-0.5 text-xs font-medium", STATUS_META[statusOf(viewRow.item_status)].badgeClass)}>
                    {trField(STATUS_META[statusOf(viewRow.item_status)].label)}
                  </span>
                </dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Reference")}</dt>
                <dd className="font-medium">{displayText(viewRow.reference_no)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">{trField("Notes")}</dt>
                <dd className="font-medium">{displayText(viewRow.notes)}</dd>
              </div>
            </dl>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setViewRow(null)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
