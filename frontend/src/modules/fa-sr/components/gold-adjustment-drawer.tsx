"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  lookupGoldAdjustmentOriginal,
  useFaSrGoldAdjustment,
  useFaSrGoldAdjustmentMutations,
  useFaSrItemMasters,
  useInStockItemCodes,
} from "@/modules/fa-sr/hooks";
import {
  type DraftRow,
  decompose,
  emptyDraft,
  formatNum,
  fromApi,
  parseNum,
  payloadOf,
  withFormulas,
} from "@/modules/fa-sr/components/gold-adjustment-model";
import type { AdjustmentDrawerRequest } from "@/modules/fa-sr/components/diamond-adjustment-drawer";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Loader2, Pencil, X } from "lucide-react";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { StaffEditWindowNotice } from "@/modules/fa-sr/components/staff-edit-window-notice";

export type { AdjustmentDrawerRequest };

const FINISH_FIELDS = [
  "finish_kyat",
  "finish_pe",
  "finish_ywe",
] as const;

function formatNumericInput(value: string): string {
  const [integer, fraction] = value.replace(/,/g, "").split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

function DecimalInput({
  value,
  disabled,
  onChange,
}: {
  value: number | null | undefined;
  disabled?: boolean;
  onChange: (n: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const formattedValue = formatNumericInput(
    value == null || Number.isNaN(Number(value)) ? "" : String(value),
  );
  return (
    <Input
      type="text"
      inputMode="decimal"
      className="h-9 bg-background text-right tabular-nums"
      disabled={disabled}
      value={draft ?? formattedValue}
      onFocus={() => setDraft(formattedValue)}
      onChange={(event) => {
        const input = event.target;
        const raw = input.value.replace(/,/g, "");
        if (!/^-?\d*(\.\d*)?$/.test(raw)) return;
        const position = input.selectionStart ?? input.value.length;
        const charactersBeforeCursor = input.value.slice(0, position).replace(/,/g, "").length;
        const formatted = formatNumericInput(raw);
        let cursor = 0;
        let characters = 0;
        while (cursor < formatted.length && characters < charactersBeforeCursor) {
          if (formatted[cursor] !== ",") characters++;
          cursor++;
        }
        input.value = formatted;
        setDraft(formatted);
        onChange(parseNum(raw));
        requestAnimationFrame(() => input.setSelectionRange(cursor, cursor));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

function ShadedCell({
  value,
  signed = false,
}: {
  value: number | null | undefined;
  signed?: boolean;
}) {
  const num = value == null || Number.isNaN(Number(value)) ? null : Number(value);
  const text = num === null ? "" : formatNum(num);
  const signedText =
    num === null ? "0" : num > 0 ? `+${text}` : text === "" ? "0" : text;
  return (
    <div
      title={trField("Calculated")}
      className={cn(
        "flex h-9 items-center justify-end rounded-md px-2.5 text-sm tabular-nums",
        "bg-slate-100 text-slate-600 dark:bg-slate-800/60 dark:text-slate-300",
        signed && num !== null && num > 0 && "font-medium text-emerald-700 dark:text-emerald-400",
        signed && num !== null && num < 0 && "font-medium text-destructive",
      )}
    >
      {signed ? signedText : text || <span className="text-muted-foreground">—</span>}
    </div>
  );
}

export function GoldAdjustmentDrawer({
  request,
  onRequestClose,
  onSaved,
}: {
  request: AdjustmentDrawerRequest | null;
  onRequestClose: () => void;
  onSaved: (id: string) => void;
}) {
  const t = tStatic;

  const [req, setReq] = useState<AdjustmentDrawerRequest | null>(request);
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [closing, setClosing] = useState(false);

  const isNew = req?.id == null;
  const editable = mode === "edit" || isNew;

  const { data, initialLoading } = useFaSrGoldAdjustment(visible && req?.id ? req.id : null);
  const { canEdit: staffCanEdit } = useStaffEditWindow(
    isNew ? null : data?.created_at,
  );
  const { data: itemMasters } = useFaSrItemMasters();
  const inStockCodes = useInStockItemCodes("gold");
  const { isBranchLocked } = useInventoryBranchScope();
  const { createAdjustment, updateAdjustment, loading: mutating } =
    useFaSrGoldAdjustmentMutations();

  const [row, setRow] = useState<DraftRow | null>(null);
  const snapshot = useRef<string>("");
  const [lookingUp, setLookingUp] = useState(false);
  const [stockRows, setStockRows] = useState<{ id: string; branch: string }[]>([]);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (request) {
      setReq(request);
      setMode(request.mode);
      setClosing(false);
      if (request.id == null) {
        const fresh = emptyDraft();
        setRow(fresh);
        snapshot.current = JSON.stringify(payloadOf(fresh));
      } else {
        setRow(null);
      }
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
  }, [request]);

  useEffect(() => {
    if (!visible || isNew || !data) return;
    const loaded = fromApi(data);
    setRow(loaded);
    snapshot.current = JSON.stringify(payloadOf(loaded));
  }, [visible, isNew, data]);

  const dirty = useMemo(
    () => !!row && JSON.stringify(payloadOf(row)) !== snapshot.current,
    [row],
  );

  const close = () => {
    setVisible(false);
    setConfirmDiscard(false);
    window.setTimeout(() => {
      setReq(null);
      setRow(null);
      setClosing(false);
      onRequestClose();
    }, 220);
  };

  const requestClose = () => {
    if (closing) return;
    if (editable && dirty) {
      setConfirmDiscard(true);
      return;
    }
    close();
  };

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") requestClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  // Fetch the live stock rows for the chosen item code — each row is a
  // separate branch stint, and the adjustment binds to one of them.
  useEffect(() => {
    const code = row?.item_code?.trim();
    if (!code) {
      setStockRows([]);
      return;
    }
    let live = true;
    void lookupGoldAdjustmentOriginal(code).then((found) => {
      if (live) setStockRows(found?.rows ?? []);
    });
    return () => {
      live = false;
    };
  }, [row?.item_code]);

  const busy = mutating || lookingUp || saving;

  const itemCodeOptions = useMemo(() => {
    const selected = row?.item_code?.trim() || "";
    const masterByCode = new Map(
      (itemMasters ?? []).map((item) => [item.item_code.trim(), item] as const),
    );
    const codes = [...inStockCodes].sort((a, b) => a.localeCompare(b));
    if (selected && !inStockCodes.has(selected)) codes.unshift(selected);
    return [
      { value: "", label: t("faSr.selectItemCodePh"), searchKeywords: "clear none blank" },
      ...codes.map((code) => {
        const master = masterByCode.get(code);
        return {
          value: code,
          label: code,
          searchKeywords: [code, master?.item_name, master?.item_category, master?.item_group, master?.item_type]
            .filter(Boolean)
            .join(" "),
        };
      }),
    ];
  }, [itemMasters, row?.item_code, inStockCodes]);

  const stockRowOptions = useMemo(() => {
    const opts = stockRows.map((r) => ({
      value: r.id,
      label: r.branch,
      searchKeywords: r.branch,
    }));
    const bound = row?.inventory_id;
    if (bound && !opts.some((o) => o.value === bound)) {
      opts.unshift({
        value: bound,
        label: row?.inventory_branch || "—",
        searchKeywords: row?.inventory_branch ?? "",
      });
    }
    return opts;
  }, [stockRows, row?.inventory_id, row?.inventory_branch]);

  const boundBranch =
    stockRows.find((r) => r.id === row?.inventory_id)?.branch ??
    row?.inventory_branch ??
    null;

  if (!req) return null;

  const patch = (partial: Partial<DraftRow>) => {
    setRow((prev) => (prev ? withFormulas({ ...prev, ...partial }) : prev));
  };

  /** Entering ဂရမ် directly decomposes back into ကျပ်/ပဲ/ရွေး. */
  const applyFinishGram = (gram: number | null) => {
    const parts = decompose(gram);
    patch({
      finish_kyat: parts?.kyat ?? null,
      finish_pe: parts?.pe ?? null,
      finish_ywe: parts?.ywe ?? null,
    });
  };

  const applyLookup = async (itemCode: string) => {
    if (!row) return;
    const code = itemCode.trim();
    if (!code) {
      patch({
        item_code: null,
        inventory_id: null,
        item_category: null,
        original_kyat: null,
        original_pe: null,
        original_ywe: null,
      });
      return;
    }
    setLookingUp(true);
    try {
      const found = await lookupGoldAdjustmentOriginal(code);
      if (!found) {
        toast.error(t("faSr.itemNotFound", { code }));
        patch({
          item_code: code,
          inventory_id: null,
          item_category: null,
          original_kyat: null,
          original_pe: null,
          original_ywe: null,
        });
        return;
      }
      patch({
        item_code: found.item_code,
        inventory_id: found.rows?.length === 1 ? found.rows[0].id : null,
        item_category: found.item_category ?? null,
        original_kyat: found.original_kyat ?? null,
        original_pe: found.original_pe ?? null,
        original_ywe: found.original_ywe ?? null,
      });
    } finally {
      setLookingUp(false);
    }
  };

  const save = async () => {
    if (!row || saving) return;
    if (!row.inventory_id) {
      toast.error(t("faSr.branchRequired"));
      return;
    }
    setSaving(true);
    try {
      const payload = payloadOf(row);
      const saved = row.id
        ? await updateAdjustment(row.id, payload)
        : await createAdjustment(payload);
      if (!saved) return;
      toast.success(row.id ? "Adjustment saved" : "Adjustment created");
      onSaved(saved.id ?? row.id ?? "");
      close();
    } finally {
      setSaving(false);
    }
  };

  const loadingRow = !isNew && initialLoading && !row;
  const titleCode = row?.item_code?.trim() || "…";

  const UNIT_HEAD = "px-2 py-2 text-right text-[11px] font-semibold uppercase tracking-wide";

  return (
    <div className={cn("fixed inset-0 z-[80]", !visible && "pointer-events-none")}>
      <div
        className={cn(
          "absolute inset-0 bg-black/45 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={requestClose}
      />
      <aside
        className={cn(
          "absolute right-0 top-0 flex h-full w-full max-w-3xl flex-col bg-background shadow-2xl transition-transform duration-200 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {t("faSr.goldAdjustmentTitle")}
            </p>
            <h2 className="text-lg font-semibold text-foreground">
              {isNew
                ? t("faSr.newAdjustment", { stock: t("faSr.stockGold") })
                : `${editable ? t("faSr.edit") : t("faSr.view")} ${t("faSr.goldAdjustmentTitle")} — ${titleCode}`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!editable && row && staffCanEdit ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setMode("edit")}>
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                {t("common.edit")}
              </Button>
            ) : null}
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={requestClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {loadingRow ? (
            <div className="flex min-h-[30vh] items-center justify-center text-muted-foreground">
              <Loader2 className="mr-2 h-5 w-5 animate-spin" />
              {t("common.loading")}
            </div>
          ) : !row ? null : (
            <div className="space-y-5">
              {!isNew ? (
                <StaffEditWindowNotice createdAt={data?.created_at} />
              ) : null}
              {/* Top lookup fields */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {trField("Adjustment Date")}
                  </Label>
                  {editable ? (
                    <Input
                      type="date"
                      className="h-9 bg-background"
                      disabled={busy}
                      value={row.adjustment_date ?? ""}
                      onChange={(e) => patch({ adjustment_date: e.target.value || null })}
                    />
                  ) : (
                    <div className="flex min-h-9 items-center rounded-md bg-muted/40 px-2.5 text-sm">
                      {row.adjustment_date || <span className="text-muted-foreground">—</span>}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {trField("Repair Invoice")}
                  </Label>
                  {editable ? (
                    <Input
                      className="h-9 bg-background"
                      disabled={busy}
                      value={row.repair_invoice ?? ""}
                      onChange={(e) => patch({ repair_invoice: e.target.value || null })}
                    />
                  ) : (
                    <div className="flex min-h-9 items-center rounded-md bg-muted/40 px-2.5 text-sm">
                      {row.repair_invoice || <span className="text-muted-foreground">—</span>}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {trField("Item Code")}
                  </Label>
                  {editable ? (
                    <SearchableSelect
                      value={row.item_code ?? ""}
                      disabled={busy}
                      placeholder={t("faSr.selectItemCodePh")}
                      searchPlaceholder="Search item code / name…"
                      options={itemCodeOptions}
                      triggerClassName="h-9 font-medium bg-background"
                      onChange={(code) => void applyLookup(code)}
                    />
                  ) : (
                    <div className="flex min-h-9 items-center rounded-md bg-muted/40 px-2.5 text-sm font-medium">
                      {row.item_code || <span className="text-muted-foreground">—</span>}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {trField("Stock Row")} ({trField("Branch")}) <span className="text-destructive">*</span>
                  </Label>
                  {editable ? (
                    <SearchableSelect
                      value={row.inventory_id ?? ""}
                      disabled={
                        busy ||
                        !row.item_code ||
                        (isBranchLocked && stockRowOptions.length <= 1)
                      }
                      placeholder={trField("Select branch")}
                      searchPlaceholder="Search branch…"
                      options={stockRowOptions}
                      triggerClassName="h-9 bg-background"
                      onChange={(v) => patch({ inventory_id: v || null })}
                    />
                  ) : (
                    <div className="flex min-h-9 items-center rounded-md bg-muted/40 px-2.5 text-sm">
                      {boundBranch || <span className="text-muted-foreground">—</span>}
                    </div>
                  )}
                </div>
                <div className="space-y-1">
                  <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                    {trField("Item Category")}
                  </Label>
                  <div
                    title={trField("Calculated")}
                    className="flex min-h-9 items-center rounded-md bg-slate-100 px-2.5 text-sm text-slate-600 dark:bg-slate-800/60 dark:text-slate-300"
                  >
                    {row.item_category || <span className="text-muted-foreground">—</span>}
                  </div>
                </div>
              </div>

              {/* Weight comparison — stages as rows, units as columns */}
              <div className="overflow-hidden rounded-lg border border-border/80">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/80">
                      <th className="bg-muted px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wide">{trField("Weight Stage")}</th>
                      <th className={cn(UNIT_HEAD, "bg-muted")}>ကျပ်</th>
                      <th className={cn(UNIT_HEAD, "bg-muted")}>ပဲ</th>
                      <th className={cn(UNIT_HEAD, "bg-muted")}>ရွေး</th>
                      <th className={cn(UNIT_HEAD, "bg-muted")}>ဂရမ်</th>
                    </tr>
                  </thead>
                  <tbody>
                    {/* Original — shaded */}
                    <tr className="border-b border-border/50 bg-amber-50/40 dark:bg-amber-500/5">
                      <td className="px-3 py-1.5 font-medium text-foreground">{trField("Original Weight")}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          (Gold Inventory)
                        </span>
                      </td>
                      <td className="px-2 py-1.5"><ShadedCell value={row.original_kyat} /></td>
                      <td className="px-2 py-1.5"><ShadedCell value={row.original_pe} /></td>
                      <td className="px-2 py-1.5"><ShadedCell value={row.original_ywe} /></td>
                      <td className="px-2 py-1.5"><ShadedCell value={row.original_gram} /></td>
                    </tr>
                    {/* Finish — editable */}
                    <tr className="border-b border-border/50 bg-indigo-50/30 dark:bg-indigo-500/5">
                      <td className="px-3 py-1.5 font-medium text-foreground">{trField("Repair Finish Weight")}</td>
                      {FINISH_FIELDS.map((key) => (
                        <td key={key} className="px-2 py-1.5">
                          {editable ? (
                            <DecimalInput
                              disabled={busy}
                              value={row[key]}
                              onChange={(n) => patch({ [key]: n })}
                            />
                          ) : (
                            <div className="flex h-9 items-center justify-end rounded-md bg-indigo-50/40 px-2.5 text-sm tabular-nums dark:bg-indigo-500/5">
                              {formatNum(row[key]) || (
                                <span className="text-muted-foreground">—</span>
                              )}
                            </div>
                          )}
                        </td>
                      ))}
                      <td className="px-2 py-1.5">
                        {editable ? (
                          <DecimalInput
                            disabled={busy}
                            value={row.finish_gram}
                            onChange={(n) => applyFinishGram(n)}
                          />
                        ) : (
                          <div className="flex h-9 items-center justify-end rounded-md bg-indigo-50/40 px-2.5 text-sm tabular-nums dark:bg-indigo-500/5">
                            {formatNum(row.finish_gram) || (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </div>
                        )}
                      </td>
                    </tr>
                    {/* Adjustment — signed, carry/borrow normalized */}
                    <tr className="bg-emerald-50/40 dark:bg-emerald-500/5">
                      <td className="px-3 py-1.5 font-medium text-foreground">{trField("Adjustment Weight")}{" "}
                        <span className="text-xs font-normal text-muted-foreground">
                          (Finish − Original)
                        </span>
                      </td>
                      <td className="px-2 py-1.5"><ShadedCell value={row.adj_kyat} signed /></td>
                      <td className="px-2 py-1.5"><ShadedCell value={row.adj_pe} signed /></td>
                      <td className="px-2 py-1.5"><ShadedCell value={row.adj_ywe} signed /></td>
                      <td className="px-2 py-1.5"><ShadedCell value={row.adj_gram} signed /></td>
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Remark */}
              <div className="space-y-1">
                <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  {trField("Remark")}
                </Label>
                {editable ? (
                  <Input
                    className="h-9 bg-background"
                    disabled={busy}
                    value={row.remark ?? ""}
                    onChange={(e) => patch({ remark: e.target.value || null })}
                  />
                ) : (
                  <div className="flex min-h-9 items-center rounded-md bg-muted/40 px-2.5 text-sm">
                    {row.remark || <span className="text-muted-foreground">—</span>}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky footer */}
        <div className="border-t border-border/80 bg-background px-5 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm">
              <span className="text-muted-foreground">{trField("Adjustment")}: </span>
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  (row?.adj_gram ?? 0) > 0 && "text-emerald-700 dark:text-emerald-400",
                  (row?.adj_gram ?? 0) < 0 && "text-destructive",
                )}
              >
                {row && row.adj_gram != null
                  ? `${row.adj_gram > 0 ? "+" : ""}${formatNum(row.adj_gram)} g`
                  : "0 g"}
              </span>
              {dirty && editable ? (
                <span className="ml-3 text-xs text-amber-600 dark:text-amber-400">{t("faSr.unsavedChanges")}</span>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={requestClose} disabled={saving}>
                {t("common.cancel")}
              </Button>
              {editable ? (
                <Button
                  type="button"
                  disabled={busy || !row || !staffCanEdit}
                  onClick={() => void save()}
                >
                  {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                  {t("common.save")}
                </Button>
              ) : null}
            </div>
          </div>
        </div>

        {/* Dirty-guard prompt */}
        <ConfirmDialog
          open={confirmDiscard}
          title={t("faSr.discardTitle")}
          description={t("faSr.discardLost")}
          confirmText={t("faSr.discard")}
          cancelText={t("faSr.keepEditing")}
          variant="warning"
          onConfirm={() => {
            setConfirmDiscard(false);
            close();
          }}
          onCancel={() => setConfirmDiscard(false)}
        />
      </aside>
    </div>
  );
}
