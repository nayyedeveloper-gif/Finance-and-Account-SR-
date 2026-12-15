"use client";

import type {
  FaSrAdvancePayment,
  FaSrAdvanceReceiptVoucher,
} from "@/modules/fa-sr/types";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import { toast } from "sonner";

const esc = (s: string | number | null | undefined) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const PRINT_CSS = `
    * { font-family: "Pyidaungsu", "Myanmar Text", sans-serif; font-size: 12px; }
    body { margin: 20px; color: #000; }
    .logo { display: block; margin: 0 auto 4px; height: 64px; }
    h1 { text-align: center; font-size: 18px; margin: 0 0 10px; }
    table.head { width: 100%; margin-bottom: 8px; border-collapse: collapse; }
    .head td { padding: 1px 4px 1px 0; vertical-align: top; }
    .head .lbl { width: 8.5rem; white-space: nowrap; }
    .head .dash { width: 1rem; }
    table.items { width: 100%; border-collapse: collapse; margin-top: 6px; }
    .items th, .items td { border: 1px solid #333; padding: 3px 5px; font-size: 11px; }
    .items th { background: #eee; }
    .r { text-align: right; } .c { text-align: center; }
    .items .total td { font-weight: 700; }
    table.bank { margin-top: 10px; }
    .bank-note { margin-top: 8px; font-size: 11px; font-style: italic; }
    .sig { margin-top: 56px; white-space: pre-wrap; display: flex; justify-content: space-between; }
    .sig div { width: 24%; }`;

type BankLine = {
  paid_type: string;
  bank_code: string | null;
  bank_name: string | null;
  holder_name: string | null;
  bank_account: string | null;
};

const bankBlock = (lines: BankLine[]) => {
  const banks = lines.filter((i) => i.paid_type === "Bank");
  if (!banks.length) return "";
  return `<table class="items bank"><tr><th>Bank Code</th><th>Bank Name</th><th>Holder Name</th><th>Bank Account</th></tr>
    ${banks
      .map(
        (it) => `<tr><td>${esc(it.bank_code)}</td><td>${esc(it.bank_name)}</td>
          <td>${esc(it.holder_name)}</td><td>${esc(it.bank_account)}</td></tr>`,
      )
      .join("")}</table>`;
};

const openPrintWindow = (title: string): Window | null => {
  const w = window.open("", "_blank", "width=1100,height=750");
  if (!w) {
    toast.error("Popup blocked — allow popups to print");
    return null;
  }
  return w;
};

const finish = (w: Window) => {
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
};

/** ADVANCE PAYMENT VOUCHER — the issued Advance Payment Vr. */
export function printAdvancePaymentVoucher(a: FaSrAdvancePayment) {
  const w = openPrintWindow(a.advance_vr);
  if (!w) return;

  const items = a.lines ?? [];
  const total = items.reduce((s, i) => s + (i.amount ?? 0), 0);
  const rows = items
    .map(
      (it, i) => `<tr>
        <td class="c">${i + 1}</td>
        <td>${esc(it.descriptions)}</td>
        <td class="r">${formatMoney(it.amount)}</td>
        <td>${esc(it.coa_name)}</td>
        <td class="c">${esc(it.paid_type)}</td>
        <td>${esc(it.remark)}</td></tr>`,
    )
    .join("");

  w.document.write(`<html><head><title>${esc(a.advance_vr)}</title><style>${PRINT_CSS}</style></head><body>
    <img class="logo" src="/images/29-logo.png" alt="29 ရတနာ" />
    <h1>ADVANCE PAYMENT VOUCHER</h1>
    <table class="head"><tr>
      <td style="width:55%">
        <table class="head">
          <tr><td class="lbl">ဆိုင်အမှတ်</td><td class="dash">-</td><td>${esc(a.branch_name)}</td></tr>
          <tr><td class="lbl">ငွေထုတ်သူအမည်</td><td class="dash">-</td><td>${esc(a.name)}</td></tr>
          <tr><td class="lbl">Due Information</td><td class="dash">-</td><td>${esc(a.due_date)}</td></tr>
        </table>
      </td>
      <td>
        <table class="head">
          <tr><td class="lbl">ပြေစာအမှတ်</td><td class="dash">-</td><td><b>${esc(a.advance_vr)}</b></td></tr>
          <tr><td class="lbl">ရက်စွဲ</td><td class="dash">-</td><td>${esc(a.advance_date)}</td></tr>
          <tr><td class="lbl">Book Type</td><td class="dash">-</td><td>${esc(a.book_type)}</td></tr>
        </table>
      </td>
    </tr></table>
    <table class="items"><tr><th>No</th><th>Descriptions</th><th>Advance Payment Amount</th><th>Account Name</th><th>Paid Type</th><th>Remark</th></tr>
    ${rows}
    <tr class="total"><td colspan="2">Grand Total Amount</td><td class="r">${formatMoney(total)}</td><td colspan="3"></td></tr></table>
    ${bankBlock(items)}
    <div class="sig">
      <div>Cashier\n<b>${esc(a.cashier_name)}</b></div>
      <div>Received By\n( Name &amp; Sign )\n<b>${esc(a.name)}</b></div>
      <div>Account By\n<b>${esc(a.account_by)}</b></div>
      <div>Approving / Authority\n<b>${esc(a.approving_authority)}</b></div>
    </div>
  </body></html>`);
  finish(w);
}

/** Minimal parent context needed by the receipt voucher print layout —
 *  satisfied by both FaSrAdvancePayment and the flat receipt row's
 *  `advance` sub-object. */
export interface FaSrAdvancePrintContext {
  advance_vr: string;
  name: string;
  branch_name?: string | null;
  book_type: string;
  cashier_name?: string | null;
  account_by?: string | null;
  approving_authority?: string | null;
}

/** ADVANCE RECEIPT VOUCHER — one settlement of an advance. */
export function printAdvanceReceiptVoucher(
  a: FaSrAdvancePrintContext,
  v: Pick<FaSrAdvanceReceiptVoucher, "receipt_vr" | "receipt_date" | "amount" | "lines">,
) {
  const w = openPrintWindow(v.receipt_vr ?? "receipt");
  if (!w) return;

  const items = v.lines ?? [];
  const rows = items
    .map(
      (it, i) => `<tr>
        <td class="c">${i + 1}</td>
        <td>${esc(it.descriptions)}</td>
        <td>${esc(it.reference)}</td>
        <td class="r">${formatMoney(it.amount)}</td>
        <td>${esc(it.coa_name)}</td>
        <td class="c">${esc(it.paid_type)}</td>
        <td>${esc(it.remark)}</td></tr>`,
    )
    .join("");

  w.document.write(`<html><head><title>${esc(v.receipt_vr)}</title><style>${PRINT_CSS}</style></head><body>
    <img class="logo" src="/images/29-logo.png" alt="29 ရတနာ" />
    <h1>ADVANCE RECEIPT VOUCHER</h1>
    <table class="head"><tr>
      <td style="width:55%">
        <table class="head">
          <tr><td class="lbl">ဆိုင်အမှတ်</td><td class="dash">-</td><td>${esc(a.branch_name)}</td></tr>
          <tr><td class="lbl">ငွေသွင်းသူအမည်</td><td class="dash">-</td><td>${esc(a.name)}</td></tr>
          <tr><td class="lbl">Reference</td><td class="dash">-</td><td>${esc(a.advance_vr)}</td></tr>
        </table>
      </td>
      <td>
        <table class="head">
          <tr><td class="lbl">ပြေစာအမှတ်</td><td class="dash">-</td><td><b>${esc(v.receipt_vr)}</b></td></tr>
          <tr><td class="lbl">ရက်စွဲ</td><td class="dash">-</td><td>${esc(v.receipt_date)}</td></tr>
          <tr><td class="lbl">Book Type</td><td class="dash">-</td><td>${esc(a.book_type)}</td></tr>
        </table>
      </td>
    </tr></table>
    <table class="items"><tr><th>No</th><th>Descriptions</th><th>Reference</th><th>Advance Receipt Amount</th><th>Account Name</th><th>Paid Type</th><th>Remark</th></tr>
    ${rows}
    <tr class="total"><td colspan="3">Grand Total Amount</td><td class="r">${formatMoney(v.amount)}</td><td colspan="3"></td></tr></table>
    ${bankBlock(items)}
    <div class="sig">
      <div>Cashier\n<b>${esc(a.cashier_name)}</b></div>
      <div>Paid By\n( Name &amp; Sign )\n<b>${esc(a.name)}</b></div>
      <div>Account By\n<b>${esc(a.account_by)}</b></div>
      <div>Approving / Authority\n<b>${esc(a.approving_authority)}</b></div>
    </div>
  </body></html>`);
  finish(w);
}
