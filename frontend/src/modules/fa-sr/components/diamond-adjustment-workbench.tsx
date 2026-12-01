"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  lookupDiamondAdjustmentOriginal,
  useFaSrDiamondAdjustmentImportExport,
  useFaSrDiamondAdjustmentMutations,
  useFaSrDiamondAdjustments,
  useFaSrItemMasters,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrDiamondAdjustment,
  FaSrDiamondAdjustmentInput,
} from "@/modules/fa-sr/types";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Eye, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

type DraftRow = FaSrDiamondAdjustmentInput & {
  id?: string;
  clientKey: string;
  /** Excel Q..V computed locally for instant feedback */
  adj_diamond_qty?: number | null;
  adj_gem_qty?: number | null;
  adj_diamond_carat?: number | null;
  adj_gem_carat?: number | null;
  adj_total_gram?: number | null;
  adj_amount?: number | null;
};

/** Excel: Adjustment = Repair Finish − Original (K-E, L-F, … P-J). */
function excelDiff(
  finish: number | null | undefined,
  original: number | null | undefined,
): number | null {
  if (finish == null && original == null) return null;
  return Number(finish ?? 0) - Number(original ?? 0);
}

function withFormulas(row: DraftRow): DraftRow {
  return {
    ...row,
    adj_diamond_qty: excelDiff(row.finish_diamond_qty, row.original_diamond_qty),
    adj_gem_qty: excelDiff(row.finish_gem_qty, row.original_gem_qty),
    adj_diamond_carat: excelDiff(row.finish_diamond_carat, row.original_diamond_carat),
    adj_gem_carat: excelDiff(row.finish_gem_carat, row.original_gem_carat),
    adj_total_gram: excelDiff(row.finish_total_gram, row.original_total_gram),
    adj_amount: excelDiff(row.finish_amount, row.original_amount),
  };
}

function emptyDraft(sortOrder: number): DraftRow {
  return withFormulas({
    clientKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    sort_order: sortOrder,
    adjustment_date: null,
    repair_invoice: null,
    item_code: null,
    item_category: null,
    original_diamond_qty: null,
    original_gem_qty: null,
    original_diamond_carat: null,
    original_gem_carat: null,
    original_total_gram: null,
    original_amount: null,
    finish_diamond_qty: null,
    finish_gem_qty: null,
    finish_diamond_carat: null,
    finish_gem_carat: null,
    finish_total_gram: null,
    finish_amount: null,
    remark: null,
  });
}

function fromApi(row: FaSrDiamondAdjustment): DraftRow {
  return withFormulas({
    id: row.id,
    clientKey: row.id,
    sort_order: row.sort_order ?? 0,
    adjustment_date: row.adjustment_date ?? null,
    repair_invoice: row.repair_invoice ?? null,
    item_code: row.item_code ?? null,
    item_category: row.item_category ?? null,
    original_diamond_qty: row.original_diamond_qty ?? null,
    original_gem_qty: row.original_gem_qty ?? null,
    original_diamond_carat: row.original_diamond_carat ?? null,
    original_gem_carat: row.original_gem_carat ?? null,
    original_total_gram: row.original_total_gram ?? null,
    original_amount: row.original_amount ?? null,
    finish_diamond_qty: row.finish_diamond_qty ?? null,
    finish_gem_qty: row.finish_gem_qty ?? null,
    finish_diamond_carat: row.finish_diamond_carat ?? null,
    finish_gem_carat: row.finish_gem_carat ?? null,
    finish_total_gram: row.finish_total_gram ?? null,
    finish_amount: row.finish_amount ?? null,
    remark: row.remark ?? null,
  });
}

function parseNum(raw: string): number | null {
  const v = raw.trim().replace(/,/g, "");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function formatNum(value: number | null | undefined, money = false): string {
  if (value == null || Number.isNaN(Number(value))) return "";
  if (money) {
    return Number(value).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function payloadOf(row: DraftRow): Partial<FaSrDiamondAdjustmentInput> {
  return {
    sort_order: row.sort_order,
    adjustment_date: row.adjustment_date || null,
    repair_invoice: row.repair_invoice || null,
    item_code: row.item_code || null,
    item_category: row.item_category || null,
    original_diamond_qty: row.original_diamond_qty,
    original_gem_qty: row.original_gem_qty,
    original_diamond_carat: row.original_diamond_carat,
    original_gem_carat: row.original_gem_carat,
    original_total_gram: row.original_total_gram,
    original_amount: row.original_amount,
    finish_diamond_qty: row.finish_diamond_qty,
    finish_gem_qty: row.finish_gem_qty,
    finish_diamond_carat: row.finish_diamond_carat,
    finish_gem_carat: row.finish_gem_carat,
    finish_total_gram: row.finish_total_gram,
    finish_amount: row.finish_amount,
    remark: row.remark || null,
  };
}

const SUB_HEADERS = [
  "Diamond Qty",
  "Gem Qty",
  "Diamond Carat",
  "Gem Carat",
  "Total Gram",
  "Amount",
] as const;

/**
 * Sticky Actions column (header + every body cell).
 * Opaque bg must live on the th/td itself — transparent sticky cells look like they scroll away.
 */
const ACTIONS_COL_W = "w-[9.5rem] min-w-[9.5rem] max-w-[9.5rem]";

function displayText(value: string | null | undefined): string {
  const v = value?.trim();
  return v ? v : "—";
}

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </Label>
  );
}

function ViewField({
  label,
  value,
  money = false,
}: {
  label: string;
  value: string | number | null | undefined;
  money?: boolean;
}) {
  const text =
    typeof value === "number" || value === null || value === undefined
      ? formatNum(value as number | null | undefined, money) || "—"
      : displayText(value);
  const negative =
    typeof value === "number" && Number.isFinite(value) && value < 0;
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p
        className={cn(
          "rounded-md border border-border/60 bg-muted/30 px-2.5 py-2 text-sm tabular-nums",
          negative && "text-destructive",
        )}
      >
        {text}
      </p>
    </div>
  );
}
const ACTIONS_STICKY_HEAD = cn(
  "!sticky !right-0 !z-50 border-l border-border !bg-muted px-1 !text-center text-xs !normal-case tracking-wide",
  "shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.65)]",
  ACTIONS_COL_W,
);
const ACTIONS_STICKY_CELL = cn(
  "!sticky !right-0 !z-40 border-l border-border !bg-card p-1.5",
  "shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.65)] group-hover:!bg-muted hover:!bg-muted",
  ACTIONS_COL_W,
);

function ReadonlyNum({
  value,
  money = false,
  className,
}: {
  value: number | null | undefined;
  money?: boolean;
  className?: string;
}) {
  const text = formatNum(value, money);
  return (
    <div
      className={cn(
        "flex h-9 items-center rounded-md border border-transparent bg-muted/40 px-2 text-right text-sm tabular-nums",
        value != null && value < 0 && "text-destructive",
        className,
      )}
    >
      {text || <span className="text-muted-foreground">—</span>}
    </div>
  );
}

export function DiamondAdjustmentWorkbench() {
  const { t } = useI18n();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [lookingUp, setLookingUp] = useState<string | null>(null);
  const [viewRow, setViewRow] = useState<DraftRow | null>(null);
  const [editRow, setEditRow] = useState<DraftRow | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const hydrated = useRef(false);

  const { data, loading, initialLoading, refetch } = useFaSrDiamondAdjustments({ search });
  const { data: itemMasters } = useFaSrItemMasters();
  const {
    createAdjustment,
    updateAdjustment,
    deleteAdjustment,
    loading: mutating,
  } = useFaSrDiamondAdjustmentMutations();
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

  const busy = mutating || !!lookingUp || editSaving || ioBusy;

  const openEdit = (row: DraftRow) => {
    setViewRow(null);
    setEditRow(withFormulas({ ...row }));
  };

  const patchEdit = (patch: Partial<DraftRow>) => {
    setEditRow((prev) => (prev ? withFormulas({ ...prev, ...patch }) : prev));
  };

  const nextSort = useMemo(
    () => (rows.length ? Math.max(...rows.map((r) => r.sort_order || 0)) + 10 : 10),
    [rows],
  );

  const itemCodeOptions = useMemo(() => {
    const masters = itemMasters ?? [];
    const options = [
      { value: "", label: "Select item code…", searchKeywords: "clear none blank" },
      ...masters.map((item) => ({
        value: item.item_code,
        label: item.item_name?.trim()
          ? `${item.item_code} — ${item.item_name}`
          : item.item_code,
        searchKeywords: [
          item.item_code,
          item.item_name,
          item.item_category,
          item.item_group,
          item.item_type,
        ]
          .filter(Boolean)
          .join(" "),
      })),
    ];
    const usedCodes = new Set(masters.map((m) => m.item_code));
    for (const row of rows) {
      const code = row.item_code?.trim();
      if (code && !usedCodes.has(code)) {
        options.splice(1, 0, {
          value: code,
          label: `${code} (not in Item Master)`,
          searchKeywords: code,
        });
        usedCodes.add(code);
      }
    }
    return options;
  }, [itemMasters, rows]);

  const patchRow = (clientKey: string, patch: Partial<DraftRow>) => {
    setRows((prev) =>
      prev.map((row) =>
        row.clientKey === clientKey ? withFormulas({ ...row, ...patch }) : row,
      ),
    );
  };

  const applyLookup = async (
    row: DraftRow,
    itemCode: string,
  ): Promise<DraftRow> => {
    const code = itemCode.trim();
    if (!code) {
      const cleared = withFormulas({
        ...row,
        item_code: null,
        item_category: null,
        original_diamond_qty: null,
        original_gem_qty: null,
        original_diamond_carat: null,
        original_gem_carat: null,
        original_total_gram: null,
        original_amount: null,
      });
      setRows((prev) => prev.map((r) => (r.clientKey === row.clientKey ? cleared : r)));
      return cleared;
    }

    setLookingUp(row.clientKey);
    try {
      const found = await lookupDiamondAdjustmentOriginal(code);
      if (!found) {
        toast.error(`Item code "${code}" not found in Item Master`);
        const missing = withFormulas({
          ...row,
          item_code: code,
          item_category: null,
          original_diamond_qty: null,
          original_gem_qty: null,
          original_diamond_carat: null,
          original_gem_carat: null,
          original_total_gram: null,
          original_amount: null,
        });
        setRows((prev) => prev.map((r) => (r.clientKey === row.clientKey ? missing : r)));
        return missing;
      }
      // Excel VLOOKUP (first match) + SUMIFS(Amount / Ready to Sale Price)
      const filled = withFormulas({
        ...row,
        item_code: found.item_code,
        item_category: found.item_category ?? null,
        original_diamond_qty: found.original_diamond_qty ?? null,
        original_gem_qty: found.original_gem_qty ?? null,
        original_diamond_carat: found.original_diamond_carat ?? null,
        original_gem_carat: found.original_gem_carat ?? null,
        original_total_gram: found.original_total_gram ?? null,
        original_amount: found.original_amount ?? null,
      });
      setRows((prev) => prev.map((r) => (r.clientKey === row.clientKey ? filled : r)));
      return filled;
    } finally {
      setLookingUp(null);
    }
  };

  const saveRow = async (row: DraftRow): Promise<boolean> => {
    const payload = payloadOf(row);
    if (row.id) {
      const saved = await updateAdjustment(row.id, payload);
      if (saved) {
        setRows((prev) =>
          prev.map((r) => (r.clientKey === row.clientKey ? fromApi(saved) : r)),
        );
        return true;
      }
      return false;
    }
    const saved = await createAdjustment(payload);
    if (saved) {
      setRows((prev) =>
        prev.map((r) => (r.clientKey === row.clientKey ? fromApi(saved) : r)),
      );
      return true;
    }
    return false;
  };

  const applyEditLookup = async (itemCode: string) => {
    if (!editRow) return;
    const next = await applyLookup(editRow, itemCode);
    setEditRow(withFormulas(next));
  };

  const saveEditDialog = async () => {
    if (!editRow) return;
    setEditSaving(true);
    try {
      const ok = await saveRow(editRow);
      if (ok) setEditRow(null);
    } finally {
      setEditSaving(false);
    }
  };

  const addRow = async () => {
    const draft = emptyDraft(nextSort);
    setRows((prev) => [...prev, draft]);
    const saved = await createAdjustment(payloadOf(draft));
    if (saved) {
      setRows((prev) =>
        prev.map((r) => (r.clientKey === draft.clientKey ? fromApi(saved) : r)),
      );
    } else {
      setRows((prev) => prev.filter((r) => r.clientKey !== draft.clientKey));
    }
  };

  const removeRow = async (row: DraftRow) => {
    if (row.id) {
      const ok = await deleteAdjustment(row.id);
      if (!ok) return;
    }
    setRows((prev) => prev.filter((r) => r.clientKey !== row.clientKey));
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
            disabled={mutating || !!lookingUp || editSaving}
            busy={ioBusy}
            onDownloadTemplate={() => downloadTemplate()}
            onImportFile={onImportFile}
            onExport={() => exportAdjustments("xlsx", search ? { search } : {})}
          />
          <Button onClick={() => void addRow()} disabled={busy}>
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
          {/* Non-Actions headers stay under the sticky Actions column while scrolling */}
          <TableHeader className="[&_th:not(:last-child)]:z-[1]">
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
                className={cn(ACTIONS_STICKY_HEAD, "!top-0 align-middle")}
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
                <TableCell colSpan={24} className="py-16 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  {t("common.loading")}
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={24} className="py-16 text-center text-muted-foreground">
                  {t("common.noData")} — click Add to start a calculator row.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => {
                const savingLocked = busy && lookingUp === row.clientKey;
                return (
                  <TableRow key={row.clientKey} className="group">
                    <TableCell className="border-r p-1.5">
                      <Input
                        type="date"
                        className="h-9"
                        value={row.adjustment_date ?? ""}
                        disabled={busy}
                        onChange={(e) =>
                          patchRow(row.clientKey, {
                            adjustment_date: e.target.value || null,
                          })
                        }
                        onBlur={(e) => {
                          const next = withFormulas({
                            ...row,
                            adjustment_date: e.target.value || null,
                          });
                          void saveRow(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <Input
                        className="h-9"
                        value={row.repair_invoice ?? ""}
                        disabled={busy}
                        onChange={(e) =>
                          patchRow(row.clientKey, { repair_invoice: e.target.value })
                        }
                        onBlur={(e) => {
                          const next = withFormulas({
                            ...row,
                            repair_invoice: e.target.value,
                          });
                          void saveRow(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className="border-r p-1.5 min-w-[12rem]">
                      <SearchableSelect
                        value={row.item_code ?? ""}
                        disabled={busy}
                        placeholder="Select item code…"
                        searchPlaceholder="Search item code / name…"
                        options={itemCodeOptions}
                        triggerClassName="h-9 font-medium"
                        onChange={(code) => {
                          void (async () => {
                            const next = await applyLookup(
                              { ...row, item_code: code || null },
                              code,
                            );
                            await saveRow(next);
                          })();
                        }}
                      />
                      {lookingUp === row.clientKey ? (
                        <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                          <Loader2 className="h-3 w-3 animate-spin" />
                          VLOOKUP…
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <div className="flex h-9 items-center rounded-md border border-transparent bg-muted/40 px-2 text-sm">
                        {row.item_category?.trim() ? (
                          row.item_category
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </div>
                    </TableCell>

                    {/* Original Information — Excel VLOOKUP / SUMIFS */}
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

                    {/* Repair Finish Information — manual inputs */}
                    {(
                      [
                        "finish_diamond_qty",
                        "finish_gem_qty",
                        "finish_diamond_carat",
                        "finish_gem_carat",
                        "finish_total_gram",
                        "finish_amount",
                      ] as const
                    ).map((key) => (
                      <TableCell key={key} className="border-r p-1.5">
                        <Input
                          className="h-9 text-right tabular-nums"
                          inputMode="decimal"
                          disabled={busy}
                          value={
                            row[key] == null || Number.isNaN(Number(row[key]))
                              ? ""
                              : String(row[key])
                          }
                          onChange={(e) =>
                            patchRow(row.clientKey, { [key]: parseNum(e.target.value) })
                          }
                          onBlur={(e) => {
                            const next = withFormulas({
                              ...row,
                              [key]: parseNum(e.target.value),
                            });
                            void saveRow(next);
                          }}
                        />
                      </TableCell>
                    ))}

                    {/* Adjustment — Excel formulas Q=K-E … V=P-J */}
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

                    <TableCell className="border-r p-1.5 align-middle">
                      <Input
                        className="h-9"
                        value={row.remark ?? ""}
                        disabled={busy}
                        onChange={(e) => patchRow(row.clientKey, { remark: e.target.value })}
                        onBlur={(e) => {
                          const next = withFormulas({ ...row, remark: e.target.value });
                          void saveRow(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className={cn(ACTIONS_STICKY_CELL, "align-middle")}>
                      <div className="flex h-9 items-center justify-center gap-0.5">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          disabled={savingLocked || busy}
                          onClick={() => setViewRow(row)}
                          title={t("common.view")}
                          aria-label={`View row ${row.item_code || ""}`}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          disabled={savingLocked || busy}
                          onClick={() => openEdit(row)}
                          title={t("common.edit")}
                          aria-label={`Edit row ${row.item_code || ""}`}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8 text-destructive"
                          disabled={savingLocked || mutating || busy}
                          onClick={() => void removeRow(row)}
                          title={t("common.delete")}
                          aria-label={`Delete row ${row.item_code || ""}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>

      <Dialog
        open={!!viewRow}
        onOpenChange={(open) => {
          if (!open) setViewRow(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" showCloseButton>
          <DialogHeader>
            <DialogTitle>
              {t("common.view")}{" "}
              {viewRow?.item_code?.trim() || t("faSr.diamondAdjustmentTitle")}
            </DialogTitle>
            <DialogDescription>
              Full adjustment row — Original, Repair Finish, and Adjustment side by side.
            </DialogDescription>
          </DialogHeader>

          {viewRow ? (
            <div className="space-y-5 py-1">
              <div className="grid gap-3 sm:grid-cols-2">
                <ViewField label="Adjustment Date" value={viewRow.adjustment_date} />
                <ViewField label="Repair Invoice" value={viewRow.repair_invoice} />
                <ViewField label="Item Code" value={viewRow.item_code} />
                <ViewField label="Item Category" value={viewRow.item_category} />
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold tracking-tight">Original Information</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <ViewField label="Diamond Qty" value={viewRow.original_diamond_qty} />
                  <ViewField label="Gem Qty" value={viewRow.original_gem_qty} />
                  <ViewField label="Diamond Carat" value={viewRow.original_diamond_carat} />
                  <ViewField label="Gem Carat" value={viewRow.original_gem_carat} />
                  <ViewField label="Total Gram" value={viewRow.original_total_gram} />
                  <ViewField label="Amount" value={viewRow.original_amount} money />
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold tracking-tight">
                  Repair Finish Information
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <ViewField label="Diamond Qty" value={viewRow.finish_diamond_qty} />
                  <ViewField label="Gem Qty" value={viewRow.finish_gem_qty} />
                  <ViewField label="Diamond Carat" value={viewRow.finish_diamond_carat} />
                  <ViewField label="Gem Carat" value={viewRow.finish_gem_carat} />
                  <ViewField label="Total Gram" value={viewRow.finish_total_gram} />
                  <ViewField label="Amount" value={viewRow.finish_amount} money />
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold tracking-tight">Adjustment</h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  <ViewField label="Diamond Qty" value={viewRow.adj_diamond_qty} />
                  <ViewField label="Gem Qty" value={viewRow.adj_gem_qty} />
                  <ViewField label="Diamond Carat" value={viewRow.adj_diamond_carat} />
                  <ViewField label="Gem Carat" value={viewRow.adj_gem_carat} />
                  <ViewField label="Total Gram" value={viewRow.adj_total_gram} />
                  <ViewField label="Amount" value={viewRow.adj_amount} money />
                </div>
              </div>

              <ViewField label="Remark" value={viewRow.remark} />
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setViewRow(null)}>
              {t("common.close")}
            </Button>
            {viewRow ? (
              <Button type="button" onClick={() => openEdit(viewRow)} disabled={busy}>
                <Pencil className="mr-1.5 h-4 w-4" />
                {t("common.edit")}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!editRow}
        onOpenChange={(open) => {
          if (!open && !editSaving) setEditRow(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" showCloseButton>
          <DialogHeader>
            <DialogTitle>
              {t("common.edit")}{" "}
              {editRow?.item_code?.trim() || t("faSr.diamondAdjustmentTitle")}
            </DialogTitle>
            <DialogDescription>{t("faSr.diamondAdjustmentEditDesc")}</DialogDescription>
          </DialogHeader>

          {editRow ? (
            <div className="space-y-5 py-1">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <FieldLabel>Adjustment Date</FieldLabel>
                  <Input
                    type="date"
                    value={editRow.adjustment_date ?? ""}
                    disabled={editSaving}
                    onChange={(e) =>
                      patchEdit({ adjustment_date: e.target.value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Repair Invoice</FieldLabel>
                  <Input
                    value={editRow.repair_invoice ?? ""}
                    disabled={editSaving}
                    onChange={(e) =>
                      patchEdit({ repair_invoice: e.target.value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Item Code</FieldLabel>
                  <SearchableSelect
                    value={editRow.item_code ?? ""}
                    disabled={editSaving || lookingUp === editRow.clientKey}
                    placeholder="Select item code…"
                    searchPlaceholder="Search item code / name…"
                    options={itemCodeOptions}
                    onChange={(code) => void applyEditLookup(code)}
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Remark</FieldLabel>
                  <Input
                    value={editRow.remark ?? ""}
                    disabled={editSaving}
                    onChange={(e) => patchEdit({ remark: e.target.value || null })}
                  />
                </div>
              </div>

              <div className="space-y-2">
                <h3 className="text-sm font-semibold tracking-tight">
                  Repair Finish Information
                </h3>
                <div className="grid gap-3 sm:grid-cols-3">
                  {(
                    [
                      ["finish_diamond_qty", "Diamond Qty"],
                      ["finish_gem_qty", "Gem Qty"],
                      ["finish_diamond_carat", "Diamond Carat"],
                      ["finish_gem_carat", "Gem Carat"],
                      ["finish_total_gram", "Total Gram"],
                      ["finish_amount", "Amount"],
                    ] as const
                  ).map(([key, label]) => (
                    <div key={key} className="space-y-1.5">
                      <FieldLabel>{label}</FieldLabel>
                      <Input
                        className="text-right tabular-nums"
                        inputMode="decimal"
                        disabled={editSaving}
                        value={
                          editRow[key] == null || Number.isNaN(Number(editRow[key]))
                            ? ""
                            : String(editRow[key])
                        }
                        onChange={(e) =>
                          patchEdit({ [key]: parseNum(e.target.value) })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Original (from Item Master)
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <ViewField label="Item Category" value={editRow.item_category} />
                  <ViewField label="Diamond Qty" value={editRow.original_diamond_qty} />
                  <ViewField label="Gem Qty" value={editRow.original_gem_qty} />
                  <ViewField label="Diamond Carat" value={editRow.original_diamond_carat} />
                  <ViewField label="Gem Carat" value={editRow.original_gem_carat} />
                  <ViewField label="Total Gram" value={editRow.original_total_gram} />
                  <ViewField label="Amount" value={editRow.original_amount} money />
                </div>
              </div>

              <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Adjustment (Finish − Original)
                </p>
                <div className="grid gap-3 sm:grid-cols-3">
                  <ViewField label="Diamond Qty" value={editRow.adj_diamond_qty} />
                  <ViewField label="Gem Qty" value={editRow.adj_gem_qty} />
                  <ViewField label="Diamond Carat" value={editRow.adj_diamond_carat} />
                  <ViewField label="Gem Carat" value={editRow.adj_gem_carat} />
                  <ViewField label="Total Gram" value={editRow.adj_total_gram} />
                  <ViewField label="Amount" value={editRow.adj_amount} money />
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={editSaving}
              onClick={() => setEditRow(null)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={editSaving || !editRow}
              onClick={() => void saveEditDialog()}
            >
              {editSaving ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : null}
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
