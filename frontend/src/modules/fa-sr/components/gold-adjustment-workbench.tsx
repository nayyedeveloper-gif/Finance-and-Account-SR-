"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  useFaSrGoldAdjustmentImportExport,
  useFaSrGoldAdjustmentMutations,
  useFaSrGoldAdjustments,
} from "@/modules/fa-sr/hooks";
import {
  type DraftRow,
  adjustmentDetailPath,
  formatNum,
  fromApi,
} from "@/modules/fa-sr/components/gold-adjustment-model";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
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
import { useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

const ACTIONS_COL_W = "w-[9.5rem] min-w-[9.5rem] max-w-[9.5rem]";
const ACTIONS_STICKY_HEAD = cn(
  "!sticky !right-0 !top-0 !z-[50] border-l border-border bg-muted px-1 !text-center text-xs !normal-case tracking-wide backdrop-blur-sm",
  "shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.65)]",
  ACTIONS_COL_W,
);
const ACTIONS_STICKY_CELL = cn(
  "!sticky !right-0 !z-[20] border-l border-border bg-background p-1.5 backdrop-blur-sm",
  "shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.65)] group-hover:bg-muted hover:bg-muted",
  ACTIONS_COL_W,
);

function ReadonlyText({ value }: { value: string | null | undefined }) {
  const text = value?.trim();
  return (
    <div className="flex min-h-9 items-center rounded-md border border-transparent px-2 text-sm">
      {text ? text : <span className="text-muted-foreground">—</span>}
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
        "flex h-9 items-center justify-end rounded-md border border-transparent px-2 text-right text-sm tabular-nums",
        value != null && value < 0 && "text-destructive",
      )}
    >
      {text || <span className="text-muted-foreground">—</span>}
    </div>
  );
}

const COL_COUNT = 18;

export function GoldAdjustmentWorkbench() {
  const { t } = useI18n();
  const router = useRouter();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [deleteTarget, setDeleteTarget] = useState<DraftRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const hydrated = useRef(false);

  const { data, loading, initialLoading, refetch } = useFaSrGoldAdjustments({
    search,
  });
  const { deleteAdjustment, loading: mutating } =
    useFaSrGoldAdjustmentMutations();
  const {
    downloadTemplate,
    exportAdjustments,
    importAdjustments,
    busy: ioBusy,
  } = useFaSrGoldAdjustmentImportExport();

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
      {label}
    </TableHead>
  );

  const onImportFile = async (file: File) => {
    const result = await importAdjustments(file);
    if (result) await refetch();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{t("faSr.stockInventory")}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("faSr.goldAdjustmentTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("faSr.goldAdjustmentDesc")}</p>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <ImportExportButtons
            disabled={mutating}
            busy={ioBusy}
            onDownloadTemplate={() => downloadTemplate()}
            onImportFile={onImportFile}
            onExport={() => exportAdjustments("xlsx", {})}
          />
          <Button
            onClick={() => router.push(adjustmentDetailPath("new", "edit"))}
            disabled={busy}
          >
            <Plus className="mr-1 h-4 w-4" />
            Add Adjustment
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pa-search">{t("common.search")}</Label>
            <Input
              id="pa-search"
              placeholder="Item code / invoice / category / remark"
              value={draftSearch}
              onChange={(e) => setDraftSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setSearch(draftSearch.trim());
              }}
              onBlur={() => setSearch(draftSearch.trim())}
            />
            <p className="text-xs text-muted-foreground">
              {loading && !rows.length
                ? t("common.loading")
                : t("faSr.filterFoundCount", { count: rows.length })}
            </p>
          </div>
        </div>
      </div>

      <Table
        className="min-w-[140rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-18rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader className="[&_th:not(:last-child)]:z-[20] [&_th:last-child]:z-[50]">
          <TableRow className="hover:bg-transparent">
            {head("Adjustment Date")}
            {head("Repair Invoice")}
            {head("Item Code", "min-w-[12rem]")}
            {head("Item Category")}
            {head("Original ကျပ်", "min-w-[7rem]")}
            {head("Original ပဲ", "min-w-[7rem]")}
            {head("Original ရွေး", "min-w-[7rem]")}
            {head("Original Gram", "min-w-[7rem]")}
            {head("Finish ကျပ်", "min-w-[7rem]")}
            {head("Finish ပဲ", "min-w-[7rem]")}
            {head("Finish ရွေး", "min-w-[7rem]")}
            {head("Finish Gram", "min-w-[7rem]")}
            {head("Adjustment ကျပ်", "min-w-[7rem]")}
            {head("Adjustment ပဲ", "min-w-[7rem]")}
            {head("Adjustment ရွေး", "min-w-[7rem]")}
            {head("Adjustment Gram", "min-w-[7rem]")}
            {head("Remark", "min-w-[10rem]")}
            <TableHead className={ACTIONS_STICKY_HEAD}>{t("common.actions")}</TableHead>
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
              <TableRow key={row.clientKey} className="group">
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.adjustment_date} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.repair_invoice} />
                </TableCell>
                <TableCell className="min-w-[12rem] border-r p-1.5 font-medium">
                  <ReadonlyText value={row.item_code} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.item_category} />
                </TableCell>
                {(
                  [
                    "original_kyat",
                    "original_pe",
                    "original_ywe",
                    "original_gram",
                    "finish_kyat",
                    "finish_pe",
                    "finish_ywe",
                    "finish_gram",
                    "adj_kyat",
                    "adj_pe",
                    "adj_ywe",
                    "adj_gram",
                  ] as const
                ).map((key) => (
                  <TableCell key={key} className="border-r p-1.5">
                    <ReadonlyNum value={row[key]} />
                  </TableCell>
                ))}
                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.remark} />
                </TableCell>
                <TableCell className={ACTIONS_STICKY_CELL}>
                  <div className="flex items-center justify-center gap-0.5">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      disabled={busy}
                      onClick={() =>
                        router.push(adjustmentDetailPath(row.id ?? "new", "view"))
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
                      disabled={busy}
                      onClick={() =>
                        router.push(adjustmentDetailPath(row.id ?? "new", "edit"))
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
    </div>
  );
}
