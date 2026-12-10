import { decompose } from "@/modules/fa-sr/components/gold-adjustment-model";
import { toEnDigits } from "@/modules/fa-sr/nrc-data";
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
  return (
    ((Number(ywe ?? 0) / 8 + Number(pe ?? 0)) / 16 + Number(kyat ?? 0)) * GRAM_PER_KYAT
  );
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

/** Voucher.xlsx pre-seeded COA lines. */
export const defaultPayments = (): PaymentDraft[] => [
  emptyPayment({ account_id: "4001", account_name: "Sale - Diamond (F.G)", paid_type: "Cash" }),
  emptyPayment({ account_id: "1612", account_name: "Stamp Duty", paid_type: "Bank" }),
  emptyPayment({ account_id: "7062", account_name: "Tax Surplus / Shortage", paid_type: "Cash" }),
];

export function emptyDraft(): DraftRow {
  return {
    invoice_no: "",
    branch_id: null,
    invoice_date: new Date().toISOString().slice(0, 10),
    channel: "offline",
    book_type: null,
    customer_name: null,
    customer_phone: null,
    nrc_no: null,
    township: null,
    state_region: null,
    address: null,
    inventory_id: null,
    item_code: null,
    item_category: null,
    item_name: null,
    density: null,
    production_type: null,
    goldsmith_date: null,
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
    cashier_name: null,
    branch_manager_name: null,
    sale_name: null,
    operation_group: null,
    sale_type: null,
    sale_reason: null,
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
  draft.payments = (row.payments ?? []).map((p, i) =>
    emptyPayment({ ...p, clientKey: p.id ?? `p-${i}` }),
  );
  return draft;
}

export interface InvoiceDerived {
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
  const wD = num(row.w_diamond_gram);
  const wG = num(row.w_gold_gram);
  const wDed = num(row.w_deduction_gram);
  // Excel formulas: စိန်+ရွှေ = စိန် ဂရမ် + ရွှေ ဂရမ် ; စုစုပေါင်း = (စိန်+ရွှေ) + အလျော့တွက်
  const wDG = wD != null || wG != null ? (wD ?? 0) + (wG ?? 0) : null;
  const wT = wDG != null || wDed != null ? (wDG ?? 0) + (wDed ?? 0) : null;
  const rate = num(row.gold_rate);
  const pct = num(row.tax_percent) ?? 0;

  const perKyat = (gram: number | null) =>
    gram != null && rate != null ? (gram / GRAM_PER_KYAT) * rate : null;

  // Calculation column
  const goldCostCalc = perKyat(wG);
  const diamondCostCalc = num(row.diamond_cost_calc);
  const itemValueCalc = sum([goldCostCalc, diamondCostCalc]);
  const deductionCostCalc = perKyat(wDed);
  const serviceCostCalc = num(row.service_cost_calc);
  const taxBaseCalc = sum([itemValueCalc, deductionCostCalc, serviceCostCalc]);
  const taxCalc = taxBaseCalc == null ? null : (taxBaseCalc * pct) / 100;
  const totalDueCalc = sum([itemValueCalc, deductionCostCalc, serviceCostCalc, taxCalc]);

  // Voucher column — item value / tax / total are auto sums of manual entries
  const goldVoucher = num(row.gold_cost_voucher);
  const diamondVoucher = num(row.diamond_cost_voucher);
  const deductionVoucher = num(row.deduction_cost_voucher);
  const serviceVoucher = num(row.service_cost_voucher);
  const itemValueVoucher = sum([goldVoucher, diamondVoucher]);
  const taxBaseVoucher = sum([itemValueVoucher, deductionVoucher, serviceVoucher]);
  const taxVoucher = taxBaseVoucher == null ? null : (taxBaseVoucher * pct) / 100;
  const totalDueVoucher = sum([
    itemValueVoucher,
    deductionVoucher,
    serviceVoucher,
    taxVoucher,
  ]);

  // Bottom summary — Sale = voucher ပစ္စည်း+အလျော့+လက်ခ ; Discount = Ready−Sale
  const saleAmount = taxBaseVoucher;
  const ready = num(row.ready_to_sale_price);
  const discountAmount =
    ready != null && saleAmount != null ? ready - saleAmount : null;
  const discountPct =
    ready != null && ready > 0 && discountAmount != null
      ? (discountAmount / ready) * 100
      : null;

  let grandReceipt = 0;
  let grandPayment = 0;
  for (const p of row.payments) {
    grandReceipt += Number(p.receipt ?? 0);
    grandPayment += Number(p.payment ?? 0);
  }

  return {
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

export function patchPayment(row: DraftRow, key: string, partial: Partial<PaymentDraft>): DraftRow {
  return {
    ...row,
    payments: row.payments.map((p) => (p.clientKey === key ? { ...p, ...partial } : p)),
  };
}

/** Characters allowed while typing a phone number. */
export const PHONE_CHARS = /[^0-9၀-၉+\s\-().]/g;

/**
 * Normalize a phone number: Myanmar digits → ASCII, drop separators and
 * any non-digit characters, +959… / 959… → 09…. Null for blank input.
 */
export function normalizePhone(raw: string | null | undefined): string | null {
  const stripped = toEnDigits((raw ?? "").trim()).replace(/[^\d+]/g, "");
  if (!stripped) return null;
  const v = stripped.startsWith("+")
    ? "+" + stripped.slice(1).replace(/\+/g, "")
    : stripped.replace(/\+/g, "");
  if (!v || v === "+") return null;
  // +95… / 95… country code → leading 0 (the 9… after it is the local number).
  return v.replace(/^\+?95/, "0");
}

export function payloadOf(row: DraftRow): FaSrSalesInvoiceInput {
  const { id: _id, payments, ...rest } = row;
  return {
    ...rest,
    customer_phone: normalizePhone(rest.customer_phone),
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
