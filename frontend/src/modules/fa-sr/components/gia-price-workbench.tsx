"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  lookupGiaPriceInventory,
  useFaSrGiaPriceMutations,
  useFaSrGiaPrices,
  useFaSrItemMasters,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrGiaPrice,
  FaSrGiaPriceCard,
  FaSrGiaPriceInput,
} from "@/modules/fa-sr/types";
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
import { Eye, Loader2, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const RAPAPORT_MULTIPLIER = 100;
const CARAT_TO_DIAMOND_GRAM = 5;
const GRAM_PRICE_DIVISOR = 16.329;

type DraftCard = FaSrGiaPriceCard & { clientKey: string };

type DraftEntry = {
  id?: string;
  clientKey: string;
  sort_order: number;
  register_date: string | null;
  item_code: string | null;
  item_category: string | null;
  qty: number | null;
  total_gram: number | null;
  side_diamond_value: number | null;
  cards: DraftCard[];
  /** Excel AA — future Diamond Inventory GIA Price source */
  price: number | null;
};

function newClientKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function excelNum(
  ...parts: Array<number | null | undefined>
): number | null {
  if (parts.every((p) => p == null)) return null;
  return parts.reduce<number>((sum, p) => sum + Number(p ?? 0), 0);
}

function withCardFormulas(card: DraftCard, totalGram: number | null, cardCount: number): DraftCard {
  const count = Math.max(1, cardCount);
  const gram = totalGram == null ? null : Number(totalGram) / count;
  const diaPriceCalculate =
    card.rapaport_dia_price == null ? null : Number(card.rapaport_dia_price) * RAPAPORT_MULTIPLIER;
  const giaDiamondValue =
    card.carat_weight == null && diaPriceCalculate == null && card.dollar_price == null
      ? null
      : Number(card.carat_weight ?? 0) *
        Number(diaPriceCalculate ?? 0) *
        Number(card.dollar_price ?? 0);
  const diamondGram =
    card.carat_weight == null ? null : Number(card.carat_weight) / CARAT_TO_DIAMOND_GRAM;
  const goldGram =
    gram == null && diamondGram == null ? null : Number(gram ?? 0) - Number(diamondGram ?? 0);
  const pe12Price =
    card.pe16_price == null ? null : (Number(card.pe16_price) / 20) * 16;
  const gramPrice =
    pe12Price == null ? null : Number(pe12Price) / GRAM_PRICE_DIVISOR;
  const goldValue =
    goldGram == null && gramPrice == null
      ? null
      : Number(goldGram ?? 0) * Number(gramPrice ?? 0);
  // ရွှေဖိုး ( - ) = − ရွှေဖိုး (auto)
  const goldValueMinus = goldValue == null ? null : -Number(goldValue);

  return {
    ...card,
    gram,
    dia_price_calculate: diaPriceCalculate,
    gia_diamond_value: giaDiamondValue,
    diamond_gram: diamondGram,
    gold_gram: goldGram,
    pe12_price: pe12Price,
    gram_price: gramPrice,
    gold_value: goldValue,
    gold_value_minus: goldValueMinus,
  };
}

function withEntryFormulas(entry: DraftEntry): DraftEntry {
  const cards = entry.cards.map((card) =>
    withCardFormulas(card, entry.total_gram, entry.cards.length),
  );
  // Excel AA = Σ(Q + W − X + Z)
  // X = ရွှေဖိုး(−) = −W, so W − X = 2W (matches sheet Price e.g. 24,247,428)
  // Y (ဘေးစိန်ဖိုး) is display only — not in Price.
  let price: number | null = null;
  for (const card of cards) {
    const piece = excelNum(
      card.gia_diamond_value,
      card.gold_value,
      card.gold_value_minus == null ? null : -Number(card.gold_value_minus),
      card.other_plus,
    );
    if (piece != null) {
      price = (price ?? 0) + piece;
    }
  }
  return { ...entry, cards, price };
}

function emptyCard(sortOrder: number): DraftCard {
  return withCardFormulas(
    {
      clientKey: newClientKey("card"),
      sort_order: sortOrder,
      gia_card_qty: 1,
      gia_date: null,
      gia_report_number: null,
      carat_weight: null,
      colour_grade: null,
      clarity_grade: null,
      cut_grade: null,
      rapaport_dia_price: null,
      dollar_price: null,
      pe16_price: null,
      gold_value_minus: null,
      other_plus: null,
    },
    null,
    1,
  );
}

function emptyEntry(sortOrder: number): DraftEntry {
  return withEntryFormulas({
    clientKey: newClientKey("gia"),
    sort_order: sortOrder,
    register_date: null,
    item_code: null,
    item_category: null,
    qty: 1,
    total_gram: null,
    side_diamond_value: null,
    cards: [emptyCard(10)],
    price: null,
  });
}

function fromApi(row: FaSrGiaPrice): DraftEntry {
  const cards = (row.cards?.length ? row.cards : [{}]).map((card, i) =>
    withCardFormulas(
      {
        id: card.id,
        clientKey: card.id ?? newClientKey("card"),
        sort_order: card.sort_order ?? (i + 1) * 10,
        gia_card_qty: card.gia_card_qty ?? null,
        gia_date: card.gia_date ?? null,
        gia_report_number: card.gia_report_number ?? null,
        carat_weight: card.carat_weight ?? null,
        colour_grade: card.colour_grade ?? null,
        clarity_grade: card.clarity_grade ?? null,
        cut_grade: card.cut_grade ?? null,
        rapaport_dia_price: card.rapaport_dia_price ?? null,
        dollar_price: card.dollar_price ?? null,
        pe16_price: card.pe16_price ?? null,
        gold_value_minus: card.gold_value_minus ?? null,
        other_plus: card.other_plus ?? null,
      },
      row.total_gram ?? null,
      Math.max(1, row.cards?.length ?? 1),
    ),
  );

  return withEntryFormulas({
    id: row.id,
    clientKey: row.id,
    sort_order: row.sort_order ?? 0,
    register_date: row.register_date ?? null,
    item_code: row.item_code ?? null,
    item_category: row.item_category ?? null,
    qty: row.qty ?? null,
    total_gram: row.total_gram ?? null,
    side_diamond_value: row.side_diamond_value ?? null,
    cards,
    price: row.price ?? null,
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
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 6 });
}

function payloadOf(entry: DraftEntry): FaSrGiaPriceInput {
  return {
    sort_order: entry.sort_order,
    register_date: entry.register_date || null,
    item_code: entry.item_code || null,
    item_category: entry.item_category || null,
    qty: entry.qty,
    total_gram: entry.total_gram,
    side_diamond_value: entry.side_diamond_value,
    cards: entry.cards.map((card, i) => ({
      id: card.id,
      sort_order: card.sort_order ?? (i + 1) * 10,
      gia_card_qty: card.gia_card_qty,
      gia_date: card.gia_date || null,
      gia_report_number: card.gia_report_number || null,
      carat_weight: card.carat_weight,
      colour_grade: card.colour_grade || null,
      clarity_grade: card.clarity_grade || null,
      cut_grade: card.cut_grade || null,
      rapaport_dia_price: card.rapaport_dia_price,
      dollar_price: card.dollar_price,
      pe16_price: card.pe16_price,
      gold_value_minus: card.gold_value_minus,
      other_plus: card.other_plus,
    })),
  };
}

const ACTIONS_STICKY_HEAD =
  "!sticky !right-0 !z-50 w-[9.5rem] min-w-[9.5rem] max-w-[9.5rem] border-l border-border !bg-muted px-1 !text-center text-xs uppercase tracking-wide shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.65)]";
const ACTIONS_STICKY_CELL =
  "!sticky !right-0 !z-40 w-[9.5rem] min-w-[9.5rem] max-w-[9.5rem] border-l border-border !bg-card p-1.5 shadow-[-12px_0_16px_-12px_rgba(0,0,0,0.65)] group-hover:!bg-muted";

function displayText(value: string | null | undefined): string {
  const v = value?.trim();
  return v ? v : "—";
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

function NumInput({
  value,
  disabled,
  onChange,
  onCommit,
}: {
  value: number | null | undefined;
  disabled?: boolean;
  onChange: (n: number | null) => void;
  onCommit: (n: number | null) => void;
}) {
  return (
    <Input
      className="h-9 text-right tabular-nums"
      inputMode="decimal"
      disabled={disabled}
      value={value == null || Number.isNaN(Number(value)) ? "" : String(value)}
      onChange={(e) => onChange(parseNum(e.target.value))}
      onBlur={(e) => onCommit(parseNum(e.target.value))}
    />
  );
}

export function GiaPriceWorkbench() {
  const { t } = useI18n();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [rows, setRows] = useState<DraftEntry[]>([]);
  const [lookingUp, setLookingUp] = useState<string | null>(null);
  const [viewEntry, setViewEntry] = useState<DraftEntry | null>(null);
  const hydrated = useRef(false);

  const { data, loading, initialLoading } = useFaSrGiaPrices({ search });
  const { data: itemMasters } = useFaSrItemMasters();
  const {
    createGiaPrice,
    updateGiaPrice,
    deleteGiaPrice,
    loading: mutating,
  } = useFaSrGiaPriceMutations();

  useEffect(() => {
    if (!data) return;
    setRows(data.map(fromApi));
    hydrated.current = true;
  }, [data]);

  const busy = mutating || !!lookingUp;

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

  const replaceEntry = (clientKey: string, next: DraftEntry) => {
    setRows((prev) =>
      prev.map((row) => (row.clientKey === clientKey ? withEntryFormulas(next) : row)),
    );
  };

  const patchEntry = (clientKey: string, patch: Partial<DraftEntry>) => {
    setRows((prev) =>
      prev.map((row) =>
        row.clientKey === clientKey ? withEntryFormulas({ ...row, ...patch }) : row,
      ),
    );
  };

  const patchCard = (
    entryKey: string,
    cardKey: string,
    patch: Partial<DraftCard>,
  ) => {
    setRows((prev) =>
      prev.map((row) => {
        if (row.clientKey !== entryKey) return row;
        return withEntryFormulas({
          ...row,
          cards: row.cards.map((card) =>
            card.clientKey === cardKey ? { ...card, ...patch } : card,
          ),
        });
      }),
    );
  };

  const applyLookup = async (entry: DraftEntry, itemCode: string): Promise<DraftEntry> => {
    const code = itemCode.trim();
    if (!code) {
      const cleared = withEntryFormulas({
        ...entry,
        item_code: null,
        item_category: null,
        total_gram: null,
        side_diamond_value: null,
      });
      replaceEntry(entry.clientKey, cleared);
      return cleared;
    }

    setLookingUp(entry.clientKey);
    try {
      const found = await lookupGiaPriceInventory(code);
      if (!found) {
        toast.error(`Item code "${code}" not found in Item Master`);
        const missing = withEntryFormulas({
          ...entry,
          item_code: code,
          item_category: null,
          total_gram: null,
          side_diamond_value: null,
        });
        replaceEntry(entry.clientKey, missing);
        return missing;
      }
      const filled = withEntryFormulas({
        ...entry,
        item_code: found.item_code,
        item_category: found.item_category ?? null,
        total_gram: found.total_gram ?? null,
        side_diamond_value: found.side_diamond_value ?? null,
      });
      replaceEntry(entry.clientKey, filled);
      return filled;
    } finally {
      setLookingUp(null);
    }
  };

  const saveEntry = async (entry: DraftEntry) => {
    const payload = payloadOf(entry);
    if (entry.id) {
      const saved = await updateGiaPrice(entry.id, payload);
      if (saved) replaceEntry(entry.clientKey, fromApi(saved));
      return;
    }
    const saved = await createGiaPrice(payload);
    if (saved) replaceEntry(entry.clientKey, fromApi(saved));
  };

  const addEntry = async () => {
    const draft = emptyEntry(nextSort);
    setRows((prev) => [...prev, draft]);
    const saved = await createGiaPrice(payloadOf(draft));
    if (saved) {
      replaceEntry(draft.clientKey, fromApi(saved));
    } else {
      setRows((prev) => prev.filter((r) => r.clientKey !== draft.clientKey));
    }
  };

  const addCard = async (entry: DraftEntry) => {
    const nextOrder =
      (entry.cards.length
        ? Math.max(...entry.cards.map((c) => c.sort_order || 0))
        : 0) + 10;
    const next = withEntryFormulas({
      ...entry,
      cards: [...entry.cards, emptyCard(nextOrder)],
    });
    replaceEntry(entry.clientKey, next);
    await saveEntry(next);
  };

  const removeCard = async (entry: DraftEntry, cardKey: string) => {
    if (entry.cards.length <= 1) {
      toast.error("Keep at least one GIA card per item");
      return;
    }
    const next = withEntryFormulas({
      ...entry,
      cards: entry.cards.filter((c) => c.clientKey !== cardKey),
    });
    replaceEntry(entry.clientKey, next);
    await saveEntry(next);
  };

  const removeEntry = async (entry: DraftEntry) => {
    if (entry.id) {
      const ok = await deleteGiaPrice(entry.id);
      if (!ok) return;
    }
    setRows((prev) => prev.filter((r) => r.clientKey !== entry.clientKey));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{t("nav.faSr")}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("faSr.giaPriceTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("faSr.giaPriceDesc")}</p>
        </div>
        <Button onClick={() => void addEntry()} disabled={busy}>
          <Plus className="mr-1 h-4 w-4" />
          {t("common.add")}
        </Button>
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="gia-search">{t("common.search")}</Label>
          <Input
            id="gia-search"
            placeholder="Item code / GIA report / Colour / Clarity"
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
        className="min-w-[120rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-22rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader className="[&_th]:z-[1]">
          <TableRow className="hover:bg-transparent">
            {[
              ["Register Date", "7.5rem"],
              ["Item Code", "8.5rem"],
              ["Item Category", "8rem"],
              ["Qty", "4.5rem"],
              ["Total Gram", "6rem"],
              ["Gram", "5.5rem"],
              ["GIA Card Qty", "5.5rem"],
              ["GIA Date", "7.5rem"],
              ["GIA Report Number", "9rem"],
              ["Carat Weight", "6rem"],
              ["Colour Grade", "5.5rem"],
              ["Clarity Grade", "5.5rem"],
              ["Cut Grade", "8rem"],
              ["Rapaport Dia Price", "6.5rem"],
              ["Dia Price Calculate", "6.5rem"],
              ["$ Price", "5.5rem"],
              ["GIA စိန်ဖိုး", "7rem"],
              ["Diamond Gram", "6rem"],
              ["Gold Gram", "5.5rem"],
              ["16 ပဲရည်စျေး", "7rem"],
              ["12 ပဲရည်စျေး", "7rem"],
              ["1 Gram Price", "6.5rem"],
              ["ရွှေဖိုး", "6.5rem"],
              ["ရွှေဖိုး ( - )", "6.5rem"],
              ["ဘေးစိန်ဖိုး", "7rem"],
              ["Other Plus", "5.5rem"],
              ["Price", "7.5rem"],
            ].map(([label, width]) => (
              <TableHead
                key={label}
                className="border-r text-center text-[11px] uppercase tracking-wide"
                style={{ minWidth: width }}
              >
                {label}
              </TableHead>
            ))}
            <TableHead className={cn(ACTIONS_STICKY_HEAD, "!top-0 align-middle")}>
              {t("common.actions")}
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {initialLoading && !hydrated.current ? (
            <TableRow>
              <TableCell colSpan={28} className="py-16 text-center text-muted-foreground">
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                {t("common.loading")}
              </TableCell>
            </TableRow>
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={28} className="py-16 text-center text-muted-foreground">
                {t("common.noData")} — click Add to start a GIA calculator row.
              </TableCell>
            </TableRow>
          ) : (
            rows.flatMap((entry) =>
              entry.cards.map((card, cardIndex) => {
                const isFirst = cardIndex === 0;
                const looking = lookingUp === entry.clientKey;
                return (
                  <TableRow key={`${entry.clientKey}-${card.clientKey}`} className="group">
                    <TableCell className="border-r p-1.5">
                      {isFirst ? (
                        <Input
                          type="date"
                          className="h-9"
                          value={entry.register_date ?? ""}
                          disabled={busy}
                          onChange={(e) =>
                            patchEntry(entry.clientKey, {
                              register_date: e.target.value || null,
                            })
                          }
                          onBlur={(e) => {
                            const next = withEntryFormulas({
                              ...entry,
                              register_date: e.target.value || null,
                            });
                            void saveEntry(next);
                          }}
                        />
                      ) : (
                        <div className="h-9 bg-muted/20" />
                      )}
                    </TableCell>
                    <TableCell className="border-r p-1.5 min-w-[12rem]">
                      {isFirst ? (
                        <>
                          <SearchableSelect
                            value={entry.item_code ?? ""}
                            disabled={busy}
                            placeholder="Select item code…"
                            searchPlaceholder="Search item code / name…"
                            options={itemCodeOptions}
                            triggerClassName="h-9 font-medium"
                            onChange={(code) => {
                              void (async () => {
                                const next = await applyLookup(
                                  { ...entry, item_code: code || null },
                                  code,
                                );
                                await saveEntry(next);
                              })();
                            }}
                          />
                          {looking ? (
                            <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                              <Loader2 className="h-3 w-3 animate-spin" />
                              VLOOKUP…
                            </p>
                          ) : null}
                        </>
                      ) : (
                        <div className="h-9 bg-muted/20" />
                      )}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? (
                        <div className="flex h-9 items-center rounded-md border border-transparent bg-muted/40 px-2 text-sm">
                          {entry.item_category?.trim() ? (
                            entry.item_category
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </div>
                      ) : (
                        <div className="h-9 bg-muted/20" />
                      )}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? (
                        <NumInput
                          value={entry.qty}
                          disabled={busy}
                          onChange={(n) => patchEntry(entry.clientKey, { qty: n })}
                          onCommit={(n) => {
                            const next = withEntryFormulas({ ...entry, qty: n });
                            void saveEntry(next);
                          }}
                        />
                      ) : (
                        <div className="h-9 bg-muted/20" />
                      )}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? (
                        <ReadonlyNum value={entry.total_gram} />
                      ) : (
                        <div className="h-9 bg-muted/20" />
                      )}
                    </TableCell>

                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gram} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <NumInput
                        value={card.gia_card_qty}
                        disabled={busy}
                        onChange={(n) =>
                          patchCard(entry.clientKey, card.clientKey, { gia_card_qty: n })
                        }
                        onCommit={(n) => {
                          const next = withEntryFormulas({
                            ...entry,
                            cards: entry.cards.map((c) =>
                              c.clientKey === card.clientKey ? { ...c, gia_card_qty: n } : c,
                            ),
                          });
                          void saveEntry(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <Input
                        type="date"
                        className="h-9"
                        value={card.gia_date ?? ""}
                        disabled={busy}
                        onChange={(e) =>
                          patchCard(entry.clientKey, card.clientKey, {
                            gia_date: e.target.value || null,
                          })
                        }
                        onBlur={(e) => {
                          const next = withEntryFormulas({
                            ...entry,
                            cards: entry.cards.map((c) =>
                              c.clientKey === card.clientKey
                                ? { ...c, gia_date: e.target.value || null }
                                : c,
                            ),
                          });
                          void saveEntry(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <Input
                        className="h-9"
                        value={card.gia_report_number ?? ""}
                        disabled={busy}
                        onChange={(e) =>
                          patchCard(entry.clientKey, card.clientKey, {
                            gia_report_number: e.target.value,
                          })
                        }
                        onBlur={(e) => {
                          const next = withEntryFormulas({
                            ...entry,
                            cards: entry.cards.map((c) =>
                              c.clientKey === card.clientKey
                                ? { ...c, gia_report_number: e.target.value }
                                : c,
                            ),
                          });
                          void saveEntry(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <NumInput
                        value={card.carat_weight}
                        disabled={busy}
                        onChange={(n) =>
                          patchCard(entry.clientKey, card.clientKey, { carat_weight: n })
                        }
                        onCommit={(n) => {
                          const next = withEntryFormulas({
                            ...entry,
                            cards: entry.cards.map((c) =>
                              c.clientKey === card.clientKey ? { ...c, carat_weight: n } : c,
                            ),
                          });
                          void saveEntry(next);
                        }}
                      />
                    </TableCell>
                    {(
                      [
                        ["colour_grade", card.colour_grade],
                        ["clarity_grade", card.clarity_grade],
                        ["cut_grade", card.cut_grade],
                      ] as const
                    ).map(([key, value]) => (
                      <TableCell key={key} className="border-r p-1.5">
                        <Input
                          className="h-9"
                          value={value ?? ""}
                          disabled={busy}
                          onChange={(e) =>
                            patchCard(entry.clientKey, card.clientKey, {
                              [key]: e.target.value,
                            })
                          }
                          onBlur={(e) => {
                            const next = withEntryFormulas({
                              ...entry,
                              cards: entry.cards.map((c) =>
                                c.clientKey === card.clientKey
                                  ? { ...c, [key]: e.target.value }
                                  : c,
                              ),
                            });
                            void saveEntry(next);
                          }}
                        />
                      </TableCell>
                    ))}
                    <TableCell className="border-r p-1.5">
                      <NumInput
                        value={card.rapaport_dia_price}
                        disabled={busy}
                        onChange={(n) =>
                          patchCard(entry.clientKey, card.clientKey, {
                            rapaport_dia_price: n,
                          })
                        }
                        onCommit={(n) => {
                          const next = withEntryFormulas({
                            ...entry,
                            cards: entry.cards.map((c) =>
                              c.clientKey === card.clientKey
                                ? { ...c, rapaport_dia_price: n }
                                : c,
                            ),
                          });
                          void saveEntry(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.dia_price_calculate} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <NumInput
                        value={card.dollar_price}
                        disabled={busy}
                        onChange={(n) =>
                          patchCard(entry.clientKey, card.clientKey, { dollar_price: n })
                        }
                        onCommit={(n) => {
                          const next = withEntryFormulas({
                            ...entry,
                            cards: entry.cards.map((c) =>
                              c.clientKey === card.clientKey ? { ...c, dollar_price: n } : c,
                            ),
                          });
                          void saveEntry(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gia_diamond_value} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.diamond_gram} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gold_gram} />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <NumInput
                        value={card.pe16_price}
                        disabled={busy}
                        onChange={(n) =>
                          patchCard(entry.clientKey, card.clientKey, { pe16_price: n })
                        }
                        onCommit={(n) => {
                          const next = withEntryFormulas({
                            ...entry,
                            cards: entry.cards.map((c) =>
                              c.clientKey === card.clientKey ? { ...c, pe16_price: n } : c,
                            ),
                          });
                          void saveEntry(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.pe12_price} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gram_price} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gold_value} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <ReadonlyNum value={card.gold_value_minus} money />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? (
                        <ReadonlyNum value={entry.side_diamond_value} money />
                      ) : (
                        <div className="h-9 bg-muted/20" />
                      )}
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      <NumInput
                        value={card.other_plus}
                        disabled={busy}
                        onChange={(n) =>
                          patchCard(entry.clientKey, card.clientKey, { other_plus: n })
                        }
                        onCommit={(n) => {
                          const next = withEntryFormulas({
                            ...entry,
                            cards: entry.cards.map((c) =>
                              c.clientKey === card.clientKey ? { ...c, other_plus: n } : c,
                            ),
                          });
                          void saveEntry(next);
                        }}
                      />
                    </TableCell>
                    <TableCell className="border-r p-1.5">
                      {isFirst ? (
                        <ReadonlyNum value={entry.price} money className="font-semibold" />
                      ) : (
                        <div className="h-9 bg-muted/20" />
                      )}
                    </TableCell>
                    <TableCell className={cn(ACTIONS_STICKY_CELL, "align-middle")}>
                      <div className="flex h-9 items-center justify-center gap-0.5">
                        {isFirst ? (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={busy}
                            title="View row"
                            onClick={() => setViewEntry(entry)}
                            aria-label={`View ${entry.item_code || "GIA row"}`}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        ) : null}
                        {isFirst ? (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8"
                            disabled={busy}
                            title="Add GIA card"
                            onClick={() => void addCard(entry)}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                        ) : null}
                        {entry.cards.length > 1 ? (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive"
                            disabled={busy}
                            title="Remove GIA card"
                            onClick={() => void removeCard(entry, card.clientKey)}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        ) : null}
                        {isFirst ? (
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            className="h-8 w-8 text-destructive"
                            disabled={busy}
                            title="Delete item row"
                            onClick={() => void removeEntry(entry)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        ) : null}
                      </div>
                    </TableCell>
                  </TableRow>
                );
              }),
            )
          )}
        </TableBody>
      </Table>

      <Dialog
        open={!!viewEntry}
        onOpenChange={(open) => {
          if (!open) setViewEntry(null);
        }}
      >
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-4xl" showCloseButton>
          <DialogHeader>
            <DialogTitle>
              {t("common.view")}{" "}
              {viewEntry?.item_code?.trim() || t("faSr.giaPriceTitle")}
            </DialogTitle>
            <DialogDescription>
              Full GIA price row — item fields, each GIA card, and final Price.
            </DialogDescription>
          </DialogHeader>

          {viewEntry ? (
            <div className="space-y-5 py-1">
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <ViewField label="Register Date" value={viewEntry.register_date} />
                <ViewField label="Item Code" value={viewEntry.item_code} />
                <ViewField label="Item Category" value={viewEntry.item_category} />
                <ViewField label="Qty" value={viewEntry.qty} />
                <ViewField label="Total Gram" value={viewEntry.total_gram} />
                <ViewField label="ဘေးစိန်ဖိုး" value={viewEntry.side_diamond_value} money />
                <ViewField label="Price" value={viewEntry.price} money />
              </div>

              {viewEntry.cards.map((card, index) => (
                <div
                  key={card.clientKey}
                  className="space-y-3 rounded-xl border border-border/70 p-3"
                >
                  <h3 className="text-sm font-semibold tracking-tight">
                    GIA Card {index + 1}
                  </h3>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <ViewField label="Gram" value={card.gram} />
                    <ViewField label="GIA Card Qty" value={card.gia_card_qty} />
                    <ViewField label="GIA Date" value={card.gia_date} />
                    <ViewField label="GIA Report Number" value={card.gia_report_number} />
                    <ViewField label="Carat Weight" value={card.carat_weight} />
                    <ViewField label="Colour Grade" value={card.colour_grade} />
                    <ViewField label="Clarity Grade" value={card.clarity_grade} />
                    <ViewField label="Cut Grade" value={card.cut_grade} />
                    <ViewField label="Rapaport Dia Price" value={card.rapaport_dia_price} />
                    <ViewField label="Dia Price Calculate" value={card.dia_price_calculate} />
                    <ViewField label="$ Price" value={card.dollar_price} />
                    <ViewField label="GIA စိန်ဖိုး" value={card.gia_diamond_value} money />
                    <ViewField label="Diamond Gram" value={card.diamond_gram} />
                    <ViewField label="Gold Gram" value={card.gold_gram} />
                    <ViewField label="16 ပဲရည်စျေး" value={card.pe16_price} money />
                    <ViewField label="12 ပဲရည်စျေး" value={card.pe12_price} money />
                    <ViewField label="1 Gram Price" value={card.gram_price} money />
                    <ViewField label="ရွှေဖိုး" value={card.gold_value} money />
                    <ViewField label="ရွှေဖိုး ( - )" value={card.gold_value_minus} money />
                    <ViewField label="Other Plus" value={card.other_plus} money />
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setViewEntry(null)}>
              {t("common.close")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
