"use client";

import { useEffect, useRef, useState } from "react";
import {
  useFaSrPlatinumAdjustmentImportExport,
  useFaSrPlatinumAdjustmentMutations,
  useFaSrPlatinumAdjustments,
} from "@/modules/fa-sr/hooks";
import {
  type DraftRow,
  formatNum,
  fromApi,
} from "@/modules/fa-sr/components/platinum-adjustment-model";
import {
  PlatinumAdjustmentDrawer,
  type AdjustmentDrawerRequest,
} from "@/modules/fa-sr/components/platinum-adjustment-drawer";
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

const ITEM_CODE_HEAD =
  "!sticky !left-0 !top-0 !z-20 w-[12rem] min-w-[12rem] max-w-[12rem] !bg-slate-50 dark:!bg-slate-900 !border-r !border-slate-200 dark:!border-slate-700 text-center text-[11px] uppercase tracking-wide";
const ITEM_CODE_CELL =
  "!sticky !left-0 !z-10 !border-r !border-slate-200 dark:!border-slate-700 bg-card font-medium group-hover:bg-muted";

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
  fixed = false,
}: {
  value: number | null | undefined;
  money?: boolean;
  fixed?: boolean;
}) {
  const text =
    value == null || Number.isNaN(Number(value))
      ? ""
      : fixed
        ? Number(value).toLocaleString("en-US", {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
          })
        : formatNum(value, money);
  return (
    <div
      className={cn(
        "flex h-9 items-center justify-end rounded-md border border-transparent px-2 text-right text-sm tabular-nums",
        value != null && value < 0 && "text-destructive",
      )}
    >
      {text || <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function SignedNum({ value }: { value: number | null | undefined }) {
  const num = value == null || Number.isNaN(Number(value)) ? 0 : Number(value);
  const text = formatNum(num);
  return (
    <div
      className={cn(
        "flex h-9 items-center justify-end rounded-md border border-transparent px-2 text-right text-sm font-medium tabular-nums",
        num > 0 && "text-emerald-700 dark:text-emerald-400",
        num < 0 && "text-destructive",
        num === 0 && "text-muted-foreground",
      )}
    >
      {num > 0 ? `+${text}` : text}
    </div>
  );
}

const COL_COUNT = 10;

export function PlatinumAdjustmentWorkbench() {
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

  const { data, loading, initialLoading, refetch } = useFaSrPlatinumAdjustments({
    search,
  });
  const { deleteAdjustment, loading: mutating } =
    useFaSrPlatinumAdjustmentMutations();
  const {
    downloadTemplate,
    exportAdjustments,
    importAdjustments,
    busy: ioBusy,
  } = useFaSrPlatinumAdjustmentImportExport();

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

  const head = (label: string, className?: string) => (
    <TableHead
      className={cn(
        "min-w-[7rem] border-r text-center text-[11px] uppercase tracking-wide",
        className,
      )}
    >
      {trField(label.replace(/\n/g, " "))}
    </TableHead>
  );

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
        title={t("faSr.platinumAdjustmentTitle")}
        subtitle={t("faSr.platinumAdjustmentDesc")}
        actions={
          <>
            <ImportExportButtons
            disabled={mutating}
            busy={ioBusy}
            onDownloadTemplate={() => downloadTemplate()}
            onImportFile={onImportFile}
            onExport={() => exportAdjustments("xlsx", {})}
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
            id="pa-search"
            placeholder={t("faSr.adjSearchPh")}
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
          />
        </FilterField>
        <div className="flex items-center justify-between gap-3 sm:col-span-2 lg:col-span-12">
          <p className="text-xs text-muted-foreground">
            {loading && !rows.length
              ? t("common.loading")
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
        className="min-w-[72rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-18rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            {head("Adjustment Date", "whitespace-normal")}
            {head("Repair Invoice", "whitespace-normal")}
            <TableHead className={ITEM_CODE_HEAD}>{trField("Item Code")}</TableHead>
            {head("Branch")}
            {head("Item Category")}
            {head("Original Gram")}
            {head("Repair Finish Gram")}
            {head("Adjustment Gram")}
            {head("Remark", "min-w-[10rem]")}
            <TableHead className={ACTIONS_HEAD}>{t("common.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {initialLoading ? (
            <TableRow>
              <TableCell colSpan={COL_COUNT} className="py-16 text-center text-muted-foreground">
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                {t("common.loading")}
              </TableCell>
            </TableRow>
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={COL_COUNT} className="py-16 text-center text-muted-foreground">
                {t("common.noData")}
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
                <TableCell className={cn(ITEM_CODE_CELL, "min-w-[12rem] p-1.5")}>
                  <ReadonlyText value={row.item_code} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.inventory_branch} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.item_category} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.original_gram} fixed />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.finish_gram} fixed />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <SignedNum value={row.adj_gram} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.remark} />
                </TableCell>
                <TableCell className={ACTIONS_CELL}>
                  <div className="flex items-center justify-center gap-0.5">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      disabled={busy || !row.id}
                      onClick={() =>
                        row.id && setDrawerReq({ id: row.id, mode: "view" })
                      }
                      title={t("common.view")}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      disabled={busy || !row.id}
                      onClick={() =>
                        row.id && setDrawerReq({ id: row.id, mode: "edit" })
                      }
                      title={t("common.edit")}
                    >
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive"
                      disabled={busy || !row.id}
                      onClick={() => setDeleteTarget(row)}
                      title={t("common.delete")}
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

      <PlatinumAdjustmentDrawer
        request={drawerReq}
        onRequestClose={() => setDrawerReq(null)}
        onSaved={(id) => void handleSaved(id)}
      />
    </div>
  );
}
