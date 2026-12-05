"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  useFaSrDiamondAdjustmentImportExport,
  useFaSrDiamondAdjustmentMutations,
  useFaSrDiamondAdjustments,
} from "@/modules/fa-sr/hooks";
import {
  type DraftRow,
  SUB_HEADERS,
  adjustmentDetailPath,
  formatNum,
  fromApi,
} from "@/modules/fa-sr/components/diamond-adjustment-model";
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
        "flex h-9 items-center rounded-md border border-transparent px-2 text-right text-sm tabular-nums",
        value != null && value < 0 && "text-destructive",
      )}
    >
      {text || <span className="text-muted-foreground">—</span>}
    </div>
  );
}

export function DiamondAdjustmentWorkbench() {
  const { t } = useI18n();
  const router = useRouter();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<DraftRow[]>([]);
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{t("nav.faSr")}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("faSr.diamondAdjustmentTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("faSr.diamondAdjustmentDesc")}
          </p>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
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
            onClick={() => router.push(adjustmentDetailPath("new"))}
            disabled={busy}
          >
            <Plus className="mr-1 h-4 w-4" />
            {t("common.add")}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="adj-search">{t("common.search")}</Label>
          <Input
            id="adj-search"
            placeholder="Item code / Repair invoice / Remark"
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
      </div>

      <Table
        className="min-w-[92rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-22rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader className="[&_th:not(:last-child)]:z-[30]">
          <TableRow className="hover:bg-transparent">
            <TableHead
              rowSpan={2}
              className="min-w-[7.5rem] border-r text-center text-xs uppercase tracking-wide"
            >
              Adjustment Date
            </TableHead>
            <TableHead
              rowSpan={2}
              className="min-w-[8rem] border-r text-center text-xs uppercase tracking-wide"
            >
              Repair Invoice
            </TableHead>
            <TableHead
              rowSpan={2}
              className="min-w-[8rem] border-r text-center text-xs uppercase tracking-wide"
            >
              Item Code
            </TableHead>
            <TableHead
              rowSpan={2}
              className="min-w-[8rem] border-r text-center text-xs uppercase tracking-wide"
            >
              Item Category
            </TableHead>
            <TableHead
              colSpan={6}
              className="border-r bg-muted/30 text-center text-xs font-semibold uppercase tracking-wide"
            >
              Original Information
            </TableHead>
            <TableHead
              colSpan={6}
              className="border-r bg-muted/30 text-center text-xs font-semibold uppercase tracking-wide"
            >
              Repair Finish Information
            </TableHead>
            <TableHead
              colSpan={6}
              className="border-r bg-muted/30 text-center text-xs font-semibold uppercase tracking-wide"
            >
              Adjustment
            </TableHead>
            <TableHead
              rowSpan={2}
              className="min-w-[10rem] border-r text-center align-middle text-xs uppercase tracking-wide"
            >
              Remark
            </TableHead>
            <TableHead
              rowSpan={2}
              className={cn(ACTIONS_STICKY_HEAD, "align-middle")}
            >
              {t("common.actions")}
            </TableHead>
          </TableRow>
          <TableRow className="hover:bg-transparent">
            {SUB_HEADERS.map((label) => (
              <TableHead
                key={`orig-${label}`}
                className="min-w-[6.5rem] border-r !top-9 !bg-muted text-center text-[11px] uppercase tracking-wide"
              >
                {label}
              </TableHead>
            ))}
            {SUB_HEADERS.map((label) => (
              <TableHead
                key={`finish-${label}`}
                className="min-w-[6.5rem] border-r !top-9 !bg-muted text-center text-[11px] uppercase tracking-wide"
              >
                {label}
              </TableHead>
            ))}
            {SUB_HEADERS.map((label) => (
              <TableHead
                key={`adj-${label}`}
                className="min-w-[6.5rem] border-r !top-9 !bg-muted text-center text-[11px] uppercase tracking-wide"
              >
                {label}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {initialLoading && !hydrated.current ? (
            <TableRow>
              <TableCell
                colSpan={24}
                className="py-16 text-center text-muted-foreground"
              >
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                {t("common.loading")}
              </TableCell>
            </TableRow>
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={24}
                className="py-16 text-center text-muted-foreground"
              >
                {t("common.noData")} — click Add to create an adjustment.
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
                <TableCell className="border-r p-1.5 min-w-[12rem]">
                  <ReadonlyText value={row.item_code} />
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
                  <ReadonlyNum value={row.adj_diamond_qty} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.adj_gem_qty} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.adj_diamond_carat} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.adj_gem_carat} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.adj_total_gram} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <ReadonlyNum value={row.adj_amount} money />
                </TableCell>

                <TableCell className="border-r p-1.5">
                  <ReadonlyText value={row.remark} />
                </TableCell>
                <TableCell className={cn(ACTIONS_STICKY_CELL, "align-middle")}>
                  <div className="flex h-9 items-center justify-center gap-0.5">
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      disabled={!row.id || busy}
                      title={t("common.view")}
                      onClick={() =>
                        row.id &&
                        router.push(adjustmentDetailPath(row.id, "view"))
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
                        row.id &&
                        router.push(adjustmentDetailPath(row.id, "edit"))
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
    </div>
  );
}
