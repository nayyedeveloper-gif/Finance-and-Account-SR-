"use client";

import { useEffect, useRef, useState } from "react";
import {
  useFaSrDiamondAdjustmentImportExport,
  useFaSrDiamondAdjustmentMutations,
  useFaSrDiamondAdjustments,
} from "@/modules/fa-sr/hooks";
import {
  type DraftRow,
  SUB_HEADERS,
  formatNum,
  fromApi,
} from "@/modules/fa-sr/components/diamond-adjustment-model";
import {
  DiamondAdjustmentDrawer,
  type AdjustmentDrawerRequest,
} from "@/modules/fa-sr/components/diamond-adjustment-drawer";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Eye, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { TruncatedText } from "@/components/ui/truncated-text";

// Identity columns keep fixed widths; only Item Code stays pinned while scrolling.
const ID_COL_HEAD = [
  "w-[7.5rem] min-w-[7.5rem] max-w-[7.5rem] whitespace-normal",
  "w-[8rem] min-w-[8rem] max-w-[8rem] whitespace-normal",
];
const ITEM_CODE_HEAD =
  "!sticky !left-0 !top-0 !z-20 w-[9rem] min-w-[9rem] max-w-[9rem] !bg-slate-50 dark:!bg-slate-900 !border-r !border-slate-200 dark:!border-slate-700 text-center text-xs uppercase tracking-wide";
const ITEM_CODE_CELL =
  "!sticky !left-0 !z-10 !border-r !border-slate-200 dark:!border-slate-700 bg-card font-medium group-hover:bg-muted";
const GROUP_TINT = {
  original: "!bg-slate-100 text-slate-700 dark:!bg-slate-800/60 dark:text-slate-300",
  finish: "!bg-indigo-50/70 text-indigo-700 dark:!bg-indigo-500/10 dark:text-indigo-300",
  adjustment: "!bg-emerald-50/70 text-emerald-700 dark:!bg-emerald-500/10 dark:text-emerald-300",
} as const;

const ACTIONS_COL_W = "w-[9.5rem] min-w-[9.5rem] max-w-[9.5rem]";
const ACTIONS_HEAD = cn(
  "border-l border-border bg-muted px-1 !text-center text-xs !normal-case tracking-wide",
  ACTIONS_COL_W,
);
const ACTIONS_CELL = cn("border-l border-border p-1.5", ACTIONS_COL_W);

function ReadonlyText({ value }: { value: string | null | undefined }) {
  const text = value?.trim();
  return (
    <div className="flex min-h-9 max-w-[14rem] items-center rounded-md border border-transparent px-2 text-sm">
      {text ? <TruncatedText>{text}</TruncatedText> : <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function ReadonlyNum({
  value,
  money = false,
}: {
  value: number | null | undefined;
  money?: boolean;
}) {
  const text = formatNum(value, money);
  return (
    <div
      className={cn(
        "flex h-9 items-center rounded-md border border-transparent px-2 text-right text-sm tabular-nums",
        value != null && value < 0 && "text-destructive",
      )}
    >
      {text || <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function SignedNum({
  value,
  money = false,
}: {
  value: number | null | undefined;
  money?: boolean;
}) {
  const num = value == null || Number.isNaN(Number(value)) ? 0 : Number(value);
  const text = formatNum(num, money);
  return (
    <div
      className={cn(
        "flex h-9 items-center rounded-md border border-transparent px-2 text-right text-sm font-medium tabular-nums",
        num > 0 && "text-emerald-700 dark:text-emerald-400",
        num < 0 && "text-destructive",
        num === 0 && "text-muted-foreground",
      )}
    >
      {num > 0 ? `+${text}` : text}
    </div>
  );
}

export function DiamondAdjustmentWorkbench() {
  const t = tStatic;
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);

  const filtersActive = draftSearch.trim() !== "";
  const resetFilters = () => {
    setDraftSearch("");
    setSearch("");
  };
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [drawerReq, setDrawerReq] = useState<AdjustmentDrawerRequest | null>(null);
  const [flashKey, setFlashKey] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DraftRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const hydrated = useRef(false);

  const { data, loading, initialLoading, refetch } = useFaSrDiamondAdjustments({
    search,
  });
  const { deleteAdjustment, loading: mutating } =
    useFaSrDiamondAdjustmentMutations();
  const {
    downloadTemplate,
    exportAdjustments,
    importAdjustments,
    busy: ioBusy,
  } = useFaSrDiamondAdjustmentImportExport();

  useEffect(() => {
    if (!data) return;
    setRows(data.map(fromApi));
    hydrated.current = true;
  }, [data]);

  const busy = mutating || ioBusy;

  const confirmDelete = async () => {
    if (!deleteTarget || deleteBusy) return;
    setDeleteBusy(true);
    try {
      if (deleteTarget.id) {
        const ok = await deleteAdjustment(deleteTarget.id);
        if (!ok) return;
      }
      setRows((prev) =>
        prev.filter((r) => r.clientKey !== deleteTarget.clientKey),
      );
      setDeleteTarget(null);
    } finally {
      setDeleteBusy(false);
    }
  };

  const onImportFile = async (file: File) => {
    const result = await importAdjustments(file);
    if (result) await refetch();
  };

  const handleSaved = async (id: string) => {
    await refetch();
    setFlashKey(id);
    window.setTimeout(() => setFlashKey(null), 1600);
  };

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("nav.faSrAdjustment")}
        title={t("faSr.diamondAdjustmentTitle")}
        subtitle={t("faSr.diamondAdjustmentDesc")}
        actions={
          <>
            <ImportExportButtons
            disabled={busy}
            busy={ioBusy}
            onDownloadTemplate={() => downloadTemplate()}
            onImportFile={onImportFile}
            onExport={() =>
              exportAdjustments("xlsx", search ? { search } : {})
            }
          />
          <Button
            onClick={() => setDrawerReq({ id: null, mode: "edit" })}
            disabled={busy}
          >
            <Plus className="mr-1 h-4 w-4" />
            {t("common.add")}
          </Button>
          </>
        }
      />

      <FilterBar>
        <FilterField label={t("common.search")}>
          <Input
            id="adj-search"
            placeholder={t("faSr.adjSearchPh")}
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
          />
        </FilterField>
        <div className="flex items-center justify-between gap-3 sm:col-span-2 lg:col-span-12">
          <p className="text-xs text-muted-foreground">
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
      </FilterBar>

      <Table
        className="min-w-[92rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-22rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead
              rowSpan={2}
              className={cn(ID_COL_HEAD[0], "border-r text-center text-xs uppercase tracking-wide")}
            >
              {trField("Adjustment Date")}
            </TableHead>
            <TableHead
              rowSpan={2}
              className={cn(ID_COL_HEAD[1], "border-r text-center text-xs uppercase tracking-wide")}
            >
              {trField("Repair Invoice")}
            </TableHead>
            <TableHead
              rowSpan={2}
              className={ITEM_CODE_HEAD}
            >
              {trField("Item Code")}
            </TableHead>
            <TableHead
              rowSpan={2}
              className="min-w-[7rem] border-r text-center text-xs uppercase tracking-wide"
            >
              {trField("Branch")}
            </TableHead>
            <TableHead
              rowSpan={2}
              className="min-w-[8rem] border-r text-center text-xs uppercase tracking-wide"
            >
              {trField("Item Category")}
            </TableHead>
            <TableHead
              colSpan={6}
              className={cn(
                "border-r text-center text-xs font-semibold uppercase tracking-wide",
                GROUP_TINT.original,
              )}
            >
              {trField("Original Information")}
            </TableHead>
            <TableHead
              colSpan={6}
              className={cn(
                "border-r text-center text-xs font-semibold uppercase tracking-wide",
                GROUP_TINT.finish,
              )}
            >
              {trField("Repair Finish Information")}
            </TableHead>
            <TableHead
              colSpan={6}
              className={cn(
                "border-r text-center text-xs font-semibold uppercase tracking-wide",
                GROUP_TINT.adjustment,
              )}
            >
              {trField("Adjustment")}
            </TableHead>
            <TableHead
              rowSpan={2}
              className="min-w-[10rem] border-r text-center align-middle text-xs uppercase tracking-wide"
            >
              {trField("Remark")}
            </TableHead>
            <TableHead
              rowSpan={2}
              className={cn(ACTIONS_HEAD, "align-middle")}
            >
              {t("common.actions")}
            </TableHead>
          </TableRow>
          <TableRow className="hover:bg-transparent">
            {SUB_HEADERS.map((label) => (
              <TableHead
                key={`orig-${label}`}
                className={cn(
                  "min-w-[6.5rem] border-r !top-9 text-center text-[11px] uppercase tracking-wide",
                  GROUP_TINT.original,
                )}
              >
                {trField(label.replace(/\n/g, " "))}
              </TableHead>
            ))}
            {SUB_HEADERS.map((label) => (
              <TableHead
                key={`finish-${label}`}
                className={cn(
                  "min-w-[6.5rem] border-r !top-9 text-center text-[11px] uppercase tracking-wide",
                  GROUP_TINT.finish,
                )}
              >
                {trField(label.replace(/\n/g, " "))}
              </TableHead>
            ))}
            {SUB_HEADERS.map((label) => (
              <TableHead
                key={`adj-${label}`}
                className={cn(
                  "min-w-[6.5rem] border-r !top-9 text-center text-[11px] uppercase tracking-wide",
                  GROUP_TINT.adjustment,
                )}
              >
                {trField(label.replace(/\n/g, " "))}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {initialLoading && !hydrated.current ? (
            <TableRow>
              <TableCell
                colSpan={25}
                className="py-16 text-center text-muted-foreground"
              >
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                {t("common.loading")}
              </TableCell>
            </TableRow>
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={25}
                className="py-16 text-center text-muted-foreground"
              >
                {t("common.noData")} — click Add to create an adjustment.
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => (
              <TableRow
                key={row.clientKey}
                className={cn("group transition-colors", flashKey === row.id && "bg-emerald-500/10")}
              >
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.adjustment_date} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.repair_invoice} />
                </TableCell>
                <TableCell className={ITEM_CODE_CELL}>
                  <ReadonlyText value={row.item_code} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.inventory_branch} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.item_category} />
                </TableCell>

                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.original_diamond_qty} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.original_gem_qty} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.original_diamond_carat} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.original_gem_carat} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.original_total_gram} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.original_amount} money />
                </TableCell>

                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.finish_diamond_qty} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.finish_gem_qty} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.finish_diamond_carat} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.finish_gem_carat} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.finish_total_gram} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.finish_amount} money />
                </TableCell>

                <TableCell className="border-r p-1.5">
                  <SignedNum value={row.adj_diamond_qty} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <SignedNum value={row.adj_gem_qty} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <SignedNum value={row.adj_diamond_carat} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <SignedNum value={row.adj_gem_carat} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <SignedNum value={row.adj_total_gram} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <SignedNum value={row.adj_amount} money />
                </TableCell>

                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.remark} />
                </TableCell>
                <TableCell className={cn(ACTIONS_CELL, "align-middle")}>
                  <div className="flex h-9 items-center justify-center gap-0.5">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      disabled={!row.id || busy}
                      title={t("common.view")}
                      onClick={() =>
                        row.id && setDrawerReq({ id: row.id, mode: "view" })
                      }
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      disabled={!row.id || busy}
                      title={t("common.edit")}
                      onClick={() =>
                        row.id && setDrawerReq({ id: row.id, mode: "edit" })
                      }
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive"
                      disabled={busy}
                      title={t("common.delete")}
                      onClick={() => setDeleteTarget(row)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        label={deleteTarget?.item_code}
        busy={deleteBusy}
        onConfirm={confirmDelete}
      />

      <DiamondAdjustmentDrawer
        request={drawerReq}
        onRequestClose={() => setDrawerReq(null)}
        onSaved={(id) => void handleSaved(id)}
      />
    </div>
  );
}
