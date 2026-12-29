"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  lookupSaleInvoiceForReturn,
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrDensities,
  useFaSrDensityMutations,
  useFaSrItemCategories,
  useFaSrItemCategoryMutations,
  useFaSrPurchaseVoucher,
  useFaSrPurchaseVoucherMutations,
  useFaSrSalesInvoices,
} from "@/modules/fa-sr/hooks";
import {
  NRC_CITIZENSHIPS,
  NRC_STATES,
  NRC_TOWNSHIPS,
  type NrcParts,
  composeNrc,
  normalizeBurmeseNrc,
  parseNrc,
  partialNrcText,
  toMmDigits,
} from "@/modules/fa-sr/nrc-data";
import {
  getTownshipsForRegion,
  MYANMAR_REGIONS,
} from "@/modules/fa-sr/myanmar-locations";
import {
  formatGoldGram,
  gramOfForMetal,
  normalizePhone,
  PHONE_CHARS,
} from "@/modules/fa-sr/components/sales-invoice-model";
import { assessPhone } from "@/modules/fa-sr/phone";
import {
  PhoneHelper,
  PhoneOverrideCheck,
} from "@/modules/fa-sr/components/phone-field";
import type {
  FaSrBranch,
  FaSrPurchaseJewelleryType,
  FaSrPurchaseMode,
  FaSrPurchaseVoucher,
} from "@/modules/fa-sr/types";
import {
  type PVDraft,
  type PaymentDraft,
  type ItemField,
  applyInvoiceLookup,
  exchangeFromSaleReason,
  saleReasonPercents,
  derive,
  emptyDraft,
  emptyPayment,
  fromApi,
  num,
  payloadOf,
  resetModeFields,
  round2,
  validateDraft,
} from "@/modules/fa-sr/components/purchase-voucher-model";
import {
  CalcWeightRow,
  ManualWeightRow,
} from "@/modules/fa-sr/components/weight-rows";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import { EmployeeSearchSelect, BRAND_AMBASSADOR_POSITION } from "@/modules/fa-sr/components/employee-search-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecimalInput } from "@/modules/fa-sr/components/decimal-input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TruncatedText } from "@/components/ui/truncated-text";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Loader2, Pencil, Plus, Printer, Trash2, X } from "lucide-react";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { toast } from "sonner";
import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { StaffEditWindowNotice } from "@/modules/fa-sr/components/staff-edit-window-notice";
import { cn } from "@/lib/utils";
import {
  JEWELLERY_TYPE_CONFIG,
  isGoldPurchaseJewellery,
  purchaseJewelleryToInvoiceMetal,
} from "@/modules/fa-sr/jewellery-type-config";
import {
  densityDisplayValue,
  densitySelectOptions,
  densitySelectValue,
} from "@/modules/fa-sr/density-options";

export type PurchaseVoucherDrawerRequest = {
  id: string | null;
  mode: "view" | "edit";
  metal?: FaSrPurchaseJewelleryType;
};

interface Props {
  request: PurchaseVoucherDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const fmtMoney = (n: number | null | undefined) =>
  n == null ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });

const MODE_TABS: { key: FaSrPurchaseMode; label: string }[] = [
  { key: "Return", label: "Return" },
  { key: "Return Old", label: "Return Old" },
  { key: "Repurchase", label: "Repurchase" },
];

/** Sheet titles from JEWELLERY_TYPE_CONFIG (Diamond keeps Excel "Diamond&Gem"). */
const METAL_LABEL: Record<FaSrPurchaseJewelleryType, string> = {
  Diamond: "Diamond&Gem",
  Platinum: JEWELLERY_TYPE_CONFIG.platinum.label,
  Gold: JEWELLERY_TYPE_CONFIG.gold.label,
  "AC Gold": "AC Gold",
  "Shan Shan NK": "Shan Shan NK",
};

const CHANNEL_OPTIONS = [
  { value: "Offline", label: "Offline" },
  { value: "Online", label: "Online" },
];

const EXCHANGE_OPTIONS = [
  { value: "ပြန်လဲ", label: "ပြန်လဲ" },
  { value: "ပြန်ရောင်း", label: "ပြန်ရောင်း" },
];

const BOOK_TYPE_OPTIONS = [
  { value: "cash_book", label: "Cash Book" },
  { value: "director_office_book", label: "Director Office Book" },
];

const OPERATION_GROUP_OPTIONS = [
  { value: "Operation Sale", label: "Operation Sale" },
  { value: "Key Account Sale", label: "Key Account Sale" },
];

function purchaseTypeOptions(metal: FaSrPurchaseJewelleryType, mode: FaSrPurchaseMode) {
  const opts = mode === "Repurchase"
    ? [`${metal} Repurchase`]
    : [`${metal} Return`, `${metal} Change`];
  return opts.map((v) => ({ value: v, label: v }));
}

/* ------------------------------- print ------------------------------- */

function esc(s: string | number | null | undefined) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** Standalone print window — Purchase Voucher layout matching the sheets. */
function printPurchaseVoucher(v: FaSrPurchaseVoucher) {
  const w = window.open("", "_blank", "width=1100,height=750");
  if (!w) {
    toast.error("Popup blocked — allow popups to print");
    return;
  }
  const payRows = (v.payments ?? [])
    .map(
      (p, i) => `<tr>
        <td class="c">${i + 1}</td>
        <td>${esc(p.coa_id)}</td><td>${esc(p.coa_name)}</td>
        <td class="c">${esc(p.paid_type)}</td>
        <td>${esc([p.bank_name, p.bank_account].filter(Boolean).join(" · "))}</td>
        <td class="r">${fmtMoney(p.receipt_amount)}</td>
        <td class="r">${fmtMoney(p.payment_amount)}</td>
        <td>${esc(p.remark)}</td></tr>`,
    )
    .join("");

  w.document.write(`<html><head><title>${esc(v.voucher_no)}</title><style>
    * { font-family: "Pyidaungsu", "Myanmar Text", sans-serif; font-size: 12px; }
    body { margin: 20px; color: #000; }
    .logo { display: block; margin: 0 auto 4px; height: 64px; }
    h1 { text-align: center; font-size: 18px; margin: 0 0 10px; }
    table.head { width: 100%; margin-bottom: 8px; border-collapse: collapse; }
    .head td { padding: 1px 4px 1px 0; vertical-align: top; }
    .head .lbl { width: 11rem; white-space: nowrap; }
    .head .dash { width: 1rem; }
    table.items { width: 100%; border-collapse: collapse; margin-top: 6px; }
    .items th, .items td { border: 1px solid #333; padding: 3px 5px; font-size: 11px; }
    .items th { background: #eee; }
    .r { text-align: right; } .c { text-align: center; }
    .items .total td { font-weight: 700; }
    .sig { margin-top: 56px; white-space: pre-wrap; display: flex; justify-content: space-between; }
    .sig div { width: 24%; }
  </style></head><body>
    <img class="logo" src="/images/29-logo.png" alt="29 ရတနာ" />
    <h1>PURCHASE VOUCHER — ${esc(v.purchase_mode)} (${esc(v.jewellery_type)})</h1>
    <table class="head"><tr>
      <td style="width:52%">
        <table class="head">
        <tr><td class="lbl">ဆိုင်ခွဲအမှတ်</td><td class="dash">-</td><td>${esc(v.branch_label ?? v.branch_name)}</td></tr>
        <tr><td class="lbl">ဝယ်ယူသူအမည်</td><td class="dash">-</td><td>${esc(v.customer_name)}</td></tr>
        <tr><td class="lbl">နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်</td><td class="dash">-</td><td>${esc(v.nrc_no)}</td></tr>
        <tr><td class="lbl">ဖုန်းနံမှတ်</td><td class="dash">-</td><td>${esc(v.phone_no)}</td></tr>
        <tr><td class="lbl">လိပ်စာ</td><td class="dash">-</td><td>${esc([v.township, v.state_region].filter(Boolean).join(", "))}</td></tr>
        </table>
      </td>
      <td>
        <table class="head">
        <tr><td class="lbl">ပြေစာအမှတ်</td><td class="dash">-</td><td><b>${esc(v.voucher_no)}</b></td></tr>
        <tr><td class="lbl">ရက်စွဲ</td><td class="dash">-</td><td>${esc(v.voucher_date?.slice(0, 10))}</td></tr>
        <tr><td class="lbl">Purchase Type</td><td class="dash">-</td><td>${esc(v.purchase_type)}</td></tr>
        <tr><td class="lbl">Item Code</td><td class="dash">-</td><td>${esc(v.item_code)}</td></tr>
        ${v.sale_invoice_number ? `<tr><td class="lbl">Sale Invoice</td><td class="dash">-</td><td>${esc(v.sale_invoice_number)} (${esc(v.sale_invoice_date?.slice(0, 10))})</td></tr>` : ""}
        </table>
      </td>
    </tr></table>
    <table class="items">
      <tr><th>Descriptions</th><th>Voucher Amount</th></tr>
      <tr><td>စုစုပေါင်းကျသင့်ငွေ</td><td class="r">${fmtMoney(v.total_due_voucher)}</td></tr>
      <tr><td>ခြားနားချက်ငွေပမာဏ</td><td class="r">${fmtMoney(v.difference_amount)}</td></tr>
      <tr class="total"><td>အသားတင်ပေးရသည့်ငွေပမာဏ</td><td class="r">${fmtMoney(v.net_payable_voucher)}</td></tr>
    </table>
    <table class="items">
      <tr><th>No</th><th>Account ID</th><th>Account Name</th><th>Paid Type</th><th>Bank</th><th>Receipt</th><th>Payment</th><th>Remark</th></tr>
      ${payRows}
      <tr class="total"><td colspan="5">Grand Total</td><td class="r">${fmtMoney(v.grand_total_receipt)}</td><td class="r">${fmtMoney(v.grand_total_payment)}</td><td></td></tr>
      <tr class="total"><td colspan="5">Net Paid Amount</td><td colspan="2" class="r">${fmtMoney(v.net_paid_amount)}</td><td></td></tr>
    </table>
    <div class="sig">
      <div>Cashier\n<b>${esc(v.cashier_name)}</b></div>
      <div>Branch Manager\n<b>${esc(v.branch_manager_name)}</b></div>
      <div>Sale\n<b>${esc(v.sale_name)}</b></div>
      <div>Operation Group\n<b>${esc(v.operation_group)}</b></div>
    </div>
  </body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
}

/* ------------------------------- atoms ------------------------------- */

const inputCls = "h-9 text-sm";
const numCls = "h-9 text-sm text-right tabular-nums";
const errCls = "border-rose-500 focus-visible:ring-rose-500/40";

/** Labelled cell inside the payment-row card grid (same as Sales Invoice). */
function PayCell({
  label,
  span,
  errKey,
  error,
  children,
}: {
  label: string;
  span: string;
  errKey?: string;
  error?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={cn("min-w-0", span)} data-ferr={errKey}>
      <div className="mb-0.5 text-[10px] text-muted-foreground">{label}</div>
      {children}
      {error ? (
        <p className="mt-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : null}
    </div>
  );
}

function Field({
  label,
  children,
  required,
  errKey,
  error,
  className,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
  errKey?: string;
  error?: string;
  className?: string;
}) {
  return (
    <div className={cn("space-y-1", className)} data-ferr={errKey}>
      <Label className="text-xs font-medium text-muted-foreground">
        {label}
        {required ? <span className="ml-0.5 text-rose-500">*</span> : null}
      </Label>
      {children}
      {error ? <p className="text-xs text-rose-500">{error}</p> : null}
    </div>
  );
}

function ReadOnly({ value, money }: { value: string | number | null | undefined; money?: boolean }) {
  return (
    <div className="flex h-9 items-center rounded-md border border-border/60 bg-muted/30 px-3 text-sm">
      <TruncatedText>{money ? fmtMoney(num(value)) : value || "—"}</TruncatedText>
    </div>
  );
}

function groupCard(title: React.ReactNode, children: React.ReactNode, actions?: React.ReactNode) {
  return (
    <section className="rounded-xl border border-border/70">
      <header className="flex items-center justify-between border-b border-border/60 bg-muted/30 px-4 py-2">
        <h3 className="text-sm font-semibold">{title}</h3>
        {actions}
      </header>
      <div className="space-y-3 p-4">{children}</div>
    </section>
  );
}

type SpecMasterField = "item_category" | "density";

/** Master-name options with a "—" clear row and a legacy fallback for stored values. */
function masterNameOptions(
  rows: Array<{ name: string }> | null | undefined,
  current: string,
) {
  const names = (rows ?? []).map((row) => row.name).filter(Boolean);
  const options = [
    { value: "", label: "—", searchKeywords: "clear none blank" },
    ...names.map((name) => ({ value: name, label: name, searchKeywords: name })),
  ];
  if (current && !names.includes(current)) {
    options.splice(1, 0, {
      value: current,
      label: `${current} (current)`,
      searchKeywords: current,
    });
  }
  return options;
}

/* ------------------------------- drawer ------------------------------- */

export function PurchaseVoucherDrawer({ request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  const isNew = rendered && request.id === null;
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<PVDraft | null>(null);
  const [dirty, setDirty] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [ferrs, setFerrs] = useState<Record<string, string>>({});
  const [phoneOverride, setPhoneOverride] = useState(false);
  const ferr = (k: string) => ferrs[k];
  const lastLookupRef = useRef<string>("");
  const [nrc, setNrc] = useState<NrcParts>({ state: "", township: "", citizenship: "", digits: "" });
  const [nrcMode, setNrcMode] = useState<"registered" | "other">("registered");
  const [inlineMasterKey, setInlineMasterKey] = useState<SpecMasterField | null>(null);
  const [inlineMasterForm, setInlineMasterForm] = useState({ name: "", prefix: "" });
  const [inlineMasterSaving, setInlineMasterSaving] = useState(false);

  const voucherId = request?.id ?? null;
  const { data: row, loading: initialLoading } = useFaSrPurchaseVoucher(
    rendered ? voucherId : null,
  );
  const { createVoucher, updateVoucher, loading: saving } =
    useFaSrPurchaseVoucherMutations();
  const { data: branches } = useFaSrBranches();
  const { lockedBranchId, lockedBranchLabel, isBranchLocked } = useInventoryBranchScope();
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");
  const { data: itemCategoryRows, refetch: refetchItemCategories } = useFaSrItemCategories();
  const { data: densityRows, refetch: refetchDensities } = useFaSrDensities();
  const { createCategory } = useFaSrItemCategoryMutations();
  const { createDensity } = useFaSrDensityMutations();

  const editable = mode === "edit";
  const { canEdit: staffCanEdit } = useStaffEditWindow(
    isNew ? null : row?.created_at,
  );
  const metal = draft?.jewellery_type ?? request?.metal ?? "Diamond";
  const metalApi = purchaseJewelleryToInvoiceMetal(metal);
  const formatPurchaseGram = (gram: number) =>
    formatGoldGram(
      gram,
      metal === "AC Gold" ? "gold-ac" : metal === "Shan Shan NK" ? "gold-nk" : metal,
    );
  const purchaseGramOf = (
    kyat: number | null | undefined,
    pe: number | null | undefined,
    ywe: number | null | undefined,
  ) => {
    if (metal === "AC Gold" || metal === "Shan Shan NK") {
      return gramOfForMetal(
        metal === "AC Gold" ? "gold-ac" : "gold-nk",
        kyat,
        pe,
        ywe,
      );
    }
    if (kyat == null && pe == null && ywe == null) return null;
    return ((kyat ?? 0) + (pe ?? 0) / 16 + (ywe ?? 0) / 128) * 16.329;
  };
  // Org-wide sale invoices — customers may return items sold at any branch.
  const { data: saleInvoices } = useFaSrSalesInvoices({ metal: metalApi });

  const dv = useMemo(
    () => (draft ? derive(draft, densityRows) : null),
    [draft, densityRows],
  );

  const branchOptions = useMemo(() => {
    const opts = (branches ?? []).map((b: FaSrBranch) => ({
      value: b.id,
      label: b.mtl_shop_no?.trim() || b.name,
    }));
    if (isBranchLocked && lockedBranchId) {
      const filtered = opts.filter((b) => b.value === lockedBranchId);
      if (filtered.length === 0) {
        return [
          {
            value: lockedBranchId,
            label: lockedBranchLabel?.trim() || lockedBranchId,
          },
        ];
      }
      return filtered;
    }
    return opts;
  }, [branches, isBranchLocked, lockedBranchId, lockedBranchLabel]);
  const coaOptions = useMemo(
    () =>
      (coaRows ?? [])
        .filter((r) => r.account_id)
        .map((r) => ({ value: r.account_id!, label: `${r.account_id} — ${r.account_name ?? ""}` })),
    [coaRows],
  );
  const bankOptions = useMemo(
    () =>
      (bankRows ?? [])
        .filter((r) => r.bank_code)
        .map((r) => ({
          value: r.bank_code!,
          label: `${r.bank_name ?? ""} (${r.bank_code})`,
        })),
    [bankRows],
  );
  const invoiceOptions = useMemo(
    () =>
      (saleInvoices ?? []).map((inv) => ({
        value: inv.invoice_no,
        label: `${inv.invoice_no} — ${inv.customer_name ?? ""} (${inv.invoice_date?.slice(0, 10)})`,
      })),
    [saleInvoices],
  );

  /* ---------- customer-info option lists (same as Sales Invoice) ---------- */

  const nrcStateOptions = useMemo(
    () =>
      NRC_STATES.map((s) => ({
        value: s.mm,
        label: `${s.mm} — ${s.stateMm}`,
        searchKeywords: `${s.en} ${s.stateEn}`,
      })),
    [],
  );

  const nrcTownshipOptions = useMemo(() => {
    const st = NRC_STATES.find((s) => s.mm === nrc.state || s.en === nrc.state);
    if (!st) return [];
    return NRC_TOWNSHIPS.filter((t) => t.state === st.value).map((t) => ({
      value: t.mm,
      label: `(${t.en}) ${t.mm}`,
      searchKeywords: `${t.en} ${t.mm}`,
    }));
  }, [nrc.state]);

  const nrcCitizenOptions = useMemo(
    () =>
      NRC_CITIZENSHIPS.map((c) => ({
        value: c.mm,
        label: `(${c.en}) ${c.mm}`,
        searchKeywords: c.en,
      })),
    [],
  );

  const regionOptions = useMemo(() => {
    const opts = MYANMAR_REGIONS.map((r) => ({
      value: r.value,
      label: r.label,
      searchKeywords: r.label,
    }));
    if (
      draft?.state_region &&
      !MYANMAR_REGIONS.some((r) => r.value === draft.state_region)
    ) {
      opts.unshift({
        value: draft.state_region,
        label: draft.state_region,
        searchKeywords: draft.state_region,
      });
    }
    return opts;
  }, [draft?.state_region]);

  const townshipOptions = useMemo(() => {
    const townships = getTownshipsForRegion(draft?.state_region ?? "");
    const opts = townships.map((t) => ({
      value: t.value,
      label: t.label,
      searchKeywords: t.label,
    }));
    if (draft?.township && !townships.some((t) => t.value === draft.township)) {
      opts.unshift({
        value: draft.township,
        label: draft.township,
        searchKeywords: draft.township,
      });
    }
    return opts;
  }, [draft?.state_region, draft?.township]);

  /** Split a stored nrc_no into the structured pickers (same rule as Sales Invoice). */
  const syncNrc = (nrcNo: string | null | undefined) => {
    const parsed = parseNrc(nrcNo);
    setNrc(parsed ?? { state: "", township: "", citizenship: "", digits: "" });
    setNrcMode(parsed || !nrcNo?.trim() ? "registered" : "other");
  };

  // mount / request transitions
  useEffect(() => {
    if (!rendered) return;
    setVisible(true);
    setMode(request.mode);
    setDirty(false);
    setFerrs({});
    lastLookupRef.current = "";
    if (request.id === null) {
      const fresh = emptyDraft(request.metal ?? "Diamond");
      if (lockedBranchId) fresh.branch_id = lockedBranchId;
      setDraft(fresh);
      setNrc({ state: "", township: "", citizenship: "", digits: "" });
      setNrcMode("registered");
    } else {
      setDraft(null);
    }
    setPhoneOverride(false);
  }, [rendered, request?.id, request?.mode, request?.metal, lockedBranchId]);

  // Staff: Return / Return Old / Repurchase always post at their shop.
  useEffect(() => {
    if (!isBranchLocked || !lockedBranchId || !draft || !isNew) return;
    if (draft.branch_id === lockedBranchId) return;
    setDraft((d) => (d ? { ...d, branch_id: lockedBranchId } : d));
  }, [isBranchLocked, lockedBranchId, isNew, draft?.branch_id]);

  useEffect(() => {
    if (rendered && !isNew && row && !draft) {
      const next = fromApi(row);
      setDraft(next);
      syncNrc(next.nrc_no);
      setPhoneOverride(assessPhone(next.phone_no) === "unusual");
    }
  }, [rendered, isNew, row, draft]);

  // Reopened Diamond / Platinum returns still need the sale invoice's
  // Change and Return percents so staff can check them again.
  useEffect(() => {
    if (isNew || !draft || draft.purchase_mode === "Repurchase") return;
    if (draft.jewellery_type !== "Diamond" && draft.jewellery_type !== "Platinum") return;
    const no = draft.sale_invoice_number?.trim();
    if (!no) return;
    if (num(draft.item.sale_change_pct) != null || num(draft.item.sale_return_pct) != null) return;
    let cancelled = false;
    void lookupSaleInvoiceForReturn(no, draft.jewellery_type).then((inv) => {
      if (cancelled || !inv) return;
      const percents = saleReasonPercents(inv.sale_reason);
      if (!percents) return;
      setDraft((d) => {
        if (!d || d.sale_invoice_number?.trim() !== no) return d;
        return {
          ...d,
          sale_reason: inv.sale_reason ?? d.sale_reason,
          item: {
            ...d.item,
            sale_change_pct: percents.change_pct,
            sale_return_pct: percents.return_pct,
            sale_reason_kind: percents.kind,
          },
        };
      });
    });
    return () => {
      cancelled = true;
    };
  }, [
    draft?.jewellery_type,
    draft?.purchase_mode,
    draft?.sale_invoice_number,
    draft?.item.sale_change_pct,
    draft?.item.sale_return_pct,
    isNew,
  ]);

  const patch = (p: Partial<PVDraft>) => {
    setDirty(true);
    setDraft((d) => (d ? { ...d, ...p } : d));
  };
  const patchItem = (key: string, v: ItemField) => {
    setDirty(true);
    setDraft((d) => {
      if (!d) return d;
      const item = { ...d.item, [key]: v };
      if (key === "density") {
        const name = typeof v === "string" ? v : "";
        const match = (densityRows ?? []).find((row) => row.name === name);
        item.density_prefix = name ? (match?.prefix ?? null) : null;
      }
      if (d.purchase_mode !== "Repurchase") {
        const actionFromType =
          typeof v === "string" && v === `${d.jewellery_type} Change`
            ? "ပြန်လဲ"
            : typeof v === "string" && v === `${d.jewellery_type} Return`
              ? "ပြန်ရောင်း"
              : null;
        const action =
          key === "exchange_action" && (v === "ပြန်လဲ" || v === "ပြန်ရောင်း")
            ? v
            : key === "purchase_type"
              ? actionFromType
              : null;
        if (action) {
          item.exchange_action = action;
          item.purchase_type = `${d.jewellery_type} ${action === "ပြန်လဲ" ? "Change" : "Return"}`;
          const filled = exchangeFromSaleReason(d.jewellery_type, d.sale_reason, action);
          const carried =
            filled?.exchange_action === action
              ? filled.exchange_pct
              : action === "ပြန်လဲ"
                ? num(d.item.sale_change_pct)
                : num(d.item.sale_return_pct);
          // Switching Change / Return refills the matching sale percent.
          // A later manual edit of Return/Change % is kept until the side changes again.
          item.exchange_pct = carried;
        }
      }
      return { ...d, item };
    });
  };
  /** NRC sub-field change — recomposes the stored normalized code (same as Sales Invoice). */
  const patchNrc = (partial: Partial<NrcParts>) => {
    setDirty(true);
    setNrc((prev) => {
      const next = { ...prev, ...partial };
      // changing state clears an incompatible township
      if (partial.state !== undefined && partial.state !== prev.state) {
        const tw = NRC_TOWNSHIPS.find((t) => t.mm === next.township || t.en === next.township);
        const st = NRC_STATES.find((s) => s.mm === next.state || s.en === next.state);
        if (tw && st && tw.state !== st.value) next.township = "";
      }
      setDraft((d) =>
        d ? { ...d, nrc_no: composeNrc(next) ?? partialNrcText(next) } : d,
      );
      return next;
    });
  };
  const patchPayment = (key: string, p: Partial<PaymentDraft>) => {
    setDirty(true);
    setDraft((d) =>
      d
        ? { ...d, payments: d.payments.map((x) => (x.clientKey === key ? { ...x, ...p } : x)) }
        : d,
    );
  };

  const switchMode = (m: FaSrPurchaseMode) => {
    if (!draft || draft.purchase_mode === m) return;
    // Mode tabs are create-only; never wipe an existing saved voucher.
    if (!isNew) return;
    setDirty(true);
    setFerrs({});
    lastLookupRef.current = "";
    setNrc({ state: "", township: "", citizenship: "", digits: "" });
    setNrcMode("registered");
    setDraft(resetModeFields(draft, m));
  };

  const doInvoiceLookup = async (no: string) => {
    const trimmed = no.trim();
    if (!trimmed) {
      lastLookupRef.current = "";
      setDirty(true);
      setDraft((d) => {
        if (!d) return d;
        const fresh = emptyDraft(d.jewellery_type, d.purchase_mode);
        return {
          ...fresh,
          branch_id: d.branch_id,
          voucher_no: d.voucher_no,
          voucher_date: d.voucher_date,
          online_offline: d.online_offline,
          payments: d.payments,
          operation_group: d.operation_group,
          restock_to_inventory: d.restock_to_inventory,
          notes: d.notes,
        };
      });
      syncNrc(null);
      return;
    }
    // Skip only when this invoice is already loaded on the draft (not after a mode reset).
    if (
      lastLookupRef.current === trimmed &&
      draft?.sale_invoice_number === trimmed &&
      draft.sale_invoice_date
    ) {
      return;
    }
    lastLookupRef.current = trimmed;
    const inv = await lookupSaleInvoiceForReturn(trimmed, metal);
    if (!inv) {
      toast.error(`Sale invoice ${trimmed} not found`);
      setDirty(true);
      setDraft((d) =>
        d ? { ...d, sale_invoice_number: trimmed, sale_invoice_date: null } : d,
      );
      return;
    }
    setDirty(true);
    setDraft((d) => {
      if (!d) return d;
      const next = applyInvoiceLookup(d, inv);
      // Staff/preview scope wins over the sale invoice's original branch.
      if (lockedBranchId) next.branch_id = lockedBranchId;
      syncNrc(next.nrc_no);
      return next;
    });
  };

  const requestClose = () => {
    if (dirty && editable) setConfirmDiscard(true);
    else onClose();
  };

  const scrollToFirstError = (errors: Record<string, string>) => {
    const first = Object.keys(errors)[0];
    if (!first) return;
    requestAnimationFrame(() => {
      document.querySelector(`[data-ferr="${first}"]`)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const save = async () => {
    if (!draft || !dv) return;
    const errors = validateDraft(draft, dv, phoneOverride);
    setFerrs(errors);
    if (Object.keys(errors).length) {
      scrollToFirstError(errors);
      toast.error("Please fix the highlighted fields");
      return;
    }
    const input = payloadOf(draft, dv);
    const res = voucherId ? await updateVoucher(voucherId, input) : await createVoucher(input);
    if (res) {
      setDirty(false);
      onSaved();
      onClose();
    }
  };

  /* ---------- per-variant item-section renderers ---------- */

  const item = draft?.item ?? {};
  const iNum = (k: string) => num(item[k]);
  const showInvoiceRef = draft?.purchase_mode !== "Repurchase";
  const pctLabel = draft?.purchase_mode === "Repurchase" ? "Less ( % )" : "Return/Change ( % )";

  const exchangeToggle = (readOnly = false) =>
    readOnly ? (
      <ReadOnly value={(item.exchange_action as string) ?? null} />
    ) : (
      <SegmentedPillToggle
        variant="wide"
        value={(item.exchange_action as string) ?? ""}
        onChange={(v) => patchItem("exchange_action", v || null)}
        options={EXCHANGE_OPTIONS}
        selectFirstWhenEmpty={false}
      />
    );

  const salePercentHint = () => {
    if (metal !== "Diamond" && metal !== "Platinum") return null;
    const change = iNum("sale_change_pct");
    const ret = iNum("sale_return_pct");
    const fromReason = change == null && ret == null ? saleReasonPercents(draft?.sale_reason) : null;
    if (change == null && ret == null && !fromReason) return null;
    const changePct = fromReason ? fromReason.change_pct : change;
    const returnPct = fromReason ? fromReason.return_pct : ret;
    const kindSource = fromReason?.kind ?? item.sale_reason_kind;
    const kind = kindSource === "promotion" ? "Promotion sale" : kindSource === "normal" ? "Normal sale" : null;
    const changeLabel = `Change ${changePct == null ? "—" : `${changePct}%`}`;
    const returnLabel = `Return ${returnPct == null ? "—" : `${returnPct}%`}`;
    const returnFirst =
      returnPct != null && returnPct !== 0 && (changePct == null || changePct === 0);
    return (
      <p className="text-[11px] leading-4 text-muted-foreground">
        {[kind, ...(returnFirst ? [returnLabel, changeLabel] : [changeLabel, returnLabel])]
          .filter(Boolean)
          .join(" · ")}
      </p>
    );
  };

  const exchangeField = (readOnly = false) => (
    <Field label="ပြန်လဲ / ပြန်ရောင်း">
      {exchangeToggle(readOnly)}
      {salePercentHint()}
    </Field>
  );

  /** Left column = sale info, right column = purchase info (Return sheets). */
  const renderReturnPlatinum = () => (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sale Information</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Item Code" required errKey="item_code" error={ferr("item_code")}>
            {editable ? <Input className={cn(inputCls, ferr("item_code") && errCls)} value={(item.item_code as string) ?? ""} onChange={(e) => patchItem("item_code", e.target.value)} /> : <ReadOnly value={item.item_code as string} />}
          </Field>
          <Field label="Item Category">
            {editable ? <Input className={inputCls} value={(item.item_category as string) ?? ""} onChange={(e) => patchItem("item_category", e.target.value)} /> : <ReadOnly value={item.item_category as string} />}
          </Field>
          <Field label="Density">
            {editable ? <Input className={inputCls} value={(item.density as string) ?? ""} onChange={(e) => patchItem("density", e.target.value)} /> : <ReadOnly value={item.density as string} />}
          </Field>
          <Field label="Gram">
            {editable ? <DecimalInput className={inputCls} value={iNum("gram")} onValue={(v) => patchItem("gram", v)} /> : <ReadOnly value={item.gram as number} money />}
          </Field>
          <Field label="1 Gram Price">
            {editable ? <DecimalInput className={inputCls} value={iNum("one_gram_price")} onValue={(v) => patchItem("one_gram_price", v)} /> : <ReadOnly value={item.one_gram_price as number} money />}
          </Field>
          <Field label="Sale Amount">
            {editable ? <DecimalInput className={inputCls} value={iNum("sale_amount") ?? ((iNum("gram") ?? 0) * (iNum("one_gram_price") ?? 0) || null)} onValue={(v) => patchItem("sale_amount", v)} /> : <ReadOnly value={item.sale_amount as number} money />}
          </Field>
          {exchangeField(!editable)}
          <Field label="Purchase Type">
            {editable ? (
              <SearchableSelect
                value={(item.purchase_type as string) ?? ""}
                onChange={(v) => patchItem("purchase_type", v)}
                options={purchaseTypeOptions(metal, draft!.purchase_mode)}
                searchThreshold={6}
              />
            ) : (
              <ReadOnly value={item.purchase_type as string} />
            )}
          </Field>
        </div>
      </div>
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Purchase Information</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Return/Change ( % )">
            {editable ? <DecimalInput className={inputCls} value={iNum("exchange_pct")} onValue={(v) => patchItem("exchange_pct", v)} /> : <ReadOnly value={item.exchange_pct as number} />}
          </Field>
          <Field label="Pay Amount"><ReadOnly value={dv?.pay_amount} money /></Field>
          <Field label="Update Gram">
            {editable ? <DecimalInput className={inputCls} value={iNum("update_gram")} onValue={(v) => patchItem("update_gram", v)} /> : <ReadOnly value={item.update_gram as number} money />}
          </Field>
          <Field label="Update 1 Gram Price">
            {editable ? <DecimalInput className={inputCls} value={iNum("update_gram_price")} onValue={(v) => patchItem("update_gram_price", v)} /> : <ReadOnly value={item.update_gram_price as number} money />}
          </Field>
          <Field label="Update Amount"><ReadOnly value={dv?.update_amount} money /></Field>
          <Field label="Adjustment Amount">
            {editable ? <DecimalInput className={inputCls} value={draft?.adjustment_amount} onValue={(v) => patch({ adjustment_amount: v })} /> : <ReadOnly value={draft?.adjustment_amount} money />}
          </Field>
          <Field label="Net Payment Amount"><ReadOnly value={dv?.net_payment_amount} money /></Field>
          <Field label="Check Amount" errKey="check_amount" error={ferr("check_amount")}>
            <ReadOnly value={dv?.check_amount} money />
          </Field>
        </div>
      </div>
    </div>
  );

  const renderReturnDiamond = () => (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sale Information</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Item Code" required errKey="item_code" error={ferr("item_code")}>
            {editable ? <Input className={cn(inputCls, ferr("item_code") && errCls)} value={(item.item_code as string) ?? ""} onChange={(e) => patchItem("item_code", e.target.value)} /> : <ReadOnly value={item.item_code as string} />}
          </Field>
          <Field label="Item Category">
            {editable ? <Input className={inputCls} value={(item.item_category as string) ?? ""} onChange={(e) => patchItem("item_category", e.target.value)} /> : <ReadOnly value={item.item_category as string} />}
          </Field>
          <Field label="Density">
            {editable ? <Input className={inputCls} value={(item.density as string) ?? ""} onChange={(e) => patchItem("density", e.target.value)} /> : <ReadOnly value={item.density as string} />}
          </Field>
          <Field label="Diamond Qty">
            {editable ? <DecimalInput className={inputCls} value={iNum("diamond_qty")} onValue={(v) => patchItem("diamond_qty", v)} /> : <ReadOnly value={item.diamond_qty as number} />}
          </Field>
          <Field label="Gem Qty">
            {editable ? <DecimalInput className={inputCls} value={iNum("gem_qty")} onValue={(v) => patchItem("gem_qty", v)} /> : <ReadOnly value={item.gem_qty as number} />}
          </Field>
          <Field label="Diamond Carat">
            {editable ? <DecimalInput className={inputCls} value={iNum("diamond_carat")} onValue={(v) => patchItem("diamond_carat", v)} /> : <ReadOnly value={item.diamond_carat as number} />}
          </Field>
          <Field label="Gem Carat">
            {editable ? <DecimalInput className={inputCls} value={iNum("gem_carat")} onValue={(v) => patchItem("gem_carat", v)} /> : <ReadOnly value={item.gem_carat as number} />}
          </Field>
          <Field label="Total Gram">
            {editable ? <DecimalInput className={inputCls} value={iNum("total_gram")} onValue={(v) => patchItem("total_gram", v)} /> : <ReadOnly value={item.total_gram as number} money />}
          </Field>
          <Field label="Sale Amount" className="col-span-2">
            {editable ? <DecimalInput className={inputCls} value={iNum("sale_amount")} onValue={(v) => patchItem("sale_amount", v)} /> : <ReadOnly value={item.sale_amount as number} money />}
          </Field>
        </div>
      </div>
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Purchase Information</p>
        <div className="grid grid-cols-2 gap-3">
          {exchangeField(!editable)}
          <Field label="Return/Change ( % )">
            {editable ? <DecimalInput className={inputCls} value={iNum("exchange_pct")} onValue={(v) => patchItem("exchange_pct", v)} /> : <ReadOnly value={item.exchange_pct as number} />}
          </Field>
          <Field label="Purachse Type">
            {editable ? (
              <SearchableSelect
                value={(item.purchase_type as string) ?? ""}
                onChange={(v) => patchItem("purchase_type", v)}
                options={purchaseTypeOptions(metal, draft!.purchase_mode)}
                searchThreshold={6}
              />
            ) : (
              <ReadOnly value={item.purchase_type as string} />
            )}
          </Field>
          <Field label="Pay Amount"><ReadOnly value={dv?.pay_amount} money /></Field>
          <Field label="Update Dia & Gem Amount">
            {editable ? <DecimalInput className={inputCls} value={iNum("update_dia_gem_amount")} onValue={(v) => patchItem("update_dia_gem_amount", v)} /> : <ReadOnly value={item.update_dia_gem_amount as number} money />}
          </Field>
          <Field label="Update Gold Amount">
            {editable ? <DecimalInput className={inputCls} value={iNum("update_gold_amount")} onValue={(v) => patchItem("update_gold_amount", v)} /> : <ReadOnly value={item.update_gold_amount as number} money />}
          </Field>
          <Field label="Update Pay Amount"><ReadOnly value={dv?.update_pay_amount} money /></Field>
          <Field label="Adjustment Amount">
            {editable ? <DecimalInput className={inputCls} value={draft?.adjustment_amount} onValue={(v) => patch({ adjustment_amount: v })} /> : <ReadOnly value={draft?.adjustment_amount} money />}
          </Field>
          <Field label="Net Payment Amount"><ReadOnly value={dv?.net_payment_amount} money /></Field>
          <Field label="Check Amount" errKey="check_amount" error={ferr("check_amount")}>
            <ReadOnly value={dv?.check_amount} money />
          </Field>
        </div>
      </div>
    </div>
  );

  const renderReturnGold = () => {
    const saleTotalG =
      iNum("sale_item_g") == null && iNum("sale_deduct_g") == null
        ? null
        : (iNum("sale_item_g") ?? 0) + (iNum("sale_deduct_g") ?? 0);
    const purTotalG =
      iNum("pur_item_g") == null && iNum("pur_deduct_g") == null
        ? null
        : (iNum("pur_item_g") ?? 0) + (iNum("pur_deduct_g") ?? 0);
    const saleTotal =
      iNum("sale_total_amount") ??
      (saleTotalG != null && iNum("sale_gold_price") != null
        ? round2((saleTotalG / 16.329) * iNum("sale_gold_price")! + (iNum("sale_let_khar") ?? 0))
        : null);
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Sale Information</p>
          <Field label="Item Code" required errKey="item_code" error={ferr("item_code")}>
            {editable ? <Input className={cn(inputCls, ferr("item_code") && errCls)} value={(item.item_code as string) ?? ""} onChange={(e) => patchItem("item_code", e.target.value)} /> : <ReadOnly value={item.item_code as string} />}
          </Field>
          <div className="overflow-hidden rounded-lg border border-border/60">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 text-xs text-muted-foreground">
                  <th className="px-2 py-1.5 text-left font-medium">အမျိုးအမည်</th>
                  <th className="px-2 py-1.5 text-right font-medium">ကျပ်</th>
                  <th className="px-2 py-1.5 text-right font-medium">ပဲ</th>
                  <th className="px-2 py-1.5 text-right font-medium">ရွေး</th>
                  <th className="px-2 py-1.5 text-right font-medium">ဂရမ်</th>
                </tr>
              </thead>
              <tbody>
                <ManualWeightRow label="အထည်ချိန်" gram={iNum("sale_item_g")} editable={editable} onGram={(v) => patchItem("sale_item_g", v)} gramOf={purchaseGramOf} formatGram={formatPurchaseGram} />
                <ManualWeightRow label="အလျော့တွက်" gram={iNum("sale_deduct_g")} editable={editable} onGram={(v) => patchItem("sale_deduct_g", v)} gramOf={purchaseGramOf} formatGram={formatPurchaseGram} />
                <CalcWeightRow label="စုစုပေါင်းရွှေချိန်" gram={saleTotalG} highlight formatGram={formatPurchaseGram} />
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="လက်ခ+အခြား">
              {editable ? <DecimalInput className={inputCls} value={iNum("sale_let_khar")} onValue={(v) => patchItem("sale_let_khar", v)} /> : <ReadOnly value={item.sale_let_khar as number} money />}
            </Field>
            <Field label="ရွှေဈေး">
              {editable ? <DecimalInput className={inputCls} value={iNum("sale_gold_price")} onValue={(v) => patchItem("sale_gold_price", v)} /> : <ReadOnly value={item.sale_gold_price as number} money />}
            </Field>
            <Field label="စုစုပေါင်း ငွေပမာဏ" className="col-span-2">
              {editable ? <DecimalInput className={inputCls} value={iNum("sale_total_amount") ?? saleTotal} onValue={(v) => patchItem("sale_total_amount", v)} /> : <ReadOnly value={saleTotal} money />}
            </Field>
          </div>
        </div>
        <div className="space-y-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Purchase Information</p>
          <div className="overflow-hidden rounded-lg border border-border/60">
            <table className="w-full text-sm">
              <thead>
                <tr className="bg-muted/40 text-xs text-muted-foreground">
                  <th className="px-2 py-1.5 text-left font-medium">အမျိုးအမည်</th>
                  <th className="px-2 py-1.5 text-right font-medium">ကျပ်</th>
                  <th className="px-2 py-1.5 text-right font-medium">ပဲ</th>
                  <th className="px-2 py-1.5 text-right font-medium">ရွေး</th>
                  <th className="px-2 py-1.5 text-right font-medium">ဂရမ်</th>
                </tr>
              </thead>
              <tbody>
                <ManualWeightRow label="အထည်ချိန်" gram={iNum("pur_item_g")} editable={editable} onGram={(v) => patchItem("pur_item_g", v)} gramOf={purchaseGramOf} formatGram={formatPurchaseGram} />
                <ManualWeightRow label="အလျော့တွက်" gram={iNum("pur_deduct_g")} editable={editable} onGram={(v) => patchItem("pur_deduct_g", v)} gramOf={purchaseGramOf} formatGram={formatPurchaseGram} />
                <CalcWeightRow label="စုစုပေါင်းရွှေချိန်" gram={purTotalG} highlight formatGram={formatPurchaseGram} />
              </tbody>
            </table>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="လက်ခ+အခြား">
              {editable ? <DecimalInput className={inputCls} value={iNum("pur_let_khar")} onValue={(v) => patchItem("pur_let_khar", v)} /> : <ReadOnly value={item.pur_let_khar as number} money />}
            </Field>
            <Field label="ရွှေဈေး">
              {editable ? <DecimalInput className={inputCls} value={iNum("pur_gold_price")} onValue={(v) => patchItem("pur_gold_price", v)} /> : <ReadOnly value={item.pur_gold_price as number} money />}
            </Field>
            <Field label="စုစုပေါင်း ငွေပမာဏ" className="col-span-2"><ReadOnly value={dv?.total_amount} money /></Field>
            <Field label="ပြန်လဲ / ပြန်ရောင်း">{exchangeToggle(!editable)}</Field>
            <Field label="Return/Change ( % )">
              {editable ? <DecimalInput className={inputCls} value={iNum("exchange_pct")} onValue={(v) => patchItem("exchange_pct", v)} /> : <ReadOnly value={item.exchange_pct as number} />}
            </Field>
            <Field label="Purchase Type">
              {editable ? (
                <SearchableSelect
                  value={(item.purchase_type as string) ?? ""}
                  onChange={(v) => patchItem("purchase_type", v)}
                  options={purchaseTypeOptions(metal, draft!.purchase_mode)}
                  searchThreshold={6}
                />
              ) : (
                <ReadOnly value={item.purchase_type as string} />
              )}
            </Field>
            <Field label="Pay Amount"><ReadOnly value={dv?.pay_amount} money /></Field>
            <Field label="Net Payment Amount"><ReadOnly value={dv?.net_payment_amount} money /></Field>
            <Field label="Check Amount" errKey="check_amount" error={ferr("check_amount")}>
              <ReadOnly value={dv?.check_amount} money />
            </Field>
          </div>
        </div>
      </div>
    );
  };

  const renderOldOrRepurchase = () => {
    const isRepurchase = draft?.purchase_mode === "Repurchase";
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="grid grid-cols-2 content-start gap-3">
          <Field label="Item Code" required errKey="item_code" error={ferr("item_code")}>
            {editable ? <Input className={cn(inputCls, ferr("item_code") && errCls)} value={(item.item_code as string) ?? ""} onChange={(e) => patchItem("item_code", e.target.value)} /> : <ReadOnly value={item.item_code as string} />}
          </Field>
          {renderSpecMaster("item_category", "Item Category")}
          {renderSpecMaster("density", "Density")}
          {metal === "Platinum" ? (
            <>
              <Field label="Gram">
                {editable ? <DecimalInput className={inputCls} value={iNum("gram")} onValue={(v) => patchItem("gram", v)} /> : <ReadOnly value={item.gram as number} money />}
              </Field>
              <Field label="1 Gram Price">
                {editable ? <DecimalInput className={inputCls} value={iNum("one_gram_price")} onValue={(v) => patchItem("one_gram_price", v)} /> : <ReadOnly value={item.one_gram_price as number} money />}
              </Field>
              <Field label="Total Amount" className="col-span-2"><ReadOnly value={dv?.total_amount} money /></Field>
            </>
          ) : null}
          {isGoldPurchaseJewellery(metal) ? (
            <>
              <div className="col-span-2 overflow-hidden rounded-lg border border-border/60">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="bg-muted/40 text-xs text-muted-foreground">
                      <th className="px-2 py-1.5 text-left font-medium">အမျိုးအမည်</th>
                      <th className="px-2 py-1.5 text-right font-medium">ကျပ်</th>
                      <th className="px-2 py-1.5 text-right font-medium">ပဲ</th>
                      <th className="px-2 py-1.5 text-right font-medium">ရွေး</th>
                      <th className="px-2 py-1.5 text-right font-medium">ဂရမ်</th>
                    </tr>
                  </thead>
                  <tbody>
                    <ManualWeightRow label="ရွှေအလေးချိန်" gram={iNum("gold_g")} editable={editable} onGram={(v) => patchItem("gold_g", v)} gramOf={purchaseGramOf} formatGram={formatPurchaseGram} />
                    <ManualWeightRow label="အလျော့တွက် အလေးချိန်" gram={iNum("deduct_g")} editable={editable} onGram={(v) => patchItem("deduct_g", v)} gramOf={purchaseGramOf} formatGram={formatPurchaseGram} />
                    <CalcWeightRow
                      label="စုစုပေါင်းအလေးချိန်"
                      gram={iNum("gold_g") == null && iNum("deduct_g") == null ? null : (iNum("gold_g") ?? 0) + (iNum("deduct_g") ?? 0)}
                      highlight
                      formatGram={formatPurchaseGram}
                    />
                  </tbody>
                </table>
              </div>
            </>
          ) : null}
          {metal === "Diamond" ? (
            <>
              <Field label="Diamond & Gem Qty">
                {editable ? <DecimalInput className={inputCls} value={iNum("dia_gem_qty")} onValue={(v) => patchItem("dia_gem_qty", v)} /> : <ReadOnly value={item.dia_gem_qty as number} />}
              </Field>
              <Field label="Gram">
                {editable ? <DecimalInput className={inputCls} value={iNum("gram")} onValue={(v) => patchItem("gram", v)} /> : <ReadOnly value={item.gram as number} money />}
              </Field>
              {!isRepurchase ? (
                <Field label="Sale Amount" className="col-span-2">
                  {editable ? <DecimalInput className={inputCls} value={iNum("sale_amount")} onValue={(v) => patchItem("sale_amount", v)} /> : <ReadOnly value={item.sale_amount as number} money />}
                </Field>
              ) : (
                <>
                  <Field label="Gold Amount">
                    {editable ? <DecimalInput className={inputCls} value={iNum("gold_amount")} onValue={(v) => patchItem("gold_amount", v)} /> : <ReadOnly value={item.gold_amount as number} money />}
                  </Field>
                  <Field label="Diamond/Gem Amount">
                    {editable ? <DecimalInput className={inputCls} value={iNum("dia_gem_amount")} onValue={(v) => patchItem("dia_gem_amount", v)} /> : <ReadOnly value={item.dia_gem_amount as number} money />}
                  </Field>
                </>
              )}
            </>
          ) : null}
        </div>
        <div className="grid grid-cols-2 content-start gap-3">
          <Field label="Purchase Type">
            {editable ? (
              <SearchableSelect
                value={(item.purchase_type as string) ?? ""}
                onChange={(v) => patchItem("purchase_type", v)}
                options={purchaseTypeOptions(metal, draft!.purchase_mode)}
                searchThreshold={6}
              />
            ) : (
              <ReadOnly value={item.purchase_type as string} />
            )}
          </Field>
          {!isRepurchase ? (
            metal === "Diamond" || metal === "Platinum" ? (
              exchangeField(!editable)
            ) : (
              <Field label="ပြန်လဲ / ပြန်ရောင်း">{exchangeToggle(!editable)}</Field>
            )
          ) : null}
          {isGoldPurchaseJewellery(metal) ? (
            <>
              <Field label="16 Gold Price">
                {editable ? <DecimalInput className={inputCls} value={iNum("gold_price_16")} onValue={(v) => patchItem("gold_price_16", v)} /> : <ReadOnly value={item.gold_price_16 as number} money />}
              </Field>
              <Field label="Density Gold Price"><ReadOnly value={dv?.density_gold_price} money /></Field>
            </>
          ) : null}
          <Field label={pctLabel}>
            {editable ? <DecimalInput className={inputCls} value={iNum("exchange_pct")} onValue={(v) => patchItem("exchange_pct", v)} /> : <ReadOnly value={item.exchange_pct as number} />}
          </Field>
          <Field label="Pay Amount"><ReadOnly value={dv?.pay_amount} money /></Field>
          {metal === "Platinum" ? (
            <Field label="Adjustment Amount">
              {editable ? <DecimalInput className={inputCls} value={draft?.adjustment_amount} onValue={(v) => patch({ adjustment_amount: v })} /> : <ReadOnly value={draft?.adjustment_amount} money />}
            </Field>
          ) : (
            <Field label="Adjustment Amount"><ReadOnly value={dv?.adjustment_amount} money /></Field>
          )}
          <Field label="Net Payment Amount">
            {editable && metal !== "Platinum" ? (
              <DecimalInput
                className={inputCls}
                value={draft?.net_payment_amount}
                onValue={(v) => patch({ net_payment_amount: v })}
              />
            ) : (
              <ReadOnly value={dv?.net_payment_amount} money />
            )}
          </Field>
          <Field label="Check Amount" errKey="check_amount" error={ferr("check_amount")}>
            <ReadOnly value={dv?.check_amount} money />
          </Field>
        </div>
      </div>
    );
  };

  /* ---------- item spec masters (Item Category / Density) ---------- */

  const saveInlineMaster = async () => {
    const field = inlineMasterKey;
    if (!field || inlineMasterSaving) return;
    const name = inlineMasterForm.name.trim();
    const prefix = inlineMasterForm.prefix.trim();
    if (!name) {
      toast.error("Enter a name");
      return;
    }
    if (field === "density" && !prefix) {
      toast.error("Enter a prefix");
      return;
    }
    setInlineMasterSaving(true);
    try {
      if (field === "item_category") {
        const created = await createCategory({ name });
        if (!created) return;
        await refetchItemCategories();
        patchItem("item_category", created.name);
      } else {
        const created = await createDensity({ name, prefix });
        if (!created) return;
        await refetchDensities();
        patchItem("density", created.name);
      }
      setInlineMasterKey(null);
      setInlineMasterForm({ name: "", prefix: "" });
    } finally {
      setInlineMasterSaving(false);
    }
  };

  /** Master select + "+" inline-add — same pattern as the inventory spec fields. */
  const renderSpecMaster = (field: SpecMasterField, label: string) => {
    const raw = item[field] == null ? "" : String(item[field]);
    const value = field === "density" ? densitySelectValue(raw, densityRows) : raw;
    const open = inlineMasterKey === field;
    const options =
      field === "item_category"
        ? masterNameOptions(itemCategoryRows, value)
        : densitySelectOptions(densityRows, raw);
    return (
      <Field label={label}>
        {editable ? (
          <>
            <div className="flex items-center gap-1.5">
              <div className="min-w-0 flex-1">
                <SearchableSelect
                  value={value}
                  disabled={inlineMasterSaving}
                  placeholder={`Select ${label.toLowerCase()}…`}
                  options={options}
                  searchThreshold={4}
                  onChange={(v) => patchItem(field, v || null)}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="h-9 w-9 shrink-0"
                disabled={inlineMasterSaving}
                title={`Add new ${label}`}
                onClick={() => {
                  setInlineMasterKey(open ? null : field);
                  setInlineMasterForm({ name: "", prefix: "" });
                }}
              >
                <Plus className="h-3.5 w-3.5" />
              </Button>
            </div>
            {open ? (
              <div className="mt-1.5 space-y-2 rounded-lg border border-border/70 bg-background p-3">
                <div className={cn("grid gap-2", field === "density" ? "sm:grid-cols-2" : "")}>
                  <Input
                    autoFocus
                    value={inlineMasterForm.name}
                    disabled={inlineMasterSaving}
                    placeholder={`Add new ${label.toLowerCase()}…`}
                    onChange={(e) => setInlineMasterForm((f) => ({ ...f, name: e.target.value }))}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        void saveInlineMaster();
                      }
                    }}
                  />
                  {field === "density" ? (
                    <Input
                      value={inlineMasterForm.prefix}
                      disabled={inlineMasterSaving}
                      placeholder="Prefix (e.g. 15)"
                      onChange={(e) => setInlineMasterForm((f) => ({ ...f, prefix: e.target.value }))}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void saveInlineMaster();
                        }
                      }}
                    />
                  ) : null}
                </div>
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={inlineMasterSaving}
                    onClick={() => setInlineMasterKey(null)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={inlineMasterSaving}
                    onClick={() => void saveInlineMaster()}
                  >
                    {inlineMasterSaving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                    Add
                  </Button>
                </div>
              </div>
            ) : null}
          </>
        ) : (
          <ReadOnly
            value={
              field === "density" ? densityDisplayValue(raw, densityRows) : value
            }
          />
        )}
      </Field>
    );
  };

  const renderItemSection = () => {
    if (!draft) return null;
    if (draft.purchase_mode === "Return") {
      if (metal === "Platinum") return renderReturnPlatinum();
      if (metal === "Diamond") return renderReturnDiamond();
      return renderReturnGold();
    }
    return renderOldOrRepurchase();
  };

  /* ---------- weight & valuation block (shared by all 9 sheets) ---------- */

  const renderWeightValuation = () => {
    if (!draft || !dv) return null;
    const wEditable = editable;
    return (
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="overflow-hidden rounded-lg border border-border/60">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/40 text-xs text-muted-foreground">
                <th className="px-2 py-1.5 text-left font-medium">အမျိုးအမည်</th>
                <th className="px-2 py-1.5 text-right font-medium">ကျပ်</th>
                <th className="px-2 py-1.5 text-right font-medium">ပဲ</th>
                <th className="px-2 py-1.5 text-right font-medium">ရွေး</th>
                <th className="px-2 py-1.5 text-right font-medium">ဂရမ်</th>
              </tr>
            </thead>
            <tbody>
              <CalcWeightRow label="စိန်/ကျောတ်+ရွှေအလေးချိန်" gram={dv.w_dia_gold} formatGram={formatPurchaseGram} />
              <ManualWeightRow label="စိန်/ကျောတ် အလေးချိန်" gram={draft.w_dia} editable={wEditable} onGram={(v) => patch({ w_dia: v })} gramOf={purchaseGramOf} formatGram={formatPurchaseGram} />
              <ManualWeightRow label="ရွှေအလေးချိန်" gram={draft.w_gold} editable={wEditable} onGram={(v) => patch({ w_gold: v })} gramOf={purchaseGramOf} formatGram={formatPurchaseGram} />
              <ManualWeightRow label="အလျော့တွက် အလေးချိန်" gram={draft.w_deduct} editable={wEditable} onGram={(v) => patch({ w_deduct: v })} gramOf={purchaseGramOf} formatGram={formatPurchaseGram} />
              <CalcWeightRow label="စုစုပေါင်းအလေးချိန်" gram={dv.w_total} highlight formatGram={formatPurchaseGram} />
              <tr className="border-b border-border/50">
                <td className="px-2 py-1.5 text-sm">အရေအတွက်</td>
                <td className="w-16 px-1 py-1" colSpan={4}>
                  {wEditable ? (
                    <DecimalInput className="h-9 w-24 text-sm text-right tabular-nums" integer value={draft.w_qty} onValue={(v) => patch({ w_qty: v })} />
                  ) : (
                    <span className="text-sm tabular-nums">{draft.w_qty ?? "—"}</span>
                  )}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="overflow-hidden rounded-lg border border-border/60">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-muted/40 text-xs text-muted-foreground">
                <th className="px-2 py-1.5 text-left font-medium">Descriptions</th>
                <th className="px-2 py-1.5 text-right font-medium">Calculation</th>
                <th className="px-2 py-1.5 text-right font-medium">Voucher Amount</th>
                <th className="px-2 py-1.5 text-right font-medium">Different</th>
              </tr>
            </thead>
            <tbody>
              <tr className="border-b border-border/50">
                <td className="px-2 py-1.5 text-sm">ရွှေဈေးနူန်း</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">—</td>
                <td className="w-28 px-1 py-1">
                  {editable ? <DecimalInput className="h-9 text-sm text-right tabular-nums" value={draft.gold_rate} onValue={(v) => patch({ gold_rate: v })} /> : <span className="block px-2 text-right tabular-nums">{fmtMoney(draft.gold_rate)}</span>}
                </td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">—</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-2 py-1.5 text-sm">ရွှေဖိုးကျသင့်ငွေ</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">{dv.gold_due_calc == null ? "—" : fmtMoney(dv.gold_due_calc)}</td>
                <td className="w-28 px-1 py-1">
                  {editable ? <DecimalInput className="h-9 text-sm text-right tabular-nums" value={draft.gold_due_voucher} onValue={(v) => patch({ gold_due_voucher: v })} /> : <span className="block px-2 text-right tabular-nums">{fmtMoney(draft.gold_due_voucher)}</span>}
                </td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">
                  {dv.gold_due_calc == null && draft.gold_due_voucher == null ? "—" : fmtMoney((dv.gold_due_calc ?? 0) - (draft.gold_due_voucher ?? 0))}
                </td>
              </tr>
              {/* စိန်/ကျောတ်တန်ဖိုး — Calculation is user-typed (no auto formula). */}
              <tr className="border-b border-border/50">
                <td className="px-2 py-1.5 text-sm">စိန်/ကျောတ်တန်ဖိုး ကျသင့်ငွေ</td>
                <td className="w-28 px-1 py-1 bg-muted/30">
                  {editable ? <DecimalInput className="h-9 text-sm text-right tabular-nums" value={draft.dia_due_calc} onValue={(v) => patch({ dia_due_calc: v })} /> : <span className="block px-2 text-right tabular-nums">{draft.dia_due_calc == null ? "—" : fmtMoney(draft.dia_due_calc)}</span>}
                </td>
                <td className="w-28 px-1 py-1">
                  {editable ? <DecimalInput className="h-9 text-sm text-right tabular-nums" value={draft.dia_due_voucher} onValue={(v) => patch({ dia_due_voucher: v })} /> : <span className="block px-2 text-right tabular-nums">{fmtMoney(draft.dia_due_voucher)}</span>}
                </td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">
                  {draft.dia_due_calc == null && draft.dia_due_voucher == null ? "—" : fmtMoney((draft.dia_due_calc ?? 0) - (draft.dia_due_voucher ?? 0))}
                </td>
              </tr>
              <tr className="border-b border-border/50 bg-muted/20">
                <td className="px-2 py-1.5 text-sm font-medium">ပစ္စည်းတန်ဖိုးကျသင့်ငွေ</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30 font-medium">{fmtMoney(dv.item_value_calc)}</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums font-medium">{fmtMoney(dv.item_value_voucher)}</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">{fmtMoney((dv.item_value_calc ?? 0) - dv.item_value_voucher)}</td>
              </tr>
              {([
                ["အလျော့တွက်သင့်ငွေ", dv.deduct_due_calc, "deduct_due_voucher", draft.deduct_due_voucher],
                ["လက်ခသင့်ငွေ", dv.let_khar_calc, "let_khar_voucher", draft.let_khar_voucher],
              ] as const).map(([label, calc, key, voucherVal]) => (
                <tr key={key} className="border-b border-border/50">
                  <td className="px-2 py-1.5 text-sm">{label}</td>
                  <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">{calc == null ? "—" : fmtMoney(calc)}</td>
                  <td className="w-28 px-1 py-1">
                    {editable ? <DecimalInput className="h-9 text-sm text-right tabular-nums" value={voucherVal} onValue={(v) => patch({ [key]: v } as Partial<PVDraft>)} /> : <span className="block px-2 text-right tabular-nums">{fmtMoney(voucherVal)}</span>}
                  </td>
                  <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">
                    {fmtMoney((calc ?? 0) - (voucherVal ?? 0))}
                  </td>
                </tr>
              ))}
              <tr className="border-b border-border/50 bg-muted/20">
                <td className="px-2 py-1.5 text-sm font-medium">စုစုပေါင်းကျသင့်ငွေ</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30 font-medium">{fmtMoney(dv.total_due_calc)}</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums font-medium">{fmtMoney(dv.total_due_voucher)}</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">{fmtMoney((dv.total_due_calc ?? 0) - dv.total_due_voucher)}</td>
              </tr>
              <tr className="border-b border-border/50">
                <td className="px-2 py-1.5 text-sm">ခြားနားချက်ငွေပမာဏ</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">—</td>
                <td className="w-28 px-1 py-1">
                  {editable ? <DecimalInput className="h-9 text-sm text-right tabular-nums" value={draft.difference_amount} onValue={(v) => patch({ difference_amount: v })} /> : <span className="block px-2 text-right tabular-nums">{fmtMoney(draft.difference_amount)}</span>}
                </td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">—</td>
              </tr>
              <tr className="bg-muted/20" data-ferr="net_payable_voucher">
                <td className="px-2 py-1.5 text-sm font-semibold">အသားတင်ပေးရသည့်ငွေပမာဏ</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">—</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums font-semibold">{fmtMoney(dv.net_payable)}</td>
                <td className="px-2 py-1.5 text-right text-sm tabular-nums bg-muted/30">—</td>
              </tr>
            </tbody>
          </table>
          {ferr("net_payable_voucher") ? (
            <p className="px-3 py-1.5 text-xs text-rose-500">{ferr("net_payable_voucher")}</p>
          ) : null}
        </div>
      </div>
    );
  };

  /* ---------- payments ---------- */

  const onCoaSelect = (key: string, v: string) => {
    const row = (coaRows ?? []).find((r) => r.account_id === v);
    patchPayment(key, { coa_id: v || null, coa_name: row?.account_name ?? null });
  };
  const onBankSelect = (key: string, v: string) => {
    const row = (bankRows ?? []).find((r) => r.bank_code === v);
    patchPayment(key, {
      bank_code: v || null,
      bank_name: row?.bank_name ?? null,
      holder_name: row?.holder_name ?? null,
      bank_account: row?.account_no ?? null,
    });
  };

  /** Compact card per row (same style as Sales Invoice) — no horizontal scroll. */
  const renderPayments = () => {
    if (!draft || !dv) return null;

    const paymentReference = (p: PaymentDraft) =>
      p.paid_type === "Bank"
        ? [p.bank_name, p.bank_code, p.bank_account].filter(Boolean).join(" · ") || "—"
        : "—";

    if (!editable) {
      return (
        <div className="overflow-hidden rounded-md border border-border/60">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border/60 bg-muted/30 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                <th className="w-8 px-2 py-1.5">#</th>
                <th className="px-2 py-1.5">Account</th>
                <th className="px-2 py-1.5">Paid Type</th>
                <th className="px-2 py-1.5">Bank Details</th>
                <th className="px-2 py-1.5">Book Type</th>
                <th className="px-2 py-1.5 text-right">Receipt</th>
                <th className="px-2 py-1.5 text-right">Payment</th>
                <th className="px-2 py-1.5">Remark</th>
              </tr>
            </thead>
            <tbody>
              {draft.payments.map((p, i) => (
                <tr key={p.clientKey} className="border-b border-border/40 last:border-0">
                  <td className="px-2 py-1.5 text-muted-foreground">{i + 1}</td>
                  <td className="max-w-[11rem] px-2 py-1.5">
                    <TruncatedText>
                      {[p.coa_id, p.coa_name].filter(Boolean).join(" — ") || "—"}
                    </TruncatedText>
                  </td>
                  <td className="px-2 py-1.5">{p.paid_type}</td>
                  <td className="max-w-[11rem] px-2 py-1.5">
                    <TruncatedText>{paymentReference(p)}</TruncatedText>
                  </td>
                  <td className="px-2 py-1.5 text-muted-foreground">
                    {BOOK_TYPE_OPTIONS.find((o) => o.value === p.book_type)?.label ?? p.book_type}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {p.receipt ? fmtMoney(p.receipt) : "—"}
                  </td>
                  <td className="px-2 py-1.5 text-right tabular-nums">
                    {p.payment ? fmtMoney(p.payment) : "—"}
                  </td>
                  <td className="max-w-[10rem] px-2 py-1.5">
                    <TruncatedText>{p.remark ?? "—"}</TruncatedText>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t border-border/60 bg-muted/30 font-medium">
                <td colSpan={5} className="px-2 py-1.5">Grand Total</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{fmtMoney(dv.grand_receipt)}</td>
                <td className="px-2 py-1.5 text-right tabular-nums">{fmtMoney(dv.grand_payment)}</td>
                <td />
              </tr>
              <tr className="bg-muted/30 font-medium" data-ferr="net_paid_amount">
                <td colSpan={5} className="px-2 py-1.5">Net Paid Amount</td>
                <td colSpan={2} className="px-2 py-1.5 text-right tabular-nums">{fmtMoney(dv.net_paid)}</td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      );
    }

    return (
      <div className="space-y-2" data-ferr="payments">
        {draft.payments.map((p) => (
          <div
            key={p.clientKey}
            className="relative rounded-md border border-border/60 bg-card/30 p-2 pr-9"
          >
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-1.5 top-1.5 h-7 w-7 text-muted-foreground hover:text-destructive"
              disabled={draft.payments.length <= 1}
              onClick={() =>
                setDraft((d) =>
                  d ? { ...d, payments: d.payments.filter((x) => x.clientKey !== p.clientKey) } : d,
                )
              }
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
            <div className="grid grid-cols-12 gap-3">
              {/* line 1: Account ID / Account Name / Paid Type */}
              <PayCell
                label="Account ID"
                span="col-span-12 sm:col-span-3"
                errKey={`p.${p.clientKey}.coa_id`}
                error={ferr(`p.${p.clientKey}.coa_id`)}
              >
                <SearchableSelect
                  triggerClassName={ferr(`p.${p.clientKey}.coa_id`) ? "border-rose-500" : undefined}
                  value={p.coa_id ?? ""}
                  onChange={(v) => onCoaSelect(p.clientKey, v)}
                  options={coaOptions}
                  placeholder="—"
                  searchThreshold={4}
                />
              </PayCell>
              <PayCell label="Account Name" span="col-span-12 sm:col-span-5">
                <TruncatedText className="px-1.5 py-1.5 text-sm">{p.coa_name ?? "—"}</TruncatedText>
              </PayCell>
              <PayCell label="Paid Type" span="col-span-12 sm:col-span-4">
                <SegmentedPillToggle
                  variant="wide"
                  value={p.paid_type}
                  onChange={(v) =>
                    patchPayment(p.clientKey, {
                      paid_type: (v as "Cash" | "Bank") || "Cash",
                      ...(v === "Bank"
                        ? {}
                        : { bank_code: null, bank_name: null, holder_name: null, bank_account: null }),
                    })
                  }
                  options={[
                    { value: "Cash", label: "Cash" },
                    { value: "Bank", label: "Bank" },
                  ]}
                />
              </PayCell>
              {/* line 2 (Bank only): bank fields */}
              {p.paid_type === "Bank" ? (
                <>
                  <PayCell
                    label="Bank Code"
                    span="col-span-12 sm:col-span-3"
                    errKey={`p.${p.clientKey}.bank_code`}
                    error={ferr(`p.${p.clientKey}.bank_code`)}
                  >
                    <SearchableSelect
                      triggerClassName={ferr(`p.${p.clientKey}.bank_code`) ? "border-rose-500" : undefined}
                      value={p.bank_code ?? ""}
                      onChange={(v) => onBankSelect(p.clientKey, v)}
                      options={bankOptions}
                      placeholder="—"
                      searchThreshold={4}
                    />
                  </PayCell>
                  <PayCell
                    label="Bank Name"
                    span="col-span-12 sm:col-span-3"
                    errKey={`p.${p.clientKey}.bank_name`}
                    error={ferr(`p.${p.clientKey}.bank_name`)}
                  >
                    <Input
                      className={cn(inputCls, ferr(`p.${p.clientKey}.bank_name`) && errCls)}
                      value={p.bank_name ?? ""}
                      onChange={(e) => patchPayment(p.clientKey, { bank_name: e.target.value || null })}
                    />
                  </PayCell>
                  <PayCell
                    label="Holder Name"
                    span="col-span-12 sm:col-span-3"
                    errKey={`p.${p.clientKey}.holder_name`}
                    error={ferr(`p.${p.clientKey}.holder_name`)}
                  >
                    <Input
                      className={cn(inputCls, ferr(`p.${p.clientKey}.holder_name`) && errCls)}
                      value={p.holder_name ?? ""}
                      onChange={(e) => patchPayment(p.clientKey, { holder_name: e.target.value || null })}
                    />
                  </PayCell>
                  <PayCell
                    label="Bank Account"
                    span="col-span-12 sm:col-span-3"
                    errKey={`p.${p.clientKey}.bank_account`}
                    error={ferr(`p.${p.clientKey}.bank_account`)}
                  >
                    <Input
                      className={cn(inputCls, ferr(`p.${p.clientKey}.bank_account`) && errCls)}
                      value={p.bank_account ?? ""}
                      onChange={(e) => patchPayment(p.clientKey, { bank_account: e.target.value || null })}
                    />
                  </PayCell>
                </>
              ) : null}
              {/* last line: Receipt / Payment / Remark / Book Type */}
              <PayCell
                label="Receipt"
                span="col-span-6 sm:col-span-2"
                errKey={`p.${p.clientKey}.receipt`}
                error={ferr(`p.${p.clientKey}.receipt`)}
              >
                <DecimalInput
                  className={cn(numCls, ferr(`p.${p.clientKey}.receipt`) && errCls)}
                  value={p.receipt}
                  onValue={(v) => patchPayment(p.clientKey, { receipt: v })}
                />
              </PayCell>
              <PayCell
                label="Payment"
                span="col-span-6 sm:col-span-2"
                errKey={`p.${p.clientKey}.payment`}
                error={ferr(`p.${p.clientKey}.payment`)}
              >
                <DecimalInput
                  className={cn(numCls, ferr(`p.${p.clientKey}.payment`) && errCls)}
                  value={p.payment}
                  onValue={(v) => patchPayment(p.clientKey, { payment: v })}
                />
              </PayCell>
              <PayCell label="Remark" span="col-span-8 sm:col-span-4">
                <Input
                  className={inputCls}
                  value={p.remark ?? ""}
                  onChange={(e) => patchPayment(p.clientKey, { remark: e.target.value || null })}
                />
              </PayCell>
              <PayCell label="Book Type" span="col-span-4 sm:col-span-4">
                <SearchableSelect
                  value={p.book_type}
                  onChange={(v) =>
                    patchPayment(p.clientKey, {
                      book_type: (v as PaymentDraft["book_type"]) || "cash_book",
                    })
                  }
                  options={BOOK_TYPE_OPTIONS}
                  searchThreshold={3}
                />
              </PayCell>
            </div>
          </div>
        ))}

        <div className="flex items-center justify-between gap-3 pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              setDraft((d) => (d ? { ...d, payments: [...d.payments, emptyPayment()] } : d))
            }
          >
            <Plus className="mr-1 h-3.5 w-3.5" /> Add payment row
          </Button>
          <p className="text-xs text-muted-foreground" data-ferr="net_paid_amount">
            Grand Total {fmtMoney(dv.grand_receipt)} / {fmtMoney(dv.grand_payment)} — Net Paid{" "}
            <span className={cn("font-medium", ferr("net_paid_amount") && "text-rose-500")}>
              {fmtMoney(dv.net_paid)}
            </span>{" "}
            / Net Payment <span className="font-medium">{fmtMoney(dv.net_payment_amount)}</span>
          </p>
        </div>
        {ferr("payments") ? <p className="text-xs text-rose-500">{ferr("payments")}</p> : null}
        {ferr("net_paid_amount") ? (
          <p className="text-xs text-rose-500">{ferr("net_paid_amount")}</p>
        ) : null}
      </div>
    );
  };

  const loadingRow = !isNew && initialLoading && !row;
  const titleCode = draft?.voucher_no?.trim() || "…";

  return (
    <div className={cn("fixed inset-0 z-[80]", !rendered && "pointer-events-none hidden")}>
      <div
        className={cn(
          "absolute inset-0 bg-black/45 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={requestClose}
      />
      <aside
        className={cn(
          "absolute right-0 top-0 flex h-full w-full max-w-5xl flex-col bg-background shadow-2xl transition-transform duration-200 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {draft ? `${draft.purchase_mode} (${METAL_LABEL[draft.jewellery_type]})` : `${request?.metal ?? ""} Purchase Voucher`}
            </p>
            <h2 className="text-lg font-semibold text-foreground">
              {isNew ? `+ New Purchase Voucher` : `${editable ? "Edit" : "View"} — ${titleCode}`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!editable && row ? (
              <>
                <Button type="button" variant="outline" size="sm" onClick={() => printPurchaseVoucher(row)}>
                  <Printer className="mr-1.5 h-3.5 w-3.5" />
                  Print Voucher
                </Button>
                {staffCanEdit ? (
                  <Button type="button" variant="outline" size="sm" onClick={() => setMode("edit")}>
                    <Pencil className="mr-1.5 h-3.5 w-3.5" />
                    Edit
                  </Button>
                ) : null}
              </>
            ) : null}
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={requestClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loadingRow ? (
            <div className="flex h-40 items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : draft ? (
            <>
              {!isNew ? (
                <StaffEditWindowNotice createdAt={row?.created_at} />
              ) : null}
              {/* Mode switcher */}
              <div className="flex flex-wrap items-center gap-2">
                {MODE_TABS.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    disabled={!editable || !isNew}
                    onClick={() => switchMode(m.key)}
                    className={cn(
                      "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors disabled:cursor-default disabled:opacity-80",
                      draft.purchase_mode === m.key
                        ? "border-primary bg-primary/10 text-primary"
                        : "border-border/70 text-muted-foreground hover:bg-muted/50",
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              {/* ပြေစာ + customer — remount on metal/mode so dropdown state can't go stale */}
              <div
                key={`${metal}-${draft.purchase_mode}`}
                className="grid gap-4 lg:grid-cols-2"
              >
                {groupCard(
                  "ပြေစာ အချက်အလက်များ",
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="ဆိုင်ခွဲအမှတ်" required errKey="branch_id" error={ferr("branch_id")}>
                      {editable && !isBranchLocked ? (
                        <SearchableSelect
                          triggerClassName={ferr("branch_id") ? "border-rose-500" : undefined}
                          value={draft.branch_id ?? ""}
                          onChange={(v) => patch({ branch_id: v || null })}
                          options={branchOptions}
                          placeholder="Select branch"
                          searchThreshold={6}
                        />
                      ) : (
                        <ReadOnly
                          value={
                            (branchOptions.find((b) => b.value === draft.branch_id)?.label as string) ||
                            lockedBranchLabel ||
                            draft.branch_id
                          }
                        />
                      )}
                    </Field>
                    <Field label="ပြေစာအမှတ်" required errKey="voucher_no" error={ferr("voucher_no")}>
                      {editable ? (
                        <Input
                          className={cn(inputCls, ferr("voucher_no") && errCls)}
                          value={draft.voucher_no ?? ""}
                          onChange={(e) =>
                            patch({ voucher_no: e.target.value || null })
                          }
                          placeholder="Enter voucher number"
                        />
                      ) : (
                        <ReadOnly value={draft.voucher_no} />
                      )}
                    </Field>
                    <Field label="ရက်စွဲ" required errKey="voucher_date" error={ferr("voucher_date")}>
                      {editable ? (
                        <Input
                          type="date"
                          className={cn(inputCls, ferr("voucher_date") && errCls)}
                          value={draft.voucher_date ?? ""}
                          onChange={(e) => patch({ voucher_date: e.target.value })}
                        />
                      ) : (
                        <ReadOnly value={draft.voucher_date} />
                      )}
                    </Field>
                    <Field label="Online/Offline">
                      {editable ? (
                        <SegmentedPillToggle
                          variant="wide"
                          value={draft.online_offline}
                          onChange={(v) => patch({ online_offline: (v as "Online" | "Offline") || "Offline" })}
                          options={CHANNEL_OPTIONS}
                        />
                      ) : (
                        <ReadOnly value={draft.online_offline} />
                      )}
                    </Field>
                    {showInvoiceRef ? (
                      <>
                        <Field label="Sale Invoice Number" required errKey="sale_invoice_number" error={ferr("sale_invoice_number")}>
                          {editable ? (
                            draft.purchase_mode === "Return" ? (
                              <SearchableSelect
                                key={`sale-inv-${metal}-${draft.purchase_mode}`}
                                triggerClassName={ferr("sale_invoice_number") ? "border-rose-500" : undefined}
                                value={draft.sale_invoice_number ?? ""}
                                onChange={(v) => void doInvoiceLookup(v)}
                                options={invoiceOptions}
                                placeholder="Select sale invoice"
                                searchThreshold={1}
                              />
                            ) : (
                              <Input
                                className={cn(inputCls, ferr("sale_invoice_number") && errCls)}
                                value={draft.sale_invoice_number ?? ""}
                                onChange={(e) =>
                                  patch({ sale_invoice_number: e.target.value || null })
                                }
                                onBlur={(e) => {
                                  const v = e.target.value.trim();
                                  if (v) void doInvoiceLookup(v);
                                }}
                              />
                            )
                          ) : (
                            <ReadOnly value={draft.sale_invoice_number} />
                          )}
                        </Field>
                        <Field label="Sale Invoice Date">
                          {editable ? (
                            <Input
                              type="date"
                              className={inputCls}
                              value={draft.sale_invoice_date ?? ""}
                              onChange={(e) => patch({ sale_invoice_date: e.target.value })}
                            />
                          ) : (
                            <ReadOnly value={draft.sale_invoice_date} />
                          )}
                        </Field>
                      </>
                    ) : null}
                  </div>,
                )}
                {groupCard(
                  "ဖောက်သည်အချက်အလက်များ",
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="ဝယ်ယူသူအမည်" required errKey="customer_name" error={ferr("customer_name")}>
                      {editable ? <Input className={cn(inputCls, ferr("customer_name") && errCls)} value={draft.customer_name ?? ""} onChange={(e) => patch({ customer_name: e.target.value })} /> : <ReadOnly value={draft.customer_name} />}
                    </Field>
                    <div className="col-span-2 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs text-muted-foreground">နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်</Label>
                        {editable ? (
                          <SegmentedPillToggle
                            value={nrcMode}
                            onChange={(key) => {
                              setNrcMode(key as "registered" | "other");
                              if (key === "other") {
                                patch({
                                  nrc_no: normalizeBurmeseNrc(draft.nrc_no) ?? "",
                                });
                              }
                            }}
                            options={[
                              { value: "registered", label: "မှတ်ပုံတင်ရှိ" },
                              { value: "other", label: "မရှိ / အခြား" },
                            ]}
                          />
                        ) : null}
                      </div>
                      {editable ? (
                        nrcMode === "registered" ? (
                          <div className="grid grid-cols-[5.5rem_6rem_5.5rem_1fr] gap-1.5">
                            <SearchableSelect
                              value={nrc.state}
                              onChange={(v) => patchNrc({ state: v })}
                              options={nrcStateOptions}
                              placeholder="တိုင်း"
                              searchThreshold={3}
                            />
                            <SearchableSelect
                              value={nrc.township}
                              onChange={(v) => patchNrc({ township: v })}
                              options={nrcTownshipOptions}
                              placeholder="မြို့နယ်"
                              searchThreshold={4}
                            />
                            <SearchableSelect
                              value={nrc.citizenship}
                              onChange={(v) => patchNrc({ citizenship: v })}
                              options={nrcCitizenOptions}
                              placeholder="(နိုင်)"
                              searchThreshold={99}
                            />
                            <Input
                              className={cn(inputCls, "tabular-nums")}
                              inputMode="numeric"
                              placeholder="၁၂၃၄၅၆"
                              value={nrc.digits}
                              onChange={(e) =>
                                patchNrc({
                                  digits: toMmDigits(
                                    e.target.value.replace(/[^0-9၀-၉]/g, ""),
                                  ).slice(0, 6),
                                })
                              }
                            />
                          </div>
                        ) : (
                          <div className="space-y-1.5">
                            <Input
                              className={inputCls}
                              value={draft.nrc_no ?? ""}
                              onChange={(e) =>
                                patch({ nrc_no: e.target.value || null })
                              }
                              placeholder="ဥပမာ - မှတ်ပုံတင်မရှိသေးပါ / Passport / မွေးစာရင်းအမှတ်"
                            />
                            <div className="flex flex-wrap gap-1">
                              {["မှတ်ပုံတင်မရှိသေးပါ", "Passport", "မွေးစာရင်း"].map(
                                (label) => (
                                  <button
                                    key={label}
                                    type="button"
                                    onClick={() => patch({ nrc_no: label })}
                                    className="rounded-full border border-border/70 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                                  >
                                    {label}
                                  </button>
                                ),
                              )}
                            </div>
                          </div>
                        )
                      ) : (
                        <ReadOnly
                          value={
                            nrcMode === "registered" &&
                            (nrc.state || nrc.township)
                              ? `${nrc.state}/${nrc.township}(${nrc.citizenship})${nrc.digits}`
                              : draft.nrc_no
                          }
                        />
                      )}
                      {(() => {
                        const preview =
                          nrcMode === "registered"
                            ? nrc.state || nrc.township || nrc.citizenship || nrc.digits
                              ? `${nrc.state}${nrc.township ? `/${nrc.township}` : ""}${nrc.citizenship ? `(${nrc.citizenship})` : ""}${nrc.digits}`
                              : null
                            : normalizeBurmeseNrc(draft.nrc_no);
                        if (!preview) return null;
                        return (
                          <div className="mt-1.5 flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-100/90 px-3 py-1.5 text-xs dark:border-slate-800 dark:bg-slate-900/80">
                            <span className="text-slate-600 dark:text-slate-400">
                              သိမ်းဆည်းမည့်ပုံစံ (Saved NRC):{" "}
                            </span>
                            <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{preview}</span>
                          </div>
                        );
                      })()}
                    </div>
                    <Field label="ဖုန်းနံမှတ်" required errKey="phone_no" error={ferr("phone_no")}>
                      {editable ? (
                        <>
                          <Input
                            className={cn(inputCls, ferr("phone_no") && errCls)}
                            value={draft.phone_no ?? ""}
                            onChange={(e) =>
                              patch({
                                phone_no:
                                  e.target.value.replace(PHONE_CHARS, "") || null,
                              })
                            }
                            onBlur={(e) =>
                              patch({ phone_no: normalizePhone(e.target.value) })
                            }
                          />
                          <PhoneHelper />
                          {assessPhone(draft.phone_no) === "unusual" ? (
                            <PhoneOverrideCheck
                              checked={phoneOverride}
                              onChange={setPhoneOverride}
                            />
                          ) : null}
                        </>
                      ) : (
                        <ReadOnly value={draft.phone_no} />
                      )}
                    </Field>
                    <Field label="တိုင်း/ပြည်နယ်">
                      {editable ? (
                        <SearchableSelect
                          value={draft.state_region ?? ""}
                          onChange={(v) => {
                            const townshipValid =
                              !!draft.township &&
                              getTownshipsForRegion(v).some(
                                (t) => t.value === draft.township,
                              );
                            patch({
                              state_region: v || null,
                              township: townshipValid ? draft.township : null,
                            });
                          }}
                          options={regionOptions}
                          placeholder="တိုင်း/ပြည်နယ် ရွေးပါ"
                          searchPlaceholder="တိုင်း/ပြည်နယ် ရှာပါ (မြန်မာ / English)…"
                          searchThreshold={6}
                        />
                      ) : (
                        <ReadOnly value={draft.state_region} />
                      )}
                    </Field>
                    <Field label="မြို့နယ်">
                      {editable ? (
                        <SearchableSelect
                          value={draft.township ?? ""}
                          onChange={(v) => patch({ township: v || null })}
                          options={townshipOptions}
                          placeholder={
                            draft.state_region
                              ? "မြို့နယ် ရွေးပါ"
                              : "တိုင်း/ပြည်နယ် အရင်ရွေးပါ"
                          }
                          searchPlaceholder="မြို့နယ် ရှာပါ (မြန်မာ / English)…"
                          disabled={!draft.state_region}
                          searchThreshold={6}
                        />
                      ) : (
                        <ReadOnly value={draft.township} />
                      )}
                    </Field>
                    <Field label="လိပ်စာ">
                      {editable ? (
                        <Textarea
                          className={inputCls}
                          rows={2}
                          value={draft.address ?? ""}
                          onChange={(e) => patch({ address: e.target.value || null })}
                          placeholder="ဥပမာ - အမှတ် (၁၂)၊ ဗညားဒလလမ်း၊ ကျောက်မြောင်းရပ်ကွက်"
                        />
                      ) : (
                        <ReadOnly value={draft.address} />
                      )}
                    </Field>
                  </div>,
                )}
              </div>

              {/* ပစ္စည်းအချက်အလက်များ */}
              {groupCard("ပစ္စည်းအချက်အလက်များ", renderItemSection())}

              {/* အလေးချိန်နှင့်ဈေးနှုန်းတွက်ချက်မှု */}
              {groupCard("အလေးချိန်နှင့်ဈေးနှုန်းတွက်ချက်မှု", renderWeightValuation())}

              {/* တာဝန်ခံများ */}
              {groupCard(
                "တာဝန်ခံများ",
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label="Cashier Name">
                      {editable ? (
                        <EmployeeSearchSelect
                          value={draft.cashier_name}
                          onChange={(name) => patch({ cashier_name: name })}
                        />
                      ) : (
                        <ReadOnly value={draft.cashier_name} />
                      )}
                    </Field>
                    <Field label="Branch Manager Name">
                      {editable ? (
                        <EmployeeSearchSelect
                          value={draft.branch_manager_name}
                          onChange={(name) => patch({ branch_manager_name: name })}
                        />
                      ) : (
                        <ReadOnly value={draft.branch_manager_name} />
                      )}
                    </Field>
                    <Field label="Sale Name">
                      {editable ? (
                        <EmployeeSearchSelect
                          value={draft.sale_name}
                          onChange={(name) => patch({ sale_name: name })}
                          allowedPositions={
                            (draft.operation_group ?? "Operation Sale") === "Key Account Sale"
                              ? [BRAND_AMBASSADOR_POSITION]
                              : undefined
                          }
                          excludedPositions={
                            (draft.operation_group ?? "Operation Sale") === "Key Account Sale"
                              ? undefined
                              : [BRAND_AMBASSADOR_POSITION]
                          }
                          onPick={(emp) =>
                            patch({
                              operation_group:
                                emp.position === BRAND_AMBASSADOR_POSITION
                                  ? "Key Account Sale"
                                  : "Operation Sale",
                            })
                          }
                        />
                      ) : (
                        <ReadOnly value={draft.sale_name} />
                      )}
                    </Field>
                    <Field label="Operation Group">
                      {editable ? (
                        <SegmentedPillToggle
                          variant="wide"
                          value={draft.operation_group || "Operation Sale"}
                          onChange={(v) => patch({ operation_group: v })}
                          options={OPERATION_GROUP_OPTIONS}
                        />
                      ) : (
                        <ReadOnly value={draft.operation_group} />
                      )}
                    </Field>
                  </div>
                  <label className="flex w-fit cursor-pointer items-center gap-2 rounded-lg border border-border/60 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-primary"
                      disabled={!editable}
                      checked={draft.restock_to_inventory}
                      onChange={(e) => { setDirty(true); patch({ restock_to_inventory: e.target.checked }); }}
                    />
                    Restock item to Stock Inventory ({metal}) under this branch
                  </label>
                </>,
              )}

              {/* ငွေပေးချေမှု အချက်အလက်များ */}
              {groupCard("ငွေပေးချေမှု အချက်အလက်များ", renderPayments())}

              {editable ? (
                <div className="flex items-center justify-end gap-3 border-t border-border/60 pt-4">
                  <Button type="button" variant="outline" onClick={requestClose}>
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    disabled={saving || !staffCanEdit}
                    onClick={() => void save()}
                  >
                    {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                    {isNew ? "Create Purchase Voucher" : "Save Changes"}
                  </Button>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        description="You have unsaved changes. Close anyway?"
        confirmText="Discard"
        onConfirm={() => {
          setConfirmDiscard(false);
          setDirty(false);
          onClose();
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </div>
  );
}
