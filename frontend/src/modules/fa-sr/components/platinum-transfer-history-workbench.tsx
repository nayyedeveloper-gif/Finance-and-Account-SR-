"use client";

import { useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { useFaSrBranches, useFaSrPlatinumStockTransfers } from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrPlatinumStockTransferItemStatus } from "@/modules/fa-sr/types";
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
import { trField, useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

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

export function PlatinumTransferHistoryWorkbench() {
  const { t } = useI18n();
  const { data: masterBranches } = useFaSrBranches();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [fromBranchKey, setFromBranchKey] = useState(ALL_BRANCHES);
  const [toBranchKey, setToBranchKey] = useState(ALL_BRANCHES);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [statusKey, setStatusKey] = useState(ALL_STATUSES);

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

  const activeFromBranch =
    fromBranchKey === ALL_BRANCHES ? "" : fromBranchKey.startsWith("name:") ? fromBranchKey.slice(5) : fromBranchKey;
  const activeToBranch =
    toBranchKey === ALL_BRANCHES ? "" : toBranchKey.startsWith("name:") ? toBranchKey.slice(5) : toBranchKey;
  const { data, initialLoading, loading, error } = useFaSrPlatinumStockTransfers({
    search: search || undefined,
    from_branch: activeFromBranch || undefined,
    to_branch: activeToBranch || undefined,
    from_date: fromDate || undefined,
    to_date: toDate || undefined,
  });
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
  const duplicateBranchNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of masterBranches ?? []) {
      const name = b.name.trim();
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([n]) => n));
  }, [masterBranches]);

  const branchLabel = (b: FaSrBranch): string =>
    duplicateBranchNames.has(b.name.trim()) && b.township?.trim()
      ? `${b.name} (${b.township})`
      : b.name;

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

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">{t("nav.faSrTransferHistory")}</p>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          {t("faSr.platinumStockTransferHistoryTitle")}
        </h1>
        <p className="text-sm text-muted-foreground">
          {t("faSr.platinumStockTransferHistoryDesc")}
        </p>
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
          <div className="space-y-1.5 sm:col-span-2 xl:col-span-1">
            <Label htmlFor="th-search">{t("common.search")}</Label>
            <Input
              id="th-search"
              placeholder={t("faSr.thSearchPh")}
              value={draftSearch}
              onChange={(e) => setDraftSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setSearch(draftSearch.trim());
              }}
              onBlur={() => setSearch(draftSearch.trim())}
            />
            <p className="text-xs text-muted-foreground">
              {loading && !rows.length
                ? t("faSr.searching")
                : t("faSr.filterFoundCount", { count: rows.length })}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="th-from-branch">{trField("From Branch")}</Label>
            <Select value={fromBranchKey} onValueChange={setFromBranchKey}>
              <SelectTrigger id="th-from-branch" className="w-full bg-background">
                <SelectValue placeholder={t("faSr.allBranches")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_BRANCHES}>{t("faSr.allBranches")}</SelectItem>
                {branchOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="th-to-branch">{trField("To Branch")}</Label>
            <Select value={toBranchKey} onValueChange={setToBranchKey}>
              <SelectTrigger id="th-to-branch" className="w-full bg-background">
                <SelectValue placeholder={t("faSr.allBranches")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_BRANCHES}>{t("faSr.allBranches")}</SelectItem>
                {branchOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="th-status">{trField("Item Status")}</Label>
            <Select value={statusKey} onValueChange={setStatusKey}>
              <SelectTrigger id="th-status" className="w-full bg-background">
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
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="th-from">{t("common.fromDate")}</Label>
            <Input
              id="th-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="th-to">{t("common.toDate")}</Label>
            <Input
              id="th-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
            />
          </div>
          <div className="flex items-end gap-2 pb-0.5 sm:col-span-2 xl:col-span-6">
            {DATE_PRESETS.map((preset) => (
              <button
                key={preset.key}
                type="button"
                onClick={() => applyDatePreset(preset.key)}
                className="rounded-full border border-border/80 bg-background px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              >
                {trField(preset.label)}
              </button>
            ))}
          </div>
        </div>
      </div>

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
              <TableHead className="text-xs uppercase tracking-wide">{trField("Date")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Item Code")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Transfer Route (From → To)")}</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">{trField("Qty")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Current Item Status")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Reference")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Notes")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialLoading ? (
              <TableRow>
                <TableCell colSpan={7} className="py-16 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  {t("common.loading")}
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="py-16 text-center text-muted-foreground">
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
                    <TableCell
                      className="max-w-[16rem] truncate"
                      title={row.notes ?? undefined}
                    >
                      {displayText(row.notes)}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
