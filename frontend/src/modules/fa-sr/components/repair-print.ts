import type { FaSrRepair } from "@/modules/fa-sr/types";
import {
  FINISHED_TITLES,
  REPAIR_METALS,
  chargeLabel,
  formatNum,
  wastageLabel,
} from "@/modules/fa-sr/components/repair-model";

const esc = (v: unknown) =>
  String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

const CSS = `
  @page { size: A4; margin: 12mm; }
  * { font-family: "Pyidaungsu", "Myanmar Text", sans-serif; }
  body { color: #000; }
  h1 { text-align: center; font-size: 18px; margin: 0 0 8px; }
  .meta { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
  .meta td { padding: 2px 4px; vertical-align: top; }
  table.items { width: 100%; border-collapse: collapse; }
  .items th, .items td { border: 1px solid #333; padding: 4px 6px; font-size: 12px; }
  .items th { background: #f3f3f3; }
  .r { text-align: right; }
  .total td { font-weight: 700; }
  .sign { margin-top: 18px; }
  .sign div { margin-top: 8px; }
`;

function printDocument(html: string, title: string) {
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>${CSS}</style></head><body>${html}</body></html>`;
}

function metalTitle(row: FaSrRepair): string {
  return REPAIR_METALS.find((m) => m.key === row.jewellery_type)?.title ?? row.jewellery_type;
}

export function repairRegisterDocument(row: FaSrRepair) {
  const headers =
    row.jewellery_type === "diamond"
      ? ["Item Code", "Item Group", "Item Category", "Diamond Qty", "Gem Qty", "Diamond Carat", "Gem Carat", "Total Gram", "Ready to Sale Price"]
      : row.jewellery_type === "platinum"
        ? ["Item Code", "Item Group", "Item Category", "Ready to Sale Gram"]
        : ["Item Code", "Item Group", "Item Category", "ကျပ်", "ပဲ", "ရွေး", "ဂရမ်", "Ready to Sale Gram"];
  const cells =
    row.jewellery_type === "diamond"
      ? [row.item_code, row.item_group, row.item_category, formatNum(row.diamond_qty), formatNum(row.gem_qty), formatNum(row.diamond_carat), formatNum(row.gem_carat), formatNum(row.total_gram), formatNum(row.ready_to_sale_price)]
      : row.jewellery_type === "platinum"
        ? [row.item_code, row.item_group, row.item_category, formatNum(row.ready_to_sale_gram)]
        : [row.item_code, row.item_group, row.item_category, formatNum(row.kyat), formatNum(row.pe), formatNum(row.ywe), formatNum(row.gram), formatNum(row.ready_to_sale_gram)];

  return printDocument(`
    <h1>${esc(metalTitle(row))}</h1>
    <table class="meta">
      <tr><td>Repair Type - ${esc(row.repair_type === "shop" ? "Shop" : "Customer")}</td><td>Repair No - ${esc(row.repair_no)}</td></tr>
      <tr><td>ဆိုင်အမှတ် - ${esc(row.branch_label)}</td><td>Date - ${esc(row.repair_date)}</td></tr>
    </table>
    <table class="items">
      <tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>
      <tr>${cells.map((c) => `<td>${esc(c)}</td>`).join("")}</tr>
    </table>
    <div class="sign">
      <div>SR Voucher No - ${esc(row.sr_voucher_no)}</div>
      <div>ပြင်ဆင်လိုသည့် အကြောင်းအရာ - ${esc(row.repair_reason)}</div>
      <div>Due Date - ${esc(row.due_date)}</div>
      <div>အရောင်းအမည် - ${esc(row.seller_name)}</div>
      <div>မန်နေဂျာအမည် - ${esc(row.manager_name)}</div>
      <div>စာရင်းဌာနသိရှိကြောင်း - ${esc(row.accounts_ack)}</div>
    </div>
  `, `${row.repair_no} Register`);
}

export function repairFinishedDocument(row: FaSrRepair) {
  const payload = row.finished_payload;
  const gold = row.jewellery_type === "gold";
  const chargeRows = (payload?.charges ?? [])
    .map((line) => {
      if (gold) {
        return `<tr><td>${esc(chargeLabel(row.jewellery_type, line.key))}</td><td class="r">${esc(formatNum(line.gram))}</td><td class="r">${esc(formatNum(line.kyat))}</td><td class="r">${esc(formatNum(line.pe))}</td><td class="r">${esc(formatNum(line.ywe))}</td><td class="r">${esc(formatNum(line.gold_price))}</td><td class="r">${esc(formatNum(line.amount))}</td></tr>`;
      }
      return `<tr><td>${esc(chargeLabel(row.jewellery_type, line.key))}</td><td class="r">${esc(formatNum(line.gram))}</td><td class="r">${esc(formatNum(line.gram_price))}</td><td class="r">${esc(formatNum(line.amount))}</td></tr>`;
    })
    .join("");
  const wastage = (payload?.wastage ?? [])
    .map((line) => `<tr><td>${esc(wastageLabel(line.key))}</td><td class="r">${esc(formatNum(line.gram))}</td></tr>`)
    .join("");
  const scrap = (payload?.scrap ?? [])
    .map((line) => `<tr><td>${esc(line.label)}</td><td class="r">${esc(formatNum(line.gram))}</td><td class="r">${esc(formatNum(line.kyat))}</td><td class="r">${esc(formatNum(line.pe))}</td><td class="r">${esc(formatNum(line.ywe))}</td></tr>`)
    .join("");

  return printDocument(`
    <h1>${esc(FINISHED_TITLES[row.jewellery_type])}</h1>
    <table class="meta">
      <tr><td>SR Voucher No - ${esc(row.sr_voucher_no)}</td><td>Repair Finished Date - ${esc(row.finished_date)}</td></tr>
      <tr><td>Repair No - ${esc(row.repair_no)}</td><td>ဆိုင်အမှတ် - ${esc(row.branch_label)}</td></tr>
    </table>
    <table class="items">
      <tr>${gold ? "<th>Charges Title</th><th>Gram</th><th>K</th><th>P</th><th>Y</th><th>Gold Price</th><th>Amount</th>" : "<th>Charges Title</th><th>Gram</th><th>1 Gram Price</th><th>Amount</th>"}</tr>
      ${chargeRows}
      <tr class="total"><td>စုစုပေါင်း ကုန်ကျစရိတ်</td><td colspan="${gold ? 5 : 2}"></td><td class="r">${esc(formatNum(payload?.total_charges ?? row.total_charges))}</td></tr>
    </table>
    ${gold ? "" : `<h1 style="margin-top:14px;font-size:15px">အလျော့</h1><table class="items">${wastage}<tr class="total"><td>စုစုပေါင်းအလျော့</td><td class="r">${esc(formatNum(payload?.total_wastage))}</td></tr></table>`}
    <h1 style="margin-top:14px;font-size:15px">ဖြတ်စပစ္စည်းစာရင်း</h1>
    <table class="items"><tr><th></th><th>Gram</th><th>K</th><th>P</th><th>Y</th></tr>${scrap}</table>
  `, `${row.repair_no} Finished`);
}
