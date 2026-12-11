import type {
  FaSrGiaPrice,
  FaSrGiaPriceCard,
  FaSrGiaPriceInput,
} from "@/modules/fa-sr/types";

export const RAPAPORT_MULTIPLIER = 100;
export const CARAT_TO_DIAMOND_GRAM = 5;
export const GRAM_PRICE_DIVISOR = 16.329;

export type DraftCard = FaSrGiaPriceCard & {
  clientKey: string;
  /** True once the user types a manual ရွှေဖိုး(−) value — stops the auto −W default. */
  minus_overridden?: boolean;
};

export type DraftEntry = {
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
  /** Excel AA */
  price: number | null;
};

export const GIA_SHEET_COLUMNS: Array<{ label: string; width: string }> = [
  { label: "Register Date", width: "7.5rem" },
  { label: "Item Code", width: "8.5rem" },
  { label: "Item Category", width: "8rem" },
  { label: "Qty", width: "4.5rem" },
  { label: "Total Gram", width: "6rem" },
  { label: "Gram", width: "5.5rem" },
  { label: "GIA Card Qty", width: "5.5rem" },
  { label: "GIA Date", width: "7.5rem" },
  { label: "GIA Report Number", width: "9rem" },
  { label: "Carat Weight", width: "6rem" },
  { label: "Colour Grade", width: "5.5rem" },
  { label: "Clarity Grade", width: "5.5rem" },
  { label: "Cut Grade", width: "8rem" },
  { label: "Rapaport Dia Price", width: "6.5rem" },
  { label: "Dia Price Calculate", width: "6.5rem" },
  { label: "$ Price", width: "5.5rem" },
  { label: "GIA စိန်ဖိုး", width: "7rem" },
  { label: "Diamond Gram", width: "6rem" },
  { label: "Gold Gram", width: "5.5rem" },
  { label: "16 ပဲရည်စျေး", width: "7rem" },
  { label: "12 ပဲရည်စျေး", width: "7rem" },
  { label: "1 Gram Price", width: "6.5rem" },
  { label: "ရွှေဖိုး", width: "6.5rem" },
  { label: "ရွှေဖိုး ( - )", width: "6.5rem" },
  { label: "ဘေးစိန်ဖိုး", width: "7rem" },
  { label: "Other Plus", width: "5.5rem" },
  { label: "Price", width: "7.5rem" },
];

export function newClientKey(prefix: string) {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function excelNum(...parts: Array<number | null | undefined>): number | null {
  if (parts.every((p) => p == null)) return null;
  return parts.reduce<number>((sum, p) => sum + Number(p ?? 0), 0);
}

export function withCardFormulas(
  card: DraftCard,
  totalGram: number | null,
  cardCount: number,
): DraftCard {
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
  // Excel column X is a manual deduction; default to −W until the user types one.
  const goldValueMinus = card.minus_overridden
    ? card.gold_value_minus ?? null
    : goldValue == null
      ? null
      : -Number(goldValue);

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

/** Per-card contribution to the item price (Excel: dia + gold − gold(-) + other). */
export function cardSubtotal(card: DraftCard): number | null {
  return excelNum(
    card.gia_diamond_value,
    card.gold_value,
    card.gold_value_minus == null ? null : -Number(card.gold_value_minus),
    card.other_plus,
  );
}

export function withEntryFormulas(entry: DraftEntry): DraftEntry {
  const cards = entry.cards.map((card) =>
    withCardFormulas(card, entry.total_gram, entry.cards.length),
  );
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

export function emptyCard(sortOrder: number): DraftCard {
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

export function emptyEntry(sortOrder = 10): DraftEntry {
  const today = new Date().toISOString().slice(0, 10);
  return withEntryFormulas({
    clientKey: newClientKey("gia"),
    sort_order: sortOrder,
    register_date: today,
    item_code: null,
    item_category: null,
    qty: 1,
    total_gram: null,
    side_diamond_value: null,
    cards: [emptyCard(10)],
    price: null,
  });
}

export function fromApi(row: FaSrGiaPrice): DraftEntry {
  const cards = (row.cards?.length ? row.cards : [{}]).map((card, i) => {
    const cardCount = Math.max(1, row.cards?.length ?? 1);
    const base = {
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
    };
    // Stored X equal to the auto −W keeps tracking; anything else is a manual value.
    const auto = withCardFormulas(
      { ...base, gold_value_minus: null },
      row.total_gram ?? null,
      cardCount,
    );
    const overridden =
      base.gold_value_minus != null &&
      Number(base.gold_value_minus) !== Number(auto.gold_value_minus ?? null);
    return withCardFormulas(
      { ...base, minus_overridden: overridden },
      row.total_gram ?? null,
      cardCount,
    );
  });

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

export function parseNum(raw: string): number | null {
  const v = raw.trim().replace(/,/g, "");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

export function formatNum(value: number | null | undefined, money = false): string {
  if (value == null || Number.isNaN(Number(value))) return "";
  if (money) {
    return Number(value).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 6 });
}

export function payloadOf(entry: DraftEntry): FaSrGiaPriceInput {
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

export function giaPriceDetailPath(
  id: string | "new",
  mode: "view" | "edit" = "view",
) {
  if (id === "new") return "/dashboard/fa-sr/gia-price/new";
  return `/dashboard/fa-sr/gia-price/${id}?mode=${mode}`;
}
