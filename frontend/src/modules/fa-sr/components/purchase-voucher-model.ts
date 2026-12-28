import type {
  FaSrPurchaseJewelleryType,
  FaSrPurchaseInvoiceLookup,
  FaSrPurchaseMode,
  FaSrPurchaseVoucher,
  FaSrPurchaseVoucherInput,
  FaSrPurchaseVoucherPayment,
  FaSrSaleReason,
} from "@/modules/fa-sr/types";
import { decompose } from "@/modules/fa-sr/components/gold-adjustment-model";
import { normalizeBurmeseNrc } from "@/modules/fa-sr/nrc-data";
import {
  normalizePhone,
  restoreRoundedGram,
} from "@/modules/fa-sr/components/sales-invoice-model";
import { assessPhone } from "@/modules/fa-sr/phone";
import {
  densityPrefixFor,
  type DensityOptionRow,
} from "@/modules/fa-sr/density-options";
import { isGoldPurchaseJewellery } from "@/modules/fa-sr/jewellery-type-config";

export const GRAM_PER_KYAT = 16.329;

export type ItemField = number | string | null;
export type ItemBlock = Record<string, ItemField>;

export interface PaymentDraft {
  clientKey: string;
  coa_id: string | null;
  coa_name: string | null;
  paid_type: "Cash" | "Bank";
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
  receipt: number | null;
  payment: number | null;
  remark: string | null;
  book_type: "cash_book" | "director_office_book";
}

export interface PVDraft {
  jewellery_type: FaSrPurchaseJewelleryType;
  purchase_mode: FaSrPurchaseMode;
  branch_id: string | null;
  voucher_no: string | null;
  voucher_date: string | null;
  online_offline: "Online" | "Offline";
  sale_invoice_number: string | null;
  sale_invoice_date: string | null;
  /** အကြောင်းအရာ from the linked sale invoice; drives ပြန်လဲ / ပြန်ရောင်း. */
  sale_reason: FaSrSaleReason | null;
  customer_name: string | null;
  nrc_no: string | null;
  phone_no: string | null;
  township: string | null;
  state_region: string | null;
  address: string | null;
  /** Sheet-specific ပစ္စည်းအချက်အလက်များ fields (flat, keyed per variant). */
  item: ItemBlock;
  /** Bottom weight block (gram inputs; dia_gold & total are derived). */
  w_dia: number | null;
  w_gold: number | null;
  w_deduct: number | null;
  w_qty: number | null;
  /** Valuation voucher amounts (Calculation column is derived). */
  gold_rate: number | null;
  gold_due_voucher: number | null;
  /** User-typed Calculation value for စိန်/ကျောတ်တန်ဖိုး (no auto formula). */
  dia_due_calc: number | null;
  dia_due_voucher: number | null;
  deduct_due_voucher: number | null;
  let_khar_voucher: number | null;
  difference_amount: number | null;
  adjustment_amount: number | null;
  /** Editable on Gold / Diamond&Gem variants (Adjustment = Pay − Net). */
  net_payment_amount: number | null;
  payments: PaymentDraft[];
  cashier_name: string | null;
  branch_manager_name: string | null;
  sale_name: string | null;
  operation_group: string | null;
  restock_to_inventory: boolean;
  notes: string | null;
}

export const num = (v: ItemField | undefined | null): number | null => {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

export const round2 = (n: number) => Math.round(n * 100) / 100;
export const round3 = (n: number) => Math.round(n * 1000) / 1000;

/** Excel ROUND(x,-3). */
export const roundDown3 = (n: number) => Math.round(n / 1000) * 1000;

/** Divisor for Return Old gold: density price = 16 Gold Price / divisor * 16. */
const GOLD_DENSITY_DIVISOR: Record<string, number> = {
  "12": 20,
  "13": 19,
  "14": 18,
  "14.2": 17.5,
  "15": 17,
  "16": 16,
};

export function goldDensityPrice(
  goldPrice16: number | null,
  densityPrefix: string | null,
): number | null {
  if (goldPrice16 == null || densityPrefix == null) return null;
  const divisor = GOLD_DENSITY_DIVISOR[densityPrefix.trim()];
  if (divisor == null) return null;
  return roundDown3((goldPrice16 / divisor) * 16);
}

/** gram → total ကျပ် units (rate multiplication base). */
export const kyatOf = (gram: number | null | undefined): number =>
  gram == null ? 0 : gram / GRAM_PER_KYAT;

/** Excel: ((((ywe/8)+pe)/16)+kyat)*16.329 ; null when all parts blank. */
export function gramOf(
  kyat: number | null | undefined,
  pe: number | null | undefined,
  ywe: number | null | undefined,
): number | null {
  if (kyat == null && pe == null && ywe == null) return null;
  return (
    (((Number(ywe ?? 0) / 8) + Number(pe ?? 0)) / 16 + Number(kyat ?? 0)) *
    GRAM_PER_KYAT
  );
}

function stableGram(gram: number | null): number | null {
  return gram == null ? null : Number(gram.toFixed(10));
}

export { decompose };

export const clientKey = () =>
  `k-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

export const emptyPayment = (): PaymentDraft => ({
  clientKey: clientKey(),
  coa_id: null,
  coa_name: null,
  paid_type: "Cash",
  bank_code: null,
  bank_name: null,
  holder_name: null,
  bank_account: null,
  receipt: null,
  payment: null,
  remark: null,
  book_type: "cash_book",
});

export const emptyItem = (): ItemBlock => ({
  item_code: null,
  item_category: null,
  density: null,
  purchase_type: null,
  exchange_action: null,
  exchange_pct: null,
  sale_change_pct: null,
  sale_return_pct: null,
  sale_reason_kind: null,
  // shared generic
  gram: null,
  one_gram_price: null,
  total_amount: null,
  sale_amount: null,
  // gold
  gold_price_16: null,
  density_gold_price: null,
  gold_g: null,
  deduct_g: null,
  // diamond / repurchase
  dia_gem_qty: null,
  gold_amount: null,
  dia_gem_amount: null,
  // Return split blocks
  diamond_qty: null,
  gem_qty: null,
  diamond_carat: null,
  gem_carat: null,
  total_gram: null,
  pay_amount: null,
  update_gram: null,
  update_gram_price: null,
  update_amount: null,
  update_dia_gem_amount: null,
  update_gold_amount: null,
  update_pay_amount: null,
  // Return Gold weight rows (grams)
  sale_item_g: null,
  sale_deduct_g: null,
  sale_let_khar: null,
  sale_total_amount: null,
  sale_gold_price: null,
  pur_item_g: null,
  pur_deduct_g: null,
  pur_total_g: null,
  pur_let_khar: null,
  pur_total_amount: null,
  pur_gold_price: null,
});

export function emptyDraft(metal: FaSrPurchaseJewelleryType, mode: FaSrPurchaseMode = "Return"): PVDraft {
  return {
    jewellery_type: metal,
    purchase_mode: mode,
    branch_id: null,
    voucher_no: null,
    voucher_date: null,
    online_offline: "Offline",
    sale_invoice_number: null,
    sale_invoice_date: null,
    sale_reason: null,
    customer_name: null,
    nrc_no: null,
    phone_no: null,
    township: null,
    state_region: null,
    address: null,
    item: { ...emptyItem(), purchase_type: defaultPurchaseType(metal, mode) },
    w_dia: null,
    w_gold: null,
    w_deduct: null,
    w_qty: null,
    gold_rate: null,
    gold_due_voucher: null,
    dia_due_calc: null,
    dia_due_voucher: null,
    deduct_due_voucher: null,
    let_khar_voucher: null,
    difference_amount: null,
    adjustment_amount: null,
    net_payment_amount: null,
    payments: [emptyPayment()],
    cashier_name: null,
    branch_manager_name: null,
    sale_name: null,
    operation_group: "Operation Sale",
    restock_to_inventory: false,
    notes: null,
  };
}

export function defaultPurchaseType(metal: FaSrPurchaseJewelleryType, mode: FaSrPurchaseMode): string {
  if (mode === "Repurchase") return `${metal} Repurchase`;
  return `${metal} Return`;
}

/**
 * Create-mode tab switch (Return ↔ Return Old ↔ Repurchase): keep only safe
 * header defaults and wipe invoice-linked customer / item / weight / money
 * fields so nothing leaks across modes.
 */
export function resetModeFields(d: PVDraft, nextMode: FaSrPurchaseMode): PVDraft {
  const fresh = emptyDraft(d.jewellery_type, nextMode);
  return {
    ...fresh,
    branch_id: d.branch_id,
    voucher_date: d.voucher_date,
    online_offline: d.online_offline,
    voucher_no: d.voucher_no,
    jewellery_type: d.jewellery_type,
    purchase_mode: nextMode,
    item: { ...emptyItem(), purchase_type: defaultPurchaseType(d.jewellery_type, nextMode) },
  };
}

/** Derived money values for a draft — mirrors the Excel sheet formulas. */
export interface Derived {
  // valuation block
  w_dia_gold: number | null;
  w_total: number | null;
  gold_due_calc: number | null;
  dia_due_calc: number | null;
  item_value_calc: number | null;
  item_value_voucher: number;
  deduct_due_calc: number | null;
  let_khar_calc: number;
  total_due_calc: number | null;
  total_due_voucher: number;
  net_payable: number;
  // item block
  total_amount: number | null;
  density_gold_price: number | null;
  pay_amount: number | null;
  update_amount: number | null;
  update_pay_amount: number | null;
  adjustment_amount: number | null;
  net_payment_amount: number;
  check_amount: number;
  // payments
  grand_receipt: number;
  grand_payment: number;
  net_paid: number;
}

export function derive(
  d: PVDraft,
  densities?: DensityOptionRow[] | null,
): Derived {
  const it = d.item;
  const mode = d.purchase_mode;
  const metal = d.jewellery_type;
  const n = num;

  // ---- weight + valuation block (shared across all 9 sheets) ----
  const diaGold =
    d.w_dia == null && d.w_gold == null ? null : (d.w_dia ?? 0) + (d.w_gold ?? 0);
  const wTotal =
    diaGold == null && d.w_deduct == null ? null : (diaGold ?? 0) + (d.w_deduct ?? 0);
  const rate = d.gold_rate;
  const goldDueCalc = rate == null || d.w_gold == null ? null : kyatOf(d.w_gold) * rate;
  const goldDueV = d.gold_due_voucher ?? 0;
  const diaDueV = d.dia_due_voucher ?? 0;
  const itemValueCalc =
    goldDueCalc == null
      ? null
      : goldDueCalc + (d.dia_due_calc ?? d.dia_due_voucher ?? 0);
  const itemValueVoucher = goldDueV + diaDueV;
  const deductDueCalc =
    rate == null || d.w_deduct == null ? null : kyatOf(d.w_deduct) * rate;
  const letKharCalc = 0;
  const totalDueCalc =
    itemValueCalc == null && deductDueCalc == null
      ? null
      : (itemValueCalc ?? 0) + (deductDueCalc ?? 0) + letKharCalc;
  const totalDueVoucher =
    itemValueVoucher + (d.deduct_due_voucher ?? 0) + (d.let_khar_voucher ?? 0);
  const netPayable = totalDueVoucher + (d.difference_amount ?? 0);

  // ---- item section per mode × metal ----
  const pct = (n(it.exchange_pct) ?? 0) / 100;
  let totalAmount: number | null = null;
  let densityGoldPrice: number | null = null;
  let payAmount: number | null = null;
  let updateAmount: number | null = null;
  let updatePayAmount: number | null = null;
  let adjustment: number | null = d.adjustment_amount;
  let netPayment: number | null = d.net_payment_amount;

  const isOldOrRe = mode === "Return Old" || mode === "Repurchase";

  if (isOldOrRe && metal === "Platinum") {
    const gram = n(it.gram);
    const price = n(it.one_gram_price);
    totalAmount = gram == null || price == null ? null : round2(gram * price);
    payAmount = totalAmount == null ? null : round2(totalAmount - totalAmount * pct);
    adjustment = d.adjustment_amount ?? 0;
    netPayment = payAmount == null ? null : round2(payAmount + (adjustment ?? 0));
  } else if (isOldOrRe && isGoldPurchaseJewellery(metal)) {
    const g16 = n(it.gold_price_16);
    const densityPrefix = densityPrefixFor(
      it.density == null ? null : String(it.density),
      it.density_prefix == null ? null : String(it.density_prefix),
      densities,
    );
    if (mode === "Return Old") {
      densityGoldPrice = goldDensityPrice(g16, densityPrefix);
    } else {
      const density = n(densityPrefix);
      densityGoldPrice =
        g16 == null || density == null ? null : roundDown3((g16 / 17) * density);
    }
    const totalG =
      n(it.pur_total_g) ?? // user-entered combined gram if provided
      (n(it.gold_g) == null && n(it.deduct_g) == null
        ? null
        : (n(it.gold_g) ?? 0) + (n(it.deduct_g) ?? 0));
    const goldOldGross =
      totalG == null || densityGoldPrice == null
        ? null
        : round2(kyatOf(totalG) * densityGoldPrice);
    payAmount = goldOldGross == null ? null : round2(goldOldGross - goldOldGross * pct);
    // Sheet: Adjustment Amount = Pay Amount − Net Payment (Net is keyed in).
    netPayment = d.net_payment_amount;
    adjustment =
      payAmount == null || netPayment == null ? null : round2(payAmount - netPayment);
  } else if (isOldOrRe && metal === "Diamond") {
    if (mode === "Repurchase") {
      payAmount =
        n(it.gold_amount) == null && n(it.dia_gem_amount) == null
          ? null
          : (n(it.gold_amount) ?? 0) + (n(it.dia_gem_amount) ?? 0);
    } else {
      const sale = n(it.sale_amount);
      payAmount = sale == null ? null : round2(sale - sale * pct);
    }
    netPayment = d.net_payment_amount;
    adjustment =
      payAmount == null || netPayment == null ? null : round2(payAmount - netPayment);
  } else if (mode === "Return" && (metal === "Platinum" || metal === "Diamond")) {
    // Shared sale − return% formula for Diamond & Platinum (and future amount/gram metals).
    const saleGram = n(it.gram);
    const salePrice = n(it.one_gram_price);
    const saleAmt =
      n(it.sale_amount) ??
      (saleGram == null || salePrice == null ? null : round2(saleGram * salePrice));
    payAmount = saleAmt == null ? null : round2(saleAmt - saleAmt * pct);
    if (metal === "Platinum") {
      const updPrice = n(it.update_gram_price);
      updateAmount = updPrice == null ? null : round2(updPrice - updPrice * pct);
      adjustment = d.adjustment_amount ?? 0;
      netPayment = round2((payAmount ?? 0) + (updateAmount ?? 0) + (adjustment ?? 0));
    } else {
      updatePayAmount = round2(
        (payAmount ?? 0) + (n(it.update_dia_gem_amount) ?? 0) + (n(it.update_gold_amount) ?? 0),
      );
      adjustment = d.adjustment_amount ?? 0;
      netPayment = round2((updatePayAmount ?? 0) + (adjustment ?? 0));
    }
  } else if (mode === "Return" && isGoldPurchaseJewellery(metal)) {
    const purItemG = n(it.pur_item_g);
    const purDeductG = n(it.pur_deduct_g);
    const purTotalG =
      purItemG == null && purDeductG == null ? null : (purItemG ?? 0) + (purDeductG ?? 0);
    const purRate = n(it.pur_gold_price);
    totalAmount =
      purTotalG == null || purRate == null
        ? n(it.pur_total_amount)
        : round2(kyatOf(purTotalG) * purRate + (n(it.pur_let_khar) ?? 0));
    // Gold Return Pay Amount is the purchase total after Return/Change %.
    payAmount = totalAmount == null ? null : round2(totalAmount - totalAmount * pct);
    netPayment = payAmount;
    adjustment = null;
  }

  const netPaymentN = netPayment ?? 0;
  const check = round2(netPaymentN - netPayable);

  let grandReceipt = 0;
  let grandPayment = 0;
  for (const p of d.payments) {
    grandReceipt += p.receipt ?? 0;
    grandPayment += p.payment ?? 0;
  }

  return {
    w_dia_gold: diaGold,
    w_total: wTotal,
    gold_due_calc: goldDueCalc,
    dia_due_calc: d.dia_due_calc,
    item_value_calc: itemValueCalc,
    item_value_voucher: itemValueVoucher,
    deduct_due_calc: deductDueCalc,
    let_khar_calc: letKharCalc,
    total_due_calc: totalDueCalc,
    total_due_voucher: totalDueVoucher,
    net_payable: netPayable,
    total_amount: totalAmount,
    density_gold_price: densityGoldPrice,
    pay_amount: payAmount,
    update_amount: updateAmount,
    update_pay_amount: updatePayAmount,
    adjustment_amount: adjustment,
    net_payment_amount: netPaymentN,
    check_amount: check,
    grand_receipt: grandReceipt,
    grand_payment: grandPayment,
    net_paid: grandPayment - grandReceipt,
  };
}

/**
 * Apply the sale-invoice lookup to a Return draft for any metal.
 * Replaces invoice-owned item / customer / weight fields with the newly
 * selected invoice (including blanks), then carries that invoice's
 * အကြောင်းအရာ return/change % when the sale actually has one.
 */
function activeSaleReason(reason: FaSrSaleReason | null | undefined) {
  if (!reason) return null;
  if (reason.normal?.on) return reason.normal;
  if (reason.promotion?.on) return reason.promotion;
  return reason.normal ?? reason.promotion ?? null;
}

export interface SaleReasonPercents {
  kind: "normal" | "promotion" | null;
  change_pct: number | null;
  return_pct: number | null;
}

/** Both ပစ္စည်းအလဲ / ပစ္စည်းအရောင်း values from the linked sale invoice. */
export function saleReasonPercents(
  reason: FaSrSaleReason | null | undefined,
): SaleReasonPercents | null {
  const row = activeSaleReason(reason);
  if (!row) return null;
  const changePct = num(row.exchange_pct as ItemField);
  const returnPct = num(row.sale_pct as ItemField);
  if (changePct == null && returnPct == null) return null;
  return {
    kind: reason?.normal?.on ? "normal" : reason?.promotion?.on ? "promotion" : null,
    change_pct: changePct,
    return_pct: returnPct,
  };
}

/** A carried percent counts as the default side when it is present and not zero. */
function hasSaleNumber(pct: number | null): boolean {
  return pct != null && pct !== 0;
}

/**
 * Map the sale invoice's ပစ္စည်းအလဲ / ပစ္စည်းအရောင်း percentages onto
 * ပြန်လဲ / ပြန်ရောင်း, Return/Change %, and Purchase Type.
 * Diamond / Platinum default to the side that has the non-zero percent
 * (Change 0% and Return 4% opens as Return). Gold still prefers ပြန်လဲ
 * when both sides exist.
 */
export function exchangeFromSaleReason(
  metal: FaSrPurchaseJewelleryType,
  reason: FaSrSaleReason | null | undefined,
  preferred?: string | null,
): {
  exchange_action: "ပြန်လဲ" | "ပြန်ရောင်း" | null;
  exchange_pct: number | null;
  purchase_type: string | null;
  change_pct: number | null;
  return_pct: number | null;
} | null {
  const percents = saleReasonPercents(reason);
  if (!percents) return null;
  const { change_pct: changePct, return_pct: returnPct } = percents;

  let action: "ပြန်လဲ" | "ပြန်ရောင်း" | null = null;
  if (preferred === "ပြန်လဲ" || preferred === "ပြန်ရောင်း") action = preferred;
  else if (changePct != null && returnPct == null) action = "ပြန်လဲ";
  else if (returnPct != null && changePct == null) action = "ပြန်ရောင်း";
  else if (isGoldPurchaseJewellery(metal)) action = "ပြန်လဲ";
  else if (hasSaleNumber(returnPct) && !hasSaleNumber(changePct)) action = "ပြန်ရောင်း";
  else if (hasSaleNumber(changePct) && !hasSaleNumber(returnPct)) action = "ပြန်လဲ";

  return {
    exchange_action: action,
    exchange_pct: action === "ပြန်လဲ" ? changePct : action === "ပြန်ရောင်း" ? returnPct : null,
    purchase_type: action ? `${metal} ${action === "ပြန်လဲ" ? "Change" : "Return"}` : null,
    change_pct: changePct,
    return_pct: returnPct,
  };
}

export function applyInvoiceLookup(d: PVDraft, inv: FaSrPurchaseInvoiceLookup): PVDraft {
  const metal = d.jewellery_type;
  // Start from a blank item so values typed or carried from the previous
  // sale invoice cannot survive when the new invoice leaves a field empty.
  const item: ItemBlock = {
    ...emptyItem(),
    purchase_type: defaultPurchaseType(metal, d.purchase_mode),
    item_code: inv.item_code,
    item_category: inv.item_category ?? inv.item_group ?? null,
    density: inv.density,
    sale_amount: inv.sale_amount,
  };

  // Metal-specific sale line fields (shared sale_amount already set).
  if (metal === "Diamond") {
    item.diamond_qty = inv.diamond_qty;
    item.gem_qty = inv.gem_qty;
    item.diamond_carat = inv.diamond_carat;
    item.gem_carat = inv.gem_carat;
    item.total_gram = inv.item_total_gram;
  } else if (metal === "Platinum") {
    item.gram = inv.ready_to_sale_gram;
    item.one_gram_price = inv.pe1_gram_price;
  } else {
    const acOrNkSale = metal === "AC Gold" || metal === "Shan Shan NK";
    item.sale_item_g = acOrNkSale
      ? stableGram(gramOf(inv.item_kyat, inv.item_pe, inv.item_ywe))
      : gramOf(inv.item_kyat, inv.item_pe, inv.item_ywe);
    item.sale_deduct_g = acOrNkSale
      ? stableGram(gramOf(inv.wastage_kyat, inv.wastage_pe, inv.wastage_ywe))
      : gramOf(inv.wastage_kyat, inv.wastage_pe, inv.wastage_ywe);
    item.sale_let_khar = (inv.let_khar_fee ?? 0) + (inv.fee_other_amount ?? 0) || null;
    item.sale_gold_price = inv.gold_rate;
    item.sale_total_amount = inv.sale_amount;
    // Seed purchase weight rows from original sale so auto-calc can run.
    item.pur_item_g = item.sale_item_g;
    item.pur_deduct_g = item.sale_deduct_g;
    item.pur_gold_price = inv.gold_rate;
    item.pur_let_khar = item.sale_let_khar;
  }

  // Carry this invoice's အကြောင်းအရာ percentages into Return/Change.
  // Keep both Change and Return values so staff can check them again.
  // Diamond / Platinum open on the side that has the non-zero percent.
  // If the sale has none, leave % / ပြန်လဲ empty so the previous invoice's
  // Return/Change % does not stay on the form.
  const filled = exchangeFromSaleReason(metal, inv.sale_reason, null);
  if (filled) {
    item.sale_change_pct = filled.change_pct;
    item.sale_return_pct = filled.return_pct;
    item.sale_reason_kind = saleReasonPercents(inv.sale_reason)?.kind ?? null;
    if (filled.exchange_action) {
      item.exchange_action = filled.exchange_action;
      item.exchange_pct = filled.exchange_pct;
      item.purchase_type = filled.purchase_type;
    }
  }

  // အလေးချိန်နှင့်ဈေးနှုန်းတွက်ချက်မှု — shared weight/rate block for all metals.
  const exactGold = stableGram(gramOf(inv.item_kyat, inv.item_pe, inv.item_ywe));
  const exactDeduct = stableGram(gramOf(inv.wastage_kyat, inv.wastage_pe, inv.wastage_ywe));
  const acOrNk = metal === "AC Gold" || metal === "Shan Shan NK";
  const wGold = acOrNk
    ? stableGram(
        restoreRoundedGram(inv.w_gold_gram ?? null, exactGold) ??
          exactGold ??
          inv.w_gold_gram ??
          null,
      )
    : (inv.w_gold_gram ??
      (metal === "Platinum" ? inv.ready_to_sale_gram : null));
  const wDeduct = acOrNk
    ? stableGram(
        restoreRoundedGram(inv.w_deduction_gram ?? null, exactDeduct) ??
          inv.w_deduction_gram ??
          exactDeduct,
      )
    : inv.w_deduction_gram;

  return {
    ...d,
    branch_id: inv.branch_id ?? d.branch_id,
    sale_invoice_number: inv.invoice_no,
    sale_invoice_date: inv.invoice_date,
    sale_reason: inv.sale_reason ?? null,
    customer_name: inv.customer_name,
    phone_no: inv.customer_phone,
    nrc_no: inv.nrc_no,
    township: inv.township,
    state_region: inv.state_region,
    address: inv.address,
    w_dia: inv.w_diamond_gram ?? null,
    w_gold: wGold ?? null,
    w_deduct: wDeduct ?? null,
    w_qty: null,
    gold_rate: inv.gold_rate,
    gold_due_voucher: null,
    dia_due_calc: null,
    dia_due_voucher: null,
    deduct_due_voucher: null,
    let_khar_voucher: null,
    difference_amount: null,
    adjustment_amount: null,
    net_payment_amount: null,
    // Carry တာဝန်ခံများ from this sale invoice. Use the invoice values even
    // when blank so a previous invoice's staff does not stay on the form.
    cashier_name: inv.cashier_name ?? null,
    branch_manager_name: inv.branch_manager_name ?? null,
    sale_name: inv.sale_name ?? null,
    item,
  };
}

export function fromApi(v: FaSrPurchaseVoucher): PVDraft {
  const payload = (v.payload ?? {}) as {
    item?: ItemBlock;
    weights?: { dia?: number | null; gold?: number | null; deduct?: number | null; qty?: number | null };
    valuation?: {
      gold_rate?: number | null;
      gold_due?: number | null;
      dia_due?: number | null;
      dia_due_calc?: number | null;
      deduct_due?: number | null;
      let_khar?: number | null;
    };
  };
  return {
    jewellery_type: v.jewellery_type,
    purchase_mode: v.purchase_mode,
    branch_id: v.branch_id,
    voucher_no: v.voucher_no,
    voucher_date: v.voucher_date?.slice(0, 10) ?? null,
    online_offline: v.online_offline === "Online" ? "Online" : "Offline",
    sale_invoice_number: v.sale_invoice_number,
    sale_invoice_date: v.sale_invoice_date?.slice(0, 10) ?? null,
    sale_reason: null,
    customer_name: v.customer_name,
    nrc_no: v.nrc_no,
    phone_no: v.phone_no,
    township: v.township,
    state_region: v.state_region,
    address: v.address,
    item: { ...emptyItem(), ...(payload.item ?? {}) },
    w_dia: payload.weights?.dia ?? null,
    w_gold: payload.weights?.gold ?? null,
    w_deduct: payload.weights?.deduct ?? null,
    w_qty: payload.weights?.qty ?? null,
    gold_rate: payload.valuation?.gold_rate ?? null,
    gold_due_voucher: payload.valuation?.gold_due ?? null,
    dia_due_calc: payload.valuation?.dia_due_calc ?? null,
    dia_due_voucher: payload.valuation?.dia_due ?? null,
    deduct_due_voucher: payload.valuation?.deduct_due ?? null,
    let_khar_voucher: payload.valuation?.let_khar ?? null,
    difference_amount: v.difference_amount ?? null,
    adjustment_amount: v.adjustment_amount ?? null,
    net_payment_amount: v.net_payment_amount ?? null,
    payments: (v.payments ?? []).map((p) => ({
      clientKey: clientKey(),
      coa_id: p.coa_id,
      coa_name: p.coa_name,
      paid_type: p.paid_type === "Bank" ? "Bank" : "Cash",
      bank_code: p.bank_code,
      bank_name: p.bank_name,
      holder_name: p.holder_name,
      bank_account: p.bank_account,
      receipt: p.receipt_amount ?? null,
      payment: p.payment_amount ?? null,
      remark: p.remark,
      book_type: p.book_type === "director_office_book" ? "director_office_book" : "cash_book",
    })),
    cashier_name: v.cashier_name,
    branch_manager_name: v.branch_manager_name,
    sale_name: v.sale_name,
    operation_group: v.operation_group,
    restock_to_inventory: !!v.restock_to_inventory,
    notes: v.notes,
  };
}

export function payloadOf(d: PVDraft, dv: Derived): FaSrPurchaseVoucherInput {
  const it = d.item;
  return {
    jewellery_type: d.jewellery_type,
    purchase_mode: d.purchase_mode,
    purchase_type: (it.purchase_type as string | null) ?? null,
    exchange_action: (it.exchange_action as string | null) ?? null,
    branch_id: d.branch_id!,
    voucher_no: d.voucher_no || null,
    voucher_date: d.voucher_date!,
    online_offline: d.online_offline,
    sale_invoice_number: d.sale_invoice_number || null,
    sale_invoice_date: d.sale_invoice_date || null,
    customer_name: d.customer_name!,
    nrc_no: normalizeBurmeseNrc(d.nrc_no) || null,
    phone_no: normalizePhone(d.phone_no) || null,
    township: d.township || null,
    state_region: d.state_region || null,
    address: d.address || null,
    item_code: (it.item_code as string | null) ?? "",
    item_category: (it.item_category as string | null) ?? null,
    density: (it.density as string | null) ?? null,
    payload: {
      item: it,
      weights: {
        dia: d.w_dia,
        gold: d.w_gold,
        deduct: d.w_deduct,
        dia_gold: dv.w_dia_gold,
        total: dv.w_total,
        qty: d.w_qty,
      },
      valuation: {
        gold_rate: d.gold_rate,
        gold_due: d.gold_due_voucher,
        dia_due: d.dia_due_voucher,
        dia_due_calc: d.dia_due_calc,
        deduct_due: d.deduct_due_voucher,
        let_khar: d.let_khar_voucher,
        gold_due_calc: dv.gold_due_calc,
        deduct_due_calc: dv.deduct_due_calc,
        item_value_voucher: dv.item_value_voucher,
      },
      derived: {
        total_amount: dv.total_amount,
        density_gold_price: dv.density_gold_price,
        update_amount: dv.update_amount,
        update_pay_amount: dv.update_pay_amount,
      },
    },
    total_due_voucher: dv.total_due_voucher,
    difference_amount: d.difference_amount ?? 0,
    net_payable_voucher: dv.net_payable,
    pay_amount: dv.pay_amount ?? null,
    adjustment_amount: dv.adjustment_amount ?? 0,
    net_payment_amount: dv.net_payment_amount,
    check_amount: dv.check_amount,
    grand_total_receipt: dv.grand_receipt,
    grand_total_payment: dv.grand_payment,
    net_paid_amount: dv.net_paid,
    cashier_name: d.cashier_name || null,
    branch_manager_name: d.branch_manager_name || null,
    sale_name: d.sale_name || null,
    operation_group: d.operation_group || null,
    restock_to_inventory: d.restock_to_inventory,
    notes: d.notes || null,
    payments: d.payments.map(
      (p): FaSrPurchaseVoucherPayment => ({
        coa_id: p.coa_id,
        coa_name: p.coa_name,
        paid_type: p.paid_type,
        bank_code: p.bank_code,
        bank_name: p.bank_name,
        holder_name: p.holder_name,
        bank_account: p.bank_account,
        receipt_amount: p.receipt ?? 0,
        payment_amount: p.payment ?? 0,
        remark: p.remark,
        book_type: p.book_type,
      }),
    ),
  };
}

/** Client-side version of the backend financial rules. */
export function validateDraft(
  d: PVDraft,
  dv: Derived,
  phoneOverride = false,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (!d.branch_id) errors.branch_id = "ဆိုင်ခွဲအမှတ် is required.";
  if (!d.voucher_no?.trim()) errors.voucher_no = "ပြေစာအမှတ် is required.";
  if (!d.voucher_date) errors.voucher_date = "ရက်စွဲ is required.";
  if (!d.customer_name?.trim()) errors.customer_name = "ဝယ်ယူသူအမည် is required.";
  const phoneStatus = assessPhone(d.phone_no);
  if (phoneStatus === "empty") errors.phone_no = "ဖုန်းနံမှတ် is required.";
  else if (phoneStatus === "invalid")
    errors.phone_no = "Invalid phone number (e.g. 09xxxxxxxxx or +959xxxxxxxxx).";
  else if (phoneStatus === "unusual" && !phoneOverride)
    errors.phone_no = "ဖုန်းနံပါတ်ပုံစံ ထူးဆန်းနေပါသည် — အတည်ပြုပါ";
  if (!(d.item.item_code as string | null)?.trim())
    errors.item_code = "Item Code is required.";
  if (
    (d.purchase_mode === "Return" || d.purchase_mode === "Return Old") &&
    !d.sale_invoice_number?.trim()
  ) {
    errors.sale_invoice_number = "Sale Invoice Number is required.";
  }
  if (dv.net_payable <= 0)
    errors.net_payable_voucher = "အသားတင်ပေးရသည့်ငွေပမာဏ must be greater than zero.";
  // Check Amount and Net Paid stay visible. A difference from Net Payment
  // does not block save for any jewellery type.
  if (dv.net_payable > 0 && d.payments.length === 0)
    errors.payments = "At least one payment row is required.";
  d.payments.forEach((p, i) => {
    if (p.paid_type === "Bank") {
      for (const f of ["bank_code", "bank_name", "holder_name", "bank_account"] as const) {
        if (!p[f]?.trim())
          errors[`p.${p.clientKey}.${f}`] =
            "Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank.";
      }
    }
    if (!p.coa_id) errors[`p.${p.clientKey}.coa_id`] = "Account ID is required.";
    if ((p.receipt ?? 0) <= 0 && (p.payment ?? 0) <= 0)
      errors[`p.${p.clientKey}.receipt`] = "Receipt or Payment must be greater than zero.";
  });
  return errors;
}
