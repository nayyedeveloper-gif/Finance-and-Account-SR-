"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  lookupGiaPriceInventory,
  useFaSrGiaPrice,
  useFaSrGiaPriceMutations,
  useFaSrItemMasters,
  useInStockItemCodes,
} from "@/modules/fa-sr/hooks";
import {
  cardSubtotal,
  type DraftCard,
  type DraftEntry,
  emptyCard,
  emptyEntry,
  formatNum,
  fromApi,
  parseNum,
  payloadOf,
  withEntryFormulas,
} from "@/modules/fa-sr/components/gia-price-model";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { StaffEditWindowNotice } from "@/modules/fa-sr/components/staff-edit-window-notice";

export type GiaPriceDrawerRequest = {
  /** null id = create */
  id: string | null;
  mode: "view" | "edit";
};

function ReadField({
  label,
  value,
  money = false,
  strong = false,
}: {
  label: string;
  value: string | number | null | undefined;
  money?: boolean;
  strong?: boolean;
}) {
  const text =
    typeof value === "number" || value == null
      ? formatNum(value as number | null | undefined, money)
      : value;
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {trField(label)}
      </p>
      <div
        className={cn(
          "flex min-h-9 items-center rounded-md bg-muted/40 px-2.5 text-sm tabular-nums",
          strong && "font-semibold",
          typeof value === "number" && value < 0 && "text-destructive",
        )}
      >
        {text ? text : <span className="text-muted-foreground">—</span>}
      </div>
    </div>
  );
}

function Field({
  label,
  value,
  disabled,
  type = "text",
  onChange,
}: {
  label: string;
  value: string | number | null | undefined;
  disabled?: boolean;
  type?: "text" | "date" | "number";
  onChange: (raw: string) => void;
}) {
  // While focused, show the raw draft so "0." isn't collapsed to "0"
  // mid-typing; on blur the canonical parsed value re-renders.
  const [draft, setDraft] = useState<string | null>(null);
  const display =
    value == null || (typeof value === "number" && Number.isNaN(value))
      ? ""
      : String(value);
  return (
    <div className="space-y-1">
      <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {trField(label)}
      </Label>
      <Input
        type={type === "number" ? "text" : type}
        inputMode={type === "number" ? "decimal" : undefined}
        className={cn("h-9 bg-background", type === "number" && "text-right tabular-nums")}
        disabled={disabled}
        value={type === "number" && draft !== null ? draft : display}
        onFocus={type === "number" ? () => setDraft(display) : undefined}
        onChange={(e) => {
          if (type === "number") setDraft(e.target.value);
          onChange(e.target.value);
        }}
        onBlur={type === "number" ? () => setDraft(null) : undefined}
      />
    </div>
  );
}

function ComputedPill({
  label,
  value,
  money = false,
  strong = false,
}: {
  label: string;
  value: number | null | undefined;
  money?: boolean;
  strong?: boolean;
}) {
  const text = formatNum(value, money);
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {trField(label)}
      </p>
      <div
        title={trField("Calculated")}
        className={cn(
          "flex h-9 items-center justify-end rounded-md border border-dashed border-border bg-muted/50 px-2.5 text-sm tabular-nums",
          value != null && value < 0 && "text-destructive",
          strong && "font-semibold text-foreground",
        )}
      >
        {text || <span className="text-muted-foreground">—</span>}
      </div>
    </div>
  );
}

export function GiaPriceDrawer({
  request,
  onRequestClose,
  onSaved,
}: {
  request: GiaPriceDrawerRequest | null;
  onRequestClose: () => void;
  onSaved: (id: string) => void;
}) {
  const t = tStatic;

  // Keep the last request mounted while the drawer slides out.
  const [req, setReq] = useState<GiaPriceDrawerRequest | null>(request);
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [closing, setClosing] = useState(false);

  const isNew = req?.id == null;
  const editable = mode === "edit" || isNew;

  const { data, initialLoading } = useFaSrGiaPrice(visible && req?.id ? req.id : null);
  const { canEdit: staffCanEdit } = useStaffEditWindow(
    isNew ? null : data?.created_at,
  );
  const { data: itemMasters } = useFaSrItemMasters();
  const inStockCodes = useInStockItemCodes();
  const { createGiaPrice, updateGiaPrice, loading: mutating } = useFaSrGiaPriceMutations();

  const [entry, setEntry] = useState<DraftEntry | null>(null);
  const snapshot = useRef<string>("");
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);

  useEffect(() => {
    if (request) {
      setReq(request);
      setMode(request.mode);
      setClosing(false);
      if (request.id == null) {
        const fresh = emptyEntry();
        setEntry(fresh);
        snapshot.current = JSON.stringify(payloadOf(fresh));
      } else {
        setEntry(null);
      }
      const raf = requestAnimationFrame(() => setVisible(true));
      return () => cancelAnimationFrame(raf);
    }
    setVisible(false);
  }, [request]);

  useEffect(() => {
    if (!visible || isNew || !data) return;
    const loaded = fromApi(data);
    setEntry(loaded);
    snapshot.current = JSON.stringify(payloadOf(loaded));
  }, [visible, isNew, data]);

  const dirty = useMemo(
    () => !!entry && JSON.stringify(payloadOf(entry)) !== snapshot.current,
    [entry],
  );

  const close = () => {
    setVisible(false);
    setConfirmDiscard(false);
    window.setTimeout(() => {
      setReq(null);
      setEntry(null);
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

  const busy = mutating || lookingUp || saving;

  const itemCodeOptions = useMemo(() => {
    const selected = entry?.item_code?.trim() || "";
    const masterByCode = new Map(
      (itemMasters ?? []).map((item) => [item.item_code.trim(), item] as const),
    );
    const codes = [...inStockCodes].sort((a, b) => a.localeCompare(b));
    if (selected && !inStockCodes.has(selected)) codes.unshift(selected);
    return [
      { value: "", label: "Select item code…", searchKeywords: "clear none blank" },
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
  }, [itemMasters, entry?.item_code, inStockCodes]);

  if (!req) return null;

  const patchEntry = (patch: Partial<DraftEntry>) => {
    setEntry((prev) => (prev ? withEntryFormulas({ ...prev, ...patch }) : prev));
  };

  const patchCard = (cardKey: string, patch: Partial<DraftCard>) => {
    setEntry((prev) =>
      prev
        ? withEntryFormulas({
            ...prev,
            cards: prev.cards.map((card) =>
              card.clientKey === cardKey ? { ...card, ...patch } : card,
            ),
          })
        : prev,
    );
  };

  const applyLookup = async (itemCode: string) => {
    if (!entry) return;
    const code = itemCode.trim();
    if (!code) {
      patchEntry({ item_code: null, item_category: null, total_gram: null, side_diamond_value: null });
      return;
    }
    setLookingUp(true);
    try {
      const found = await lookupGiaPriceInventory(code);
      if (!found) {
        toast.error(t("faSr.itemNotFound", { code }));
        patchEntry({ item_code: code, item_category: null, total_gram: null, side_diamond_value: null });
        return;
      }
      patchEntry({
        item_code: found.item_code,
        item_category: found.item_category ?? null,
        total_gram: found.total_gram ?? null,
        side_diamond_value: found.side_diamond_value ?? null,
      });
    } finally {
      setLookingUp(false);
    }
  };

  const addCard = () => {
    if (!entry) return;
    const nextOrder =
      (entry.cards.length ? Math.max(...entry.cards.map((c) => c.sort_order || 0)) : 0) + 10;
    patchEntry({ cards: [...entry.cards, emptyCard(nextOrder)] });
  };

  const removeCard = (cardKey: string) => {
    if (!entry) return;
    if (entry.cards.length <= 1) {
      toast.error(t("faSr.keepOneCard"));
      return;
    }
    patchEntry({ cards: entry.cards.filter((c) => c.clientKey !== cardKey) });
  };

  const save = async () => {
    if (!entry || saving) return;
    setSaving(true);
    try {
      const payload = payloadOf(entry);
      const saved = entry.id
        ? await updateGiaPrice(entry.id, payload)
        : await createGiaPrice(payload);
      if (!saved) return;
      toast.success(entry.id ? "GIA price saved" : "GIA price created");
      onSaved(saved.id ?? entry.id ?? "");
      close();
    } finally {
      setSaving(false);
    }
  };

  const loadingRow = !isNew && initialLoading && !entry;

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
          "absolute right-0 top-0 flex h-full w-full max-w-4xl flex-col bg-background shadow-2xl transition-transform duration-200 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {t("faSr.giaPriceTitle")}
            </p>
            <h2 className="text-lg font-semibold text-foreground">
              {isNew
                ? t("faSr.newGiaPrice")
                : `${editable ? t("faSr.edit") : t("faSr.view")} · ${entry?.item_code?.trim() || "…"}`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!editable && entry && staffCanEdit ? (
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
          ) : !entry ? null : (
            <div className="space-y-5">
              {!isNew ? (
                <StaffEditWindowNotice createdAt={data?.created_at} />
              ) : null}
              {/* Parent item header */}
              <div className="rounded-lg border border-border/80 bg-card/60 p-4">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1">
                    <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {trField("Item Code")}
                    </Label>
                    {editable ? (
                      <SearchableSelect
                        value={entry.item_code ?? ""}
                        disabled={busy}
                        placeholder={t("faSr.selectItemCodePh")}
                        searchPlaceholder={t("faSr.searchItemCodePh")}
                        options={itemCodeOptions}
                        triggerClassName="h-9 font-medium bg-background"
                        onChange={(code) => void applyLookup(code)}
                      />
                    ) : (
                      <div className="flex min-h-9 items-center rounded-md bg-muted/40 px-2.5 text-sm font-medium">
                        {entry.item_code || <span className="text-muted-foreground">—</span>}
                      </div>
                    )}
                  </div>
                  <div className="space-y-1">
                    <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                      {trField("Register Date")}
                    </Label>
                    {editable ? (
                      <Input
                        type="date"
                        className="h-9 bg-background"
                        disabled={busy}
                        value={entry.register_date ?? ""}
                        onChange={(e) => patchEntry({ register_date: e.target.value || null })}
                      />
                    ) : (
                      <div className="flex min-h-9 items-center rounded-md bg-muted/40 px-2.5 text-sm">
                        {entry.register_date || <span className="text-muted-foreground">—</span>}
                      </div>
                    )}
                  </div>
                  <ReadField label="Item Category" value={entry.item_category} />
                  {editable ? (
                    <Field
                      label="Qty"
                      type="number"
                      disabled={busy}
                      value={entry.qty}
                      onChange={(v) => patchEntry({ qty: parseNum(v) })}
                    />
                  ) : (
                    <ReadField label="Qty" value={entry.qty} />
                  )}
                  <ComputedPill label="Total Gram" value={entry.total_gram} />
                  <ComputedPill label="ဘေးစိန်ဖိုး" value={entry.side_diamond_value} money />
                </div>
              </div>

              {/* GIA cards */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium text-foreground">{trField("GIA Cards")} <span className="text-muted-foreground">({entry.cards.length})</span>
                  </p>
                  {editable ? (
                    <Button type="button" variant="outline" size="sm" disabled={busy} onClick={addCard}>
                      <Plus className="mr-1 h-3.5 w-3.5" />
                      {t("faSr.addGiaCard")}
                    </Button>
                  ) : null}
                </div>

                {entry.cards.map((card, i) => (
                  <div
                    key={card.clientKey}
                    className="rounded-lg border border-border/80 bg-card/60 p-4"
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <p className="text-sm font-medium text-foreground">
                        Card {i + 1}
                        {card.gia_report_number ? (
                          <span className="ml-2 font-normal text-muted-foreground">
                            · {card.gia_report_number}
                          </span>
                        ) : null}
                      </p>
                      {editable ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          title={t("faSr.deleteCard")}
                          disabled={busy}
                          onClick={() => removeCard(card.clientKey)}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      ) : null}
                    </div>

                    {/* Row 1 — certificate info */}
                    <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
                      {editable ? (
                        <>
                          <Field label="GIA Report Number" disabled={busy} value={card.gia_report_number} onChange={(v) => patchCard(card.clientKey, { gia_report_number: v || null })} />
                          <Field label="GIA Date" type="date" disabled={busy} value={card.gia_date} onChange={(v) => patchCard(card.clientKey, { gia_date: v || null })} />
                          <Field label="Carat Weight" type="number" disabled={busy} value={card.carat_weight} onChange={(v) => patchCard(card.clientKey, { carat_weight: parseNum(v) })} />
                          <Field label="Colour" disabled={busy} value={card.colour_grade} onChange={(v) => patchCard(card.clientKey, { colour_grade: v || null })} />
                          <Field label="Clarity" disabled={busy} value={card.clarity_grade} onChange={(v) => patchCard(card.clientKey, { clarity_grade: v || null })} />
                          <Field label="Cut" disabled={busy} value={card.cut_grade} onChange={(v) => patchCard(card.clientKey, { cut_grade: v || null })} />
                        </>
                      ) : (
                        <>
                          <ReadField label="GIA Report Number" value={card.gia_report_number} />
                          <ReadField label="GIA Date" value={card.gia_date} />
                          <ReadField label="Carat Weight" value={card.carat_weight} />
                          <ReadField label="Colour" value={card.colour_grade} />
                          <ReadField label="Clarity" value={card.clarity_grade} />
                          <ReadField label="Cut" value={card.cut_grade} />
                        </>
                      )}
                    </div>

                    {/* Row 2 — pricing & weight */}
                    <div className="mt-3 grid gap-3 border-t border-border/60 pt-3 sm:grid-cols-3 lg:grid-cols-6">
                      <ComputedPill label="Gram" value={card.gram} />
                      {editable ? (
                        <>
                          <Field label="Rapaport Dia Price" type="number" disabled={busy} value={card.rapaport_dia_price} onChange={(v) => patchCard(card.clientKey, { rapaport_dia_price: parseNum(v) })} />
                          <Field label="$ Price" type="number" disabled={busy} value={card.dollar_price} onChange={(v) => patchCard(card.clientKey, { dollar_price: parseNum(v) })} />
                          <Field label="16 ပဲရည်စျေး" type="number" disabled={busy} value={card.pe16_price} onChange={(v) => patchCard(card.clientKey, { pe16_price: parseNum(v) })} />
                          <Field label="ရွှေဖိုး (−)" type="number" disabled={busy} value={card.gold_value_minus} onChange={(v) => patchCard(card.clientKey, { gold_value_minus: parseNum(v) })} />
                          <Field label="Other Plus" type="number" disabled={busy} value={card.other_plus} onChange={(v) => patchCard(card.clientKey, { other_plus: parseNum(v) })} />
                        </>
                      ) : (
                        <>
                          <ReadField label="Rapaport Dia Price" value={card.rapaport_dia_price} />
                          <ReadField label="$ Price" value={card.dollar_price} />
                          <ReadField label="16 ပဲရည်စျေး" value={card.pe16_price} money />
                          <ReadField label="ရွှေဖိုး (−)" value={card.gold_value_minus} money />
                          <ReadField label="Other Plus" value={card.other_plus} money />
                        </>
                      )}
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      <ComputedPill label="Dia Price Calculate" value={card.dia_price_calculate} money />
                      <ComputedPill label="GIA စိန်ဖိုး" value={card.gia_diamond_value} money />
                      <ComputedPill label="Diamond Gram" value={card.diamond_gram} />
                      <ComputedPill label="Gold Gram" value={card.gold_gram} />
                      <ComputedPill label="12 ပဲရည်စျေး" value={card.pe12_price} money />
                      <ComputedPill label="1 Gram Price" value={card.gram_price} money />
                      <ComputedPill label="ရွှေဖိုး" value={card.gold_value} money />
                      <ComputedPill label="Card Subtotal" value={cardSubtotal(card)} money strong />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Sticky footer */}
        <div className="border-t border-border/80 bg-background px-5 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm">
              <span className="text-muted-foreground">{t("faSr.totalCalcPrice")}: </span>
              <span className="font-semibold tabular-nums">
                {entry ? formatNum(entry.price, true) || "—" : "—"}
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
                  disabled={busy || !entry || !staffCanEdit}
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
          description={t("faSr.discardLostGia")}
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
