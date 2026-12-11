"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  lookupGiaPriceInventory,
  useFaSrGiaPrice,
  useFaSrGiaPriceMutations,
  useFaSrItemMasters,
  useInStockItemCodes,
} from "@/modules/fa-sr/hooks";
import {
  type DraftCard,
  type DraftEntry,
  emptyCard,
  emptyEntry,
  formatNum,
  fromApi,
  GIA_SHEET_COLUMNS,
  giaPriceDetailPath,
  parseNum,
  payloadOf,
  withEntryFormulas,
} from "@/modules/fa-sr/components/gia-price-model";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ArrowLeft, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { trField, useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const GIA_LIST_PATH = "/dashboard/fa-sr/gia-price";

function FormulaCell({
  value,
  money = false,
  strong = false,
}: {
  value: number | null | undefined;
  money?: boolean;
  strong?: boolean;
}) {
  const text = formatNum(value, money);
  return (
    <div
      className={cn(
        "flex h-9 items-center rounded-md border border-transparent bg-muted/50 px-2 text-right text-sm tabular-nums",
        value != null && value < 0 && "text-destructive",
        strong && "font-semibold",
      )}
      title={trField("Calculated")}
    >
      {text || <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function TextCell({ value }: { value: string | null | undefined }) {
  const text = value?.trim();
  return (
    <div className="flex min-h-9 items-center rounded-md border border-transparent bg-muted/40 px-2 text-sm">
      {text ? text : <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function EmptySpan() {
  return <div className="h-9 bg-muted/15" />;
}

function SheetInput({
  value,
  disabled,
  type = "text",
  onChange,
}: {
  value: string | number | null | undefined;
  disabled?: boolean;
  type?: "text" | "date" | "number";
  onChange: (raw: string) => void;
}) {
  return (
    <Input
      type={type === "number" ? "text" : type}
      inputMode={type === "number" ? "decimal" : undefined}
      className={cn("h-9", type === "number" && "text-right tabular-nums")}
      disabled={disabled}
      value={value == null || (typeof value === "number" && Number.isNaN(value)) ? "" : String(value)}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function GiaPriceSheet({
  id,
  mode,
}: {
  id: string | null;
  mode: "view" | "edit";
}) {
  const { t } = useI18n();
  const router = useRouter();
  const isNew = !id;
  const editable = mode === "edit" || isNew;

  const { data, initialLoading, error } = useFaSrGiaPrice(id);
  const { data: itemMasters } = useFaSrItemMasters();
  const inStockCodes = useInStockItemCodes();
  const { createGiaPrice, updateGiaPrice, loading: mutating } = useFaSrGiaPriceMutations();

  const [entry, setEntry] = useState<DraftEntry | null>(isNew ? emptyEntry() : null);
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deleteCardKey, setDeleteCardKey] = useState<string | null>(null);

  useEffect(() => {
    if (isNew) return;
    if (!data) return;
    setEntry(fromApi(data));
  }, [data, isNew]);

  const busy = mutating || lookingUp || saving;

  const itemCodeOptions = useMemo(() => {
    const selected = entry?.item_code?.trim() || "";
    const masterByCode = new Map(
      (itemMasters ?? []).map((item) => [item.item_code.trim(), item] as const),
    );
    const codes = [...inStockCodes].sort((a, b) => a.localeCompare(b));
    if (selected && !inStockCodes.has(selected)) {
      codes.unshift(selected);
    }
    return [
      { value: "", label: t("faSr.selectItemCodePh"), searchKeywords: "clear none blank" },
      ...codes.map((code) => {
        const master = masterByCode.get(code);
        return {
          value: code,
          label: code,
          searchKeywords: [
            code,
            master?.item_name,
            master?.item_category,
            master?.item_group,
            master?.item_type,
          ]
            .filter(Boolean)
            .join(" "),
        };
      }),
    ];
  }, [itemMasters, entry?.item_code, inStockCodes]);

  const patchEntry = (patch: Partial<DraftEntry>) => {
    setEntry((prev) => (prev ? withEntryFormulas({ ...prev, ...patch }) : prev));
  };

  const patchCard = (cardKey: string, patch: Partial<DraftCard>) => {
    setEntry((prev) => {
      if (!prev) return prev;
      return withEntryFormulas({
        ...prev,
        cards: prev.cards.map((card) =>
          card.clientKey === cardKey ? { ...card, ...patch } : card,
        ),
      });
    });
  };

  const applyLookup = async (itemCode: string) => {
    if (!entry) return;
    const code = itemCode.trim();
    if (!code) {
      patchEntry({
        item_code: null,
        item_category: null,
        total_gram: null,
        side_diamond_value: null,
      });
      return;
    }
    setLookingUp(true);
    try {
      const found = await lookupGiaPriceInventory(code);
      if (!found) {
        toast.error(t("faSr.itemNotFound", { code }));
        patchEntry({
          item_code: code,
          item_category: null,
          total_gram: null,
          side_diamond_value: null,
        });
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
      (entry.cards.length
        ? Math.max(...entry.cards.map((c) => c.sort_order || 0))
        : 0) + 10;
    patchEntry({ cards: [...entry.cards, emptyCard(nextOrder)] });
  };

  const confirmRemoveCard = () => {
    if (!entry || !deleteCardKey) return;
    if (entry.cards.length <= 1) {
      toast.error(t("faSr.keepOneCard"));
      setDeleteCardKey(null);
      return;
    }
    patchEntry({
      cards: entry.cards.filter((c) => c.clientKey !== deleteCardKey),
    });
    setDeleteCardKey(null);
  };

  const save = async () => {
    if (!entry || saving) return;
    setSaving(true);
    try {
      const payload = payloadOf(entry);
      if (entry.id) {
        const saved = await updateGiaPrice(entry.id, payload);
        if (!saved) return;
        setEntry(fromApi(saved));
        toast.success(t("faSr.giaSaved"));
        return;
      }
      const saved = await createGiaPrice(payload);
      if (!saved) return;
      toast.success(t("faSr.giaCreated"));
      router.replace(giaPriceDetailPath(saved.id, "edit"));
    } finally {
      setSaving(false);
    }
  };

  const titleCode = entry?.item_code?.trim() || "—";
  const heading =
    mode === "view" && !isNew
      ? t("faSr.viewGiaFor", { code: titleCode })
      : t("faSr.editGiaFor", { code: titleCode });

  if (!isNew && initialLoading && !entry) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        {t("common.loading")}
      </div>
    );
  }

  if (!isNew && error && !entry) {
    return (
      <div className="rounded-xl border border-border/80 bg-card p-8 text-center text-muted-foreground">
        {t("faSr.giaLoadFailed")}
      </div>
    );
  }

  if (!entry) return null;

  return (
    <div className="space-y-5">
      <Link
        href={GIA_LIST_PATH}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Return to {t("faSr.giaPriceTitle")}
      </Link>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{t("faSr.giaPriceTitle")}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">{heading}</h1>
          <p className="text-sm text-muted-foreground">
            Excel-style sheet — shaded cells are calculated from formulas.{" "}
            {editable ? t("faSr.giaEditHint") : t("faSr.giaReadonlyHint")}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable ? (
            <>
              <Button type="button" variant="outline" disabled={busy} onClick={addCard}>
                <Plus className="mr-1 h-4 w-4" />
                {t("faSr.addGiaCard")}
              </Button>
              <Button type="button" disabled={busy} onClick={() => void save()}>
                {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                {t("common.save")}
              </Button>
            </>
          ) : entry.id ? (
            <Button
              type="button"
              onClick={() => router.push(giaPriceDetailPath(entry.id!, "edit"))}
            >
              <Pencil className="mr-1.5 h-4 w-4" />
              {t("common.edit")}
            </Button>
          ) : null}
        </div>
      </div>

      <Table
        className="min-w-[120rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-14rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader className="[&_th]:z-[30]">
          <TableRow className="hover:bg-transparent">
            {GIA_SHEET_COLUMNS.map((col) => (
              <TableHead
                key={trField(col.label)}
                className="border-r text-center text-[11px] uppercase tracking-wide"
                style={{ minWidth: col.width }}
              >
                {trField(col.label)}
              </TableHead>
            ))}
            {editable ? (
              <TableHead className="sticky right-0 z-[30] w-[6.5rem] min-w-[6.5rem] border-l !bg-muted text-center text-[11px] uppercase tracking-wide">
                {trField("Card")}
              </TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {entry.cards.map((card, cardIndex) => {
            const isFirst = cardIndex === 0;
            return (
              <TableRow key={card.clientKey} className="group">
                <TableCell className="border-r p-1.5">
                  {isFirst ? (
                    editable ? (
                      <SheetInput
                        type="date"
                        disabled={busy}
                        value={entry.register_date}
                        onChange={(v) => patchEntry({ register_date: v || null })}
                      />
                    ) : (
                      <TextCell value={entry.register_date} />
                    )
                  ) : (
                    <EmptySpan />
                  )}
                </TableCell>
                <TableCell className="min-w-[12rem] border-r p-1.5">
                  {isFirst ? (
                    editable ? (
                      <SearchableSelect
                        value={entry.item_code ?? ""}
                        disabled={busy}
                        placeholder={t("faSr.selectItemCodePh")}
                        searchPlaceholder="Search item code / name…"
                        options={itemCodeOptions}
                        triggerClassName="h-9 font-medium"
                        onChange={(code) => void applyLookup(code)}
                      />
                    ) : (
                      <TextCell value={entry.item_code} />
                    )
                  ) : (
                    <EmptySpan />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {isFirst ? <TextCell value={entry.item_category} /> : <EmptySpan />}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {isFirst ? (
                    editable ? (
                      <SheetInput
                        type="number"
                        disabled={busy}
                        value={entry.qty}
                        onChange={(v) => patchEntry({ qty: parseNum(v) })}
                      />
                    ) : (
                      <FormulaCell value={entry.qty} />
                    )
                  ) : (
                    <EmptySpan />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {isFirst ? <FormulaCell value={entry.total_gram} /> : <EmptySpan />}
                </TableCell>

                <TableCell className="border-r p-1.5">
                  <FormulaCell value={card.gram} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {editable ? (
                    <SheetInput
                      type="number"
                      disabled={busy}
                      value={card.gia_card_qty}
                      onChange={(v) => patchCard(card.clientKey, { gia_card_qty: parseNum(v) })}
                    />
                  ) : (
                    <FormulaCell value={card.gia_card_qty} />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {editable ? (
                    <SheetInput
                      type="date"
                      disabled={busy}
                      value={card.gia_date}
                      onChange={(v) => patchCard(card.clientKey, { gia_date: v || null })}
                    />
                  ) : (
                    <TextCell value={card.gia_date} />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {editable ? (
                    <SheetInput
                      disabled={busy}
                      value={card.gia_report_number}
                      onChange={(v) =>
                        patchCard(card.clientKey, { gia_report_number: v || null })
                      }
                    />
                  ) : (
                    <TextCell value={card.gia_report_number} />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {editable ? (
                    <SheetInput
                      type="number"
                      disabled={busy}
                      value={card.carat_weight}
                      onChange={(v) =>
                        patchCard(card.clientKey, { carat_weight: parseNum(v) })
                      }
                    />
                  ) : (
                    <FormulaCell value={card.carat_weight} />
                  )}
                </TableCell>
                {(
                  [
                    ["colour_grade", card.colour_grade],
                    ["clarity_grade", card.clarity_grade],
                    ["cut_grade", card.cut_grade],
                  ] as const
                ).map(([key, value]) => (
                  <TableCell key={key} className="border-r p-1.5">
                    {editable ? (
                      <SheetInput
                        disabled={busy}
                        value={value}
                        onChange={(v) => patchCard(card.clientKey, { [key]: v || null })}
                      />
                    ) : (
                      <TextCell value={value} />
                    )}
                  </TableCell>
                ))}
                <TableCell className="border-r p-1.5">
                  {editable ? (
                    <SheetInput
                      type="number"
                      disabled={busy}
                      value={card.rapaport_dia_price}
                      onChange={(v) =>
                        patchCard(card.clientKey, { rapaport_dia_price: parseNum(v) })
                      }
                    />
                  ) : (
                    <FormulaCell value={card.rapaport_dia_price} />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <FormulaCell value={card.dia_price_calculate} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {editable ? (
                    <SheetInput
                      type="number"
                      disabled={busy}
                      value={card.dollar_price}
                      onChange={(v) =>
                        patchCard(card.clientKey, { dollar_price: parseNum(v) })
                      }
                    />
                  ) : (
                    <FormulaCell value={card.dollar_price} />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <FormulaCell value={card.gia_diamond_value} money />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <FormulaCell value={card.diamond_gram} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <FormulaCell value={card.gold_gram} />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {editable ? (
                    <SheetInput
                      type="number"
                      disabled={busy}
                      value={card.pe16_price}
                      onChange={(v) =>
                        patchCard(card.clientKey, { pe16_price: parseNum(v) })
                      }
                    />
                  ) : (
                    <FormulaCell value={card.pe16_price} money />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <FormulaCell value={card.pe12_price} money />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <FormulaCell value={card.gram_price} money />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <FormulaCell value={card.gold_value} money />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {editable ? (
                    <SheetInput
                      type="number"
                      disabled={busy}
                      value={card.gold_value_minus}
                      onChange={(v) =>
                        patchCard(card.clientKey, { gold_value_minus: parseNum(v) })
                      }
                    />
                  ) : (
                    <FormulaCell value={card.gold_value_minus} money />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {isFirst ? (
                    <FormulaCell value={entry.side_diamond_value} money />
                  ) : (
                    <EmptySpan />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {editable ? (
                    <SheetInput
                      type="number"
                      disabled={busy}
                      value={card.other_plus}
                      onChange={(v) =>
                        patchCard(card.clientKey, { other_plus: parseNum(v) })
                      }
                    />
                  ) : (
                    <FormulaCell value={card.other_plus} money />
                  )}
                </TableCell>
                <TableCell className="border-r p-1.5">
                  {isFirst ? (
                    <FormulaCell value={entry.price} money strong />
                  ) : (
                    <EmptySpan />
                  )}
                </TableCell>
                {editable ? (
                  <TableCell className="sticky right-0 z-[20] w-[6.5rem] min-w-[6.5rem] border-l !bg-card p-1.5 group-hover:!bg-muted">
                    <div className="flex h-9 items-center justify-center">
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        className="h-8 w-8 text-destructive"
                        disabled={busy || entry.cards.length <= 1}
                        title={t("faSr.removeGiaCard")}
                        onClick={() => setDeleteCardKey(card.clientKey)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                ) : null}
              </TableRow>
            );
          })}
        </TableBody>
      </Table>

      <DeleteConfirmDialog
        open={!!deleteCardKey}
        onOpenChange={(open) => {
          if (!open) setDeleteCardKey(null);
        }}
        label={entry.item_code}
        description={t("faSr.removeCardDesc")}
        busy={false}
        onConfirm={confirmRemoveCard}
      />
    </div>
  );
}
