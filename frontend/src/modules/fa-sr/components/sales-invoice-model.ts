import { decompose } from "@/modules/fa-sr/components/gold-adjustment-model";
import type {
  FaSrSalesInvoice,
  FaSrSalesInvoiceInput,
  FaSrSalesInvoicePayment,
} from "@/modules/fa-sr/types";

export const GRAM_PER_KYAT = 16.329;
export const CARAT_TO_GRAM = 0.2;

export { decompose };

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
    sale_type: "normal",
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
  const wDG = num(row.w_diamond_gold_gram);
  const wD = num(row.w_diamond_gram);
  const wDed = num(row.w_deduction_gram);
  // Excel formulas: ရွှေ = စိန်+ရွှေ − စိန် ; စုစုပေါင်း = စိန်+ရွှေ + အလျော့တွက်
  const wG = wDG != null || wD != null ? (wDG ?? 0) - (wD ?? 0) : null;
  const wT = wDG != null || wDed != null ? (wDG ?? 0) + (wDed ?? 0) : null;
  const rate = num(row.gold_rate);
  const pct = num(row.tax_percent) ?? 0;

  const perKyat = (gram: number | null) => (gram != null && rate != null ? (gram / GRAM_PER_KYAT) * rate : null);

  const goldCostCalc = perKyat(wG);
  const diamondCostCalc = num(row.diamond_cost_calc);
  const itemValueCalc = sum([goldCostCalc, diamondCostCalc]);
  const deductionCostCalc = perKyat(wDed);
  const serviceCostCalc = num(row.service_cost_calc);
  const taxBase = sum([itemValueCalc, deductionCostCalc, serviceCostCalc]);
  const taxCalc = taxBase == null ? null : (taxBase * pct) / 100;
  const totalDueCalc = sum([itemValueCalc, deductionCostCalc, serviceCostCalc, taxCalc]);

  const sale = num(row.sale_amount);
  const discount = num(row.discount_amount);
  const base = sale != null || discount != null ? (sale ?? 0) + (discount ?? 0) : num(row.ready_to_sale_price);
  const discountPct = discount != null && base ? (discount / base) * 100 : null;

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
  const wDG = total;
  const wD = carats == null ? null : carats * CARAT_TO_GRAM;
  const wG = wDG != null && wD != null ? wDG - wD : wDG;
  const wDed = num(row.w_deduction_gram);
  return {
    ...row,
    w_diamond_gold_gram: wDG,
    w_diamond_gram: wD,
    w_gold_gram: wG,
    w_total_gram: wDG != null && wDed != null ? wDG + wDed : wDG,
  };
}

export function patchPayment(row: DraftRow, key: string, partial: Partial<PaymentDraft>): DraftRow {
  return {
    ...row,
    payments: row.payments.map((p) => (p.clientKey === key ? { ...p, ...partial } : p)),
  };
}

export function payloadOf(row: DraftRow): FaSrSalesInvoiceInput {
  const { id: _id, payments, ...rest } = row;
  return {
    ...rest,
    payments: payments.map(({ clientKey: _k, ...p }) => p),
  };
}

export function formatMoney(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
}
