"use client";

import { useMemo, useState } from "react";
import { Download, Loader2 } from "lucide-react";
import {
  useFaSrAccessoryTransfers,
  useFaSrBranches,
  useFaSrExport,
} from "@/modules/fa-sr/hooks";
import type { FaSrBranch } from "@/modules/fa-sr/types";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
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
import { DatePresetChips } from "@/modules/fa-sr/components/date-preset-chips";
import {
  rangeForPreset,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";
import {
  useInventoryBranchScope,
  useLockedBranchSelection,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { trField, tStatic } from "@/lib/i18n/i18n-store";

const ALL_BRANCHES = "__all__";
const branchLabel = (b: FaSrBranch): string => b.mtl_shop_no?.trim() || b.name;
const fmtQty = (n: number | null | undefined) =>
  n == null ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 4 });

export function AccessoriesTransferHistoryWorkbench() {
  const t = tStatic;
  const { lockedBranchId } = useInventoryBranchScope();
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState(lockedBranchId ?? "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  useLockedBranchSelection(setBranchId);

  const dateRangeError =
    dateFrom && dateTo && dateTo < dateFrom
      ? "To date cannot be earlier than From date."
      : null;

  const filters = {
    search: search.trim() || undefined,
    branchId: branchId || undefined,
    dateFrom: dateRangeError ? undefined : dateFrom || undefined,
    dateTo: dateRangeError ? undefined : dateTo || undefined,
  };
  const { data, initialLoading } = useFaSrAccessoryTransfers(dateRangeError ? {} : filters);
  const { data: branches } = useFaSrBranches();
  const { exportFile, busy } = useFaSrExport();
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

  return (
    <div className="space-y-5">
      <PageHeader
        title={trField("Accessories Transfer History")}
        subtitle={trField("Warehouse transfers from accessory GRNs and transfer documents.")}
        actions={
          <Button
            variant="outline"
            disabled={busy}
            onClick={() =>
              exportFile("/fa-sr/accessory-stock/transfers/export", "accessories-transfer-history", {
                search: filters.search,
                branch_id: filters.branchId,
                date_from: filters.dateFrom,
                date_to: filters.dateTo,
              })
            }
          >
            <Download className="mr-1 h-4 w-4" />
            {trField("Export")}
          </Button>
        }
      />
      <FilterBar>
        <FilterField label={t("common.search")} className="sm:col-span-2">
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={trField("Doc no / item / warehouse")} />
        </FilterField>
        <FilterField label={trField("Warehouse")}>
          <Select
            value={branchId || ALL_BRANCHES}
            onValueChange={(v) => setBranchId(v === ALL_BRANCHES ? "" : v)}
            disabled={!!lockedBranchId}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!lockedBranchId ? <SelectItem value={ALL_BRANCHES}>{trField("All warehouses")}</SelectItem> : null}
              {branchOptions.map((b) => (
                <SelectItem key={b.value} value={b.value}>
                  {b.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label={trField("From")}>
          <Input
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
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDatePreset(null);
              setDateTo(e.target.value);
            }}
          />
        </FilterField>
        <div className="sm:col-span-2 md:col-span-3 lg:col-span-12">
          <DatePresetChips
            datePreset={datePreset}
            onPreset={(key) => {
              const range = rangeForPreset(key);
              setDatePreset(key);
              setDateFrom(range.from);
              setDateTo(range.to);
            }}
          />
          {dateRangeError ? <p className="mt-2 text-xs text-destructive">{dateRangeError}</p> : null}
        </div>
      </FilterBar>
      <div className="overflow-x-auto rounded-xl border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Date</TableHead>
              <TableHead>Doc No</TableHead>
              <TableHead>From Warehouse</TableHead>
              <TableHead>To Warehouse</TableHead>
              <TableHead>Items</TableHead>
              <TableHead className="text-right">Quantity</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  {t("common.loading")}
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                  {trField("No transfers")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((doc) => (
                <TableRow key={doc.id}>
                  <TableCell>{doc.doc_date?.slice(0, 10)}</TableCell>
                  <TableCell className="font-medium">{doc.doc_no}</TableCell>
                  <TableCell>{doc.from_branch_name || "—"}</TableCell>
                  <TableCell>{doc.to_branch_name || "—"}</TableCell>
                  <TableCell className="max-w-[18rem]">
                    <TruncatedText>
                      {doc.lines.map((line) => `${line.item_code} × ${line.quantity}`).join(", ")}
                    </TruncatedText>
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {fmtQty(doc.lines.reduce((s, line) => s + Number(line.quantity), 0))}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
