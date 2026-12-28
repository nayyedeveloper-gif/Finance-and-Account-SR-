import { decompose } from "@/modules/fa-sr/components/gold-adjustment-model";
import { normalizeBurmeseNrc } from "@/modules/fa-sr/nrc-data";
import { normalizePhone, PHONE_CHARS } from "@/modules/fa-sr/phone";
import type {
  FaSrSalesInvoice,
  FaSrSalesInvoiceInput,
  FaSrSalesInvoicePayment,
} from "@/modules/fa-sr/types";

export const GRAM_PER_KYAT = 16.329;
export const CARAT_TO_GRAM = 0.2;

export { decompose };

/** Excel: ((((ywe/8)+pe)/16)+kyat)*16.329 ; null when all parts blank. */
export function gramOf(
  kyat: number | null | undefined,
  pe: number | null | undefined,
  ywe: number | null | undefined,
): number | null {
  if (kyat == null && pe == null && ywe == null) return null;
  return Number(
    (
      ((Number(ywe ?? 0) / 8 + Number(pe ?? 0)) / 16 + Number(kyat ?? 0)) *
      GRAM_PER_KYAT
    ).toFixed(3),
  );
}

/** Same conversion without the 3-decimal display rounding. */
export function exactGramOf(
  kyat: number | null | undefined,
  pe: number | null | undefined,
  ywe: number | null | undefined,
): number | null {
  if (kyat == null && pe == null && ywe == null) return null;
  return Number(
    (
      ((Number(ywe ?? 0) / 8 + Number(pe ?? 0)) / 16 + Number(kyat ?? 0)) *
      GRAM_PER_KYAT
    ).toFixed(10),
  );
}

/** AC Gold and Shan Shan NK price from the full converted gram. */
export function usesExactGoldGram(metal: string | null | undefined): boolean {
  return metal === "gold-ac" || metal === "gold-nk";
}

export function gramOfForMetal(
  metal: string | null | undefined,
  kyat: number | null | undefined,
  pe: number | null | undefined,
  ywe: number | null | undefined,
): number | null {
  return usesExactGoldGram(metal)
    ? exactGramOf(kyat, pe, ywe)
    : gramOf(kyat, pe, ywe);
}

/**
 * A stored gram that is only the 3- or 4-decimal rounding of the
 * kyat/pe/ywe conversion. Manual gram edits that differ stay unchanged.
 */
export function restoreRoundedGram(
  stored: number | null | undefined,
  exact: number | null,
): number | null {
  if (exact == null) return stored ?? null;
  if (stored == null) return exact;
  const rounded3 = Number(exact.toFixed(3));
  const rounded4 = Number(exact.toFixed(4));
  if (Math.abs(stored - rounded3) < 1e-6 || Math.abs(stored - rounded4) < 1e-6) {
    return exact;
  }
  return stored;
}

/** Display grams with the precision the gold amount was calculated from. */
export function formatGoldGram(
  gram: number | null | undefined,
  metal?: string | null,
): string {
  if (gram == null || !Number.isFinite(Number(gram))) return "—";
  if (!usesExactGoldGram(metal)) return Number(gram).toFixed(3);
  const trimmed = Number(gram)
    .toFixed(9)
    .replace(/0+$/, "")
    .replace(/\.$/, "");
  const fraction = trimmed.split(".")[1] ?? "";
  return fraction.length >= 3 ? trimmed : Number(gram).toFixed(3);
}

/** Excel: ((ywe/8)+pe)/16 + kyat — total weight expressed in ကျပ် units. */
export function kyatOf(
  kyat: number | null | undefined,
  pe: number | null | undefined,
  ywe: number | null | undefined,
): number | null {
  if (kyat == null && pe == null && ywe == null) return null;
  return Number(kyat ?? 0) + Number(pe ?? 0) / 16 + Number(ywe ?? 0) / 128;
}

export interface PaymentDraft extends FaSrSalesInvoicePayment {
  clientKey: string;
}

export type DraftRow = Omit<FaSrSalesInvoiceInput, "payments"> & {
  id?: string;
  payments: PaymentDraft[];
};

export const emptyPayment = (over: Partial<PaymentDraft> = {}): PaymentDraft => ({
  clientKey: `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  account_id: null,
  account_name: null,
  paid_type: null,
  bank_code: null,
  bank_name: null,
  holder_name: null,
  bank_account: null,
  receipt: null,
  payment: null,
  remark: null,
  ...over,
});

/** New invoices start with a single blank payment row (no pre-seeded lines). */
export const defaultPayments = (): PaymentDraft[] => [emptyPayment()];

export function emptyDraft(): DraftRow {
  return {
    invoice_no: "",
    branch_id: null,
    invoice_date: new Date().toISOString().slice(0, 10),
    channel: "offline",
    book_type: "Cash Book",
    metal_type: "diamond",
    customer_name: null,
    customer_phone: null,
    nrc_no: null,
    township: null,
    state_region: null,
    address: null,
    inventory_id: null,
    item_code: null,
    display_label: null,
    item_category: null,
    item_name: null,
    density: null,
    density_prefix: null,
    production_type: null,
    goldsmith_date: null,
    descriptions: null,
    item_kyat: null,
    item_pe: null,
    item_ywe: null,
    item_gram: null,
    wastage_kyat: null,
    wastage_pe: null,
    wastage_ywe: null,
    wastage_gram: null,
    fee_other_amount: null,
    item_weight_update: null,
    let_khar_wastage: null,
    let_lee_wastage: null,
    let_khar_fee: null,
    let_lee_fee: null,
    kyauk_value: null,
    nari_diamond_value: null,
    pe16_price: null,
    item_total_amount: null,
    pe1_gram_price: null,
    ready_to_sale_gram: null,
    ready_to_sale_amount: null,
    diamond_qty: null,
    gem_qty: null,
    diamond_carat: null,
    gem_carat: null,
    item_total_gram: null,
    ready_to_sale_price: null,
    w_diamond_gold_gram: null,
    w_diamond_gram: null,
    w_gold_gram: null,
    w_deduction_gram: null,
    w_total_gram: null,
    gold_rate: null,
    gold_price: null,
    diamond_cost_calc: null,
    service_cost_calc: null,
    tax_percent: 5,
    gold_cost_voucher: null,
    diamond_cost_voucher: null,
    item_value_voucher: null,
    deduction_cost_voucher: null,
    service_cost_voucher: null,
    tax_voucher: null,
    total_due_voucher: null,
    sale_amount: null,
    discount_amount: null,
    discount_percent: null,
    cashier_name: null,
    branch_manager_name: null,
    sale_name: null,
    operation_group: "Operation Sale",
    sale_type: null,
    sale_reason: { normal: { on: true } },
    status: "issued",
    notes: null,
    payments: defaultPayments(),
  };
}

const num = (v: unknown): number | null =>
  v === null || v === undefined || v === "" ? null : Number.isFinite(Number(v)) ? Number(v) : null;

export function fromApi(row: FaSrSalesInvoice): DraftRow {
  const draft = emptyDraft();
  const src = row as unknown as Record<string, unknown>;
  const fields = Object.keys(draft).filter((k) => k !== "payments");
  for (const key of fields) {
    const v = src[key];
    if (v !== undefined) {
      (draft as unknown as Record<string, unknown>)[key] = v === "" ? null : v;
    }
  }
  draft.id = row.id;
  draft.invoice_date = row.invoice_date?.slice(0, 10) ?? draft.invoice_date;
  draft.goldsmith_date = row.goldsmith_date?.slice(0, 10) ?? null;
  if (!draft.book_type?.trim()) draft.book_type = "Cash Book";
  const restored = restoreExactGoldGrams(draft);
  Object.assign(draft, restored);
  draft.payments = (row.payments ?? []).map((p, i) => {
    const pay = { ...p };
    // Advance redemption is an inflow — it belongs on receipt, never on
    // the payment (outflow) column. Migrate any legacy rows on load.
    // Credit rows likewise carry the owed amount on receipt only.
    if (pay.paid_type === "Advance" || pay.paid_type === "Credit") {
      if (!Number(pay.receipt) && Number(pay.payment)) pay.receipt = pay.payment;
      pay.payment = null;
    }
    return emptyPayment({ ...pay, clientKey: pay.id ?? `p-${i}` });
  });
  return draft;
}

export interface InvoiceDerived {
  // metal item-block computations
  itemGram: number | null;
  wastageGram: number | null;
  itemTotalAmount: number | null;
  readyToSaleAmount: number | null;
  wDiamondGold: number | null;
  wDiamond: number | null;
  wGold: number | null;
  wDeduction: number | null;
  wTotal: number | null;
  goldCostCalc: number | null;
  diamondCostCalc: number | null;
  itemValueCalc: number | null;
  deductionCostCalc: number | null;
  serviceCostCalc: number | null;
  taxCalc: number | null;
  totalDueCalc: number | null;
  itemValueVoucher: number | null;
  taxVoucher: number | null;
  totalDueVoucher: number | null;
  saleAmount: number | null;
  discountAmount: number | null;
  discountPct: number | null;
  grandReceipt: number;
  grandPayment: number;
  netReceipt: number;
}

const sum = (parts: (number | null)[]): number | null =>
  parts.every((p) => p == null) ? null : parts.reduce<number>((s, p) => s + (p ?? 0), 0);

/**
 * Voucher.xlsx live formulas.
 * Gold cost / deduction cost = weight-kyat × gold rate (16.329 g per kyat).
 * Tax = tax% × (item value + deduction + service).
 * Total due = item value + deduction + service + tax.
 */
export function derive(row: DraftRow): InvoiceDerived {
  const priced = restoreExactGoldGrams(row);
  // Gold item block (Voucher123 Gold Sale Invoice):
  //   gram = kyat-total × 16.329 · total = (item+wastage kyat) × 16pe price + လက်ခ+အခြား
  const itemGram = gramOfForMetal(
    priced.metal_type,
    priced.item_kyat,
    priced.item_pe,
    priced.item_ywe,
  );
  const wastageGram = gramOfForMetal(
    priced.metal_type,
    priced.wastage_kyat,
    priced.wastage_pe,
    priced.wastage_ywe,
  );
  const itemKyatTotal = kyatOf(priced.item_kyat, priced.item_pe, priced.item_ywe);
  const wastageKyatTotal = kyatOf(
    priced.wastage_kyat,
    priced.wastage_pe,
    priced.wastage_ywe,
  );
  const pe16 = num(priced.pe16_price);
  const feeOther = num(priced.fee_other_amount);
  const goldTotalKyat =
    itemKyatTotal != null || wastageKyatTotal != null
      ? (itemKyatTotal ?? 0) + (wastageKyatTotal ?? 0)
      : null;
  const itemTotalAmount =
    goldTotalKyat == null && pe16 == null && feeOther == null
      ? null
      : (goldTotalKyat ?? 0) * (pe16 ?? 0) + (feeOther ?? 0);
  // Platinum item block: Ready to Sale Amount = gram × 1 gram price.
  const rtsGram = num(row.ready_to_sale_gram);
  const pe1 = num(row.pe1_gram_price);
  const readyToSaleAmount =
    rtsGram == null && pe1 == null ? null : (rtsGram ?? 0) * (pe1 ?? 0);

  const wD = num(priced.w_diamond_gram);
  const wG = num(priced.w_gold_gram);
  const wDed = num(priced.w_deduction_gram);
  // Excel formulas: စိန်+ရွှေ = စိန် ဂရမ် + ရွှေ ဂရမ် ; စုစုပေါင်း = (စိန်+ရွှေ) + အလျော့တွက်
  const wDG = wD != null || wG != null ? (wD ?? 0) + (wG ?? 0) : null;
  const wT = wDG != null || wDed != null ? (wDG ?? 0) + (wDed ?? 0) : null;
  const rate = num(priced.gold_rate);
  const pct = num(priced.tax_percent) ?? 0;

  const perKyat = (gram: number | null) =>
    gram != null && rate != null ? (gram / GRAM_PER_KYAT) * rate : null;

  // Calculation column
  const goldCostCalc = perKyat(wG);
  const diamondCostCalc = num(priced.diamond_cost_calc);
  const itemValueCalc = sum([goldCostCalc, diamondCostCalc]);
  const deductionCostCalc = perKyat(wDed);
  const serviceCostCalc = num(priced.service_cost_calc);
  const taxBaseCalc = sum([itemValueCalc, deductionCostCalc, serviceCostCalc]);
  const taxCalc = taxBaseCalc == null ? null : (taxBaseCalc * pct) / 100;
  const totalDueCalc = sum([itemValueCalc, deductionCostCalc, serviceCostCalc, taxCalc]);

  // Voucher column — item value / tax / total are auto sums of manual entries
  const goldVoucher = num(priced.gold_cost_voucher);
  const diamondVoucher = num(priced.diamond_cost_voucher);
  const deductionVoucher = num(priced.deduction_cost_voucher);
  const serviceVoucher = num(priced.service_cost_voucher);
  const itemValueVoucher = sum([goldVoucher, diamondVoucher]);
  const taxBaseVoucher = sum([itemValueVoucher, deductionVoucher, serviceVoucher]);
  const taxVoucher = taxBaseVoucher == null ? null : (taxBaseVoucher * pct) / 100;
  const totalDueVoucher = sum([
    itemValueVoucher,
    deductionVoucher,
    serviceVoucher,
    taxVoucher,
  ]);

  // Bottom summary — Discount = Calculation ပစ္စည်း − Voucher ပစ္စည်း (all metals).
  // Sale Amount mirrors the discounted voucher item subtotal.
  const calcSubtotal = itemValueCalc;
  const voucherSubtotal = itemValueVoucher;
  const discountAmount =
    calcSubtotal == null || voucherSubtotal == null
      ? num(row.discount_amount)
      : Math.max(0, calcSubtotal - voucherSubtotal);
  const discountPct =
    calcSubtotal != null && calcSubtotal > 0 && discountAmount != null
      ? Number(((discountAmount / calcSubtotal) * 100).toFixed(2))
      : num(priced.discount_percent);
  const saleAmount =
    voucherSubtotal != null ? voucherSubtotal : taxBaseVoucher;

  let grandReceipt = 0;
  let grandPayment = 0;
  for (const p of priced.payments) {
    // Credit rows are receivables — they document money owed, not cash collected.
    if (p.paid_type === "Credit") continue;
    grandReceipt += Number(p.receipt ?? 0);
    grandPayment += Number(p.payment ?? 0);
  }

  return {
    itemGram,
    wastageGram,
    itemTotalAmount,
    readyToSaleAmount,
    wDiamondGold: wDG,
    wDiamond: wD,
    wGold: wG,
    wDeduction: wDed,
    wTotal: wT,
    goldCostCalc,
    diamondCostCalc,
    itemValueCalc,
    deductionCostCalc,
    serviceCostCalc,
    taxCalc,
    totalDueCalc,
    itemValueVoucher,
    taxVoucher,
    totalDueVoucher,
    saleAmount,
    discountAmount,
    discountPct,
    grandReceipt,
    grandPayment,
    netReceipt: grandReceipt - grandPayment,
  };
}

/** Restore AC Gold / Shan Shan NK grams that were saved at display precision. */
export function restoreExactGoldGrams(row: DraftRow): DraftRow {
  if (!usesExactGoldGram(row.metal_type)) return row;
  const itemExact = exactGramOf(row.item_kyat, row.item_pe, row.item_ywe);
  const wastageExact = exactGramOf(
    row.wastage_kyat,
    row.wastage_pe,
    row.wastage_ywe,
  );
  return {
    ...row,
    item_gram: restoreRoundedGram(num(row.item_gram), itemExact),
    wastage_gram: restoreRoundedGram(num(row.wastage_gram), wastageExact),
    w_gold_gram: restoreRoundedGram(num(row.w_gold_gram), itemExact),
    w_deduction_gram: restoreRoundedGram(
      num(row.w_deduction_gram),
      wastageExact,
    ),
  };
}

/** Recompute stored metal item-block fields (grams + totals) on every change. */
export function withMetalComputed(row: DraftRow): DraftRow {
  const itemGram = gramOfForMetal(
    row.metal_type,
    row.item_kyat,
    row.item_pe,
    row.item_ywe,
  );
  const wastageGram = gramOfForMetal(
    row.metal_type,
    row.wastage_kyat,
    row.wastage_pe,
    row.wastage_ywe,
  );
  const itemKyat = kyatOf(row.item_kyat, row.item_pe, row.item_ywe);
  const wastageKyat = kyatOf(row.wastage_kyat, row.wastage_pe, row.wastage_ywe);
  const goldKyat =
    itemKyat != null || wastageKyat != null
      ? (itemKyat ?? 0) + (wastageKyat ?? 0)
      : null;
  const pe16 = num(row.pe16_price);
  const fee = num(row.fee_other_amount);
  const itemTotal =
    goldKyat == null && pe16 == null && fee == null
      ? null
      : (goldKyat ?? 0) * (pe16 ?? 0) + (fee ?? 0);
  const rtsGram = num(row.ready_to_sale_gram);
  const pe1 = num(row.pe1_gram_price);
  const rtsAmount =
    rtsGram == null && pe1 == null ? null : (rtsGram ?? 0) * (pe1 ?? 0);
  return {
    ...row,
    item_gram: itemGram,
    wastage_gram: wastageGram,
    item_total_amount: itemTotal,
    ready_to_sale_amount: rtsAmount,
  };
}

/** Auto-fill the weight rows once item data is known. */
export function withItemWeights(row: DraftRow): DraftRow {
  const total = num(row.item_total_gram);
  const carats = sum([num(row.diamond_carat), num(row.gem_carat)]);
  const wD = carats == null ? null : carats * CARAT_TO_GRAM;
  const wG = total != null && wD != null ? total - wD : total;
  return {
    ...row,
    w_diamond_gram: wD,
    w_gold_gram: wG,
  };
}

/**
 * Platinum: Ready-to-Sale Gram feeds the shared weight table's metal row
 * (ရွှေအလေးချိန်) so ကျပ် / ပဲ / ရွေး / ဂရမ် decompose immediately.
 */
export function withPlatinumWeights(row: DraftRow): DraftRow {
  const rts = num(row.ready_to_sale_gram);
  return {
    ...row,
    w_gold_gram: rts,
  };
}

/**
 * Gold: seed အလေးချိန်နှင့်ဈေးနှုန်းတွက်ချက်မှု from item kyat/pe/ywe + wastage.
 * Prefer explicit w_* grams from lookup; otherwise convert via 16.329.
 */
export function withGoldWeights(row: DraftRow): DraftRow {
  const itemGram = gramOfForMetal(
    row.metal_type,
    row.item_kyat,
    row.item_pe,
    row.item_ywe,
  );
  const wastageGram = gramOfForMetal(
    row.metal_type,
    row.wastage_kyat,
    row.wastage_pe,
    row.wastage_ywe,
  );
  const exact = usesExactGoldGram(row.metal_type);
  const wG = exact
    ? (itemGram ?? num(row.w_gold_gram))
    : (num(row.w_gold_gram) ?? itemGram);
  const wDed = exact
    ? (wastageGram ?? num(row.w_deduction_gram))
    : (num(row.w_deduction_gram) ?? wastageGram);
  return restoreExactGoldGrams({
    ...row,
    w_gold_gram: wG,
    w_deduction_gram: wDed,
    item_gram: itemGram ?? wG,
    wastage_gram: wastageGram ?? wDed,
  });
}

/** Push ပစ္စည်းတန်ဖိုး Voucher Amount to `target` by adjusting gold/diamond voucher lines. */
export function setItemValueVoucher(
  row: DraftRow,
  target: number,
): Partial<DraftRow> {
  const dia = num(row.diamond_cost_voucher) ?? 0;
  const gold = num(row.gold_cost_voucher) ?? 0;
  // Prefer adjusting the gold (metal) voucher line when both exist or gold is in use.
  if (gold !== 0 || dia === 0) {
    return { gold_cost_voucher: Math.max(0, target - dia) };
  }
  return { diamond_cost_voucher: Math.max(0, target - gold) };
}

/**
 * Two-way: user typed Discount Amount → sync % and voucher item subtotal.
 * Tax / စုစုပေါင်း recompute via derive() after the patch.
 */
export function applyDiscountAmount(
  row: DraftRow,
  calcSubtotal: number | null,
  amount: number | null,
): DraftRow {
  const calc = calcSubtotal ?? 0;
  const discountAmount = amount == null ? null : Math.max(0, amount);
  const discountPercent =
    discountAmount == null
      ? null
      : calc > 0
        ? Number(((discountAmount / calc) * 100).toFixed(2))
        : 0;
  const voucherTarget =
    discountAmount == null ? null : Math.max(0, calc - discountAmount);
  const voucherPatch =
    voucherTarget == null ? {} : setItemValueVoucher(row, voucherTarget);
  return withMetalComputed({
    ...row,
    ...voucherPatch,
    discount_amount: discountAmount,
    discount_percent: discountPercent,
  });
}

/**
 * Two-way: user typed Discount % (0–100) → sync amount and voucher item subtotal.
 */
export function applyDiscountPercent(
  row: DraftRow,
  calcSubtotal: number | null,
  percent: number | null,
): DraftRow {
  const calc = calcSubtotal ?? 0;
  const discountPercent =
    percent == null ? null : Math.min(100, Math.max(0, percent));
  const discountAmount =
    discountPercent == null
      ? null
      : Math.round((calc * discountPercent) / 100);
  const voucherTarget =
    discountAmount == null ? null : Math.max(0, calc - discountAmount);
  const voucherPatch =
    voucherTarget == null ? {} : setItemValueVoucher(row, voucherTarget);
  return withMetalComputed({
    ...row,
    ...voucherPatch,
    discount_amount: discountAmount,
    discount_percent: discountPercent,
  });
}

/**
 * After item lookup fills weights/rates, seed voucher amounts from Calculation
 * so Discount starts at 0 and tax/total are live immediately.
 */
export function seedVoucherFromCalc(row: DraftRow): DraftRow {
  const d = derive(row);
  return {
    ...row,
    gold_cost_voucher: d.goldCostCalc,
    diamond_cost_voucher:
      d.diamondCostCalc != null
        ? d.diamondCostCalc
        : row.diamond_cost_voucher,
    deduction_cost_voucher: d.deductionCostCalc,
    service_cost_voucher:
      d.serviceCostCalc != null
        ? d.serviceCostCalc
        : row.service_cost_voucher,
    discount_amount: 0,
    discount_percent: 0,
  };
}

export function patchPayment(row: DraftRow, key: string, partial: Partial<PaymentDraft>): DraftRow {
  return {
    ...row,
    payments: row.payments.map((p) => (p.clientKey === key ? { ...p, ...partial } : p)),
  };
}

export { normalizePhone, PHONE_CHARS };

export function payloadOf(row: DraftRow): FaSrSalesInvoiceInput {
  const { id: _id, payments, ...rest } = row;
  return {
    ...rest,
    customer_phone: normalizePhone(rest.customer_phone),
    nrc_no: normalizeBurmeseNrc(rest.nrc_no),
    payments: payments.map(({ clientKey: _k, ...p }) => p),
  };
}

export function formatMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/**
 * Comma-grouped display for numeric inputs, rounded to 2 decimals when a
 * fraction exists: 1000000 → "1,000,000" · 89.8978 → "89.90".
 */
export function formatAmountInput(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value))) return "";
  const n = Number(value);
  const hasFraction = Math.abs(n % 1) > 1e-9;
  return n.toLocaleString("en-US", {
    minimumFractionDigits: hasFraction ? 2 : 0,
    maximumFractionDigits: 2,
  });
}

/** Parse a possibly comma-grouped numeric input back to a number. */
export function parseAmountInput(raw: string): number | null {
  const v = raw.replace(/,/g, "").trim();
  if (v === "" || !/^-?\d*\.?\d*$/.test(v)) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Round to 2 decimals for storage. */
export function round2(value: number | null | undefined): number | null {
  return value == null || !Number.isFinite(Number(value))
    ? null
    : Math.round(Number(value) * 100) / 100;
}
