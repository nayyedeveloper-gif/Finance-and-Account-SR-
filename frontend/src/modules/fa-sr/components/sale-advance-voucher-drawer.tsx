"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrSaleAdvanceMutations,
  useFaSrSaleAdvanceVoucher,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrJewelleryType,
  FaSrSaleAdvanceInput,
  FaSrSaleAdvanceLine,
} from "@/modules/fa-sr/types";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import {
  SalesInvoiceDrawer,
  type SalesInvoiceDrawerRequest,
} from "@/modules/fa-sr/components/sales-invoice-drawer";
import {
  NRC_CITIZENSHIPS,
  NRC_STATES,
  NRC_TOWNSHIPS,
  type NrcParts,
  composeNrc,
  normalizeBurmeseNrc,
  parseNrc,
  toMmDigits,
} from "@/modules/fa-sr/nrc-data";
import {
  getTownshipsForRegion,
  MYANMAR_REGIONS,
} from "@/modules/fa-sr/myanmar-locations";
import {
  formatMoney,
  normalizePhone,
  parseAmountInput,
  PHONE_CHARS,
} from "@/modules/fa-sr/components/sales-invoice-model";
import { assessPhone } from "@/modules/fa-sr/phone";
import {
  PhoneHelper,
  PhoneOverrideCheck,
} from "@/modules/fa-sr/components/phone-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TruncatedText } from "@/components/ui/truncated-text";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Eye, History, Loader2, Pencil, Plus, Printer, Trash2, X } from "lucide-react";
import { trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { toast } from "sonner";
import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { StaffEditWindowNotice } from "@/modules/fa-sr/components/staff-edit-window-notice";

export type SaleAdvanceDrawerRequest = {
  /** null id = create */
  id: string | null;
  mode: "view" | "edit";
};

interface Props {
  request: SaleAdvanceDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const COA_OPTIONS = [
  { value: "2003", label: "2003 - Cash Book" },
  { value: "2037", label: "2037 - Director Office Book" },
];

const METHOD_OPTIONS = [
  { value: "Cash", label: "Cash" },
  { value: "Bank", label: "Bank" },
];

const CATEGORY_OPTIONS: { value: FaSrJewelleryType; label: string }[] = [
  { value: "diamond", label: "Diamond" },
  { value: "platinum", label: "Platinum" },
  { value: "gold", label: "Gold" },
];

const CATEGORY_BADGE: Record<FaSrJewelleryType, string> = {
  diamond: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  platinum: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  gold: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
};

const categoryLabel = (v: FaSrJewelleryType | null | undefined) =>
  v ? trField(CATEGORY_OPTIONS.find((o) => o.value === v)?.label ?? v) : "—";

const inputCls = "h-9 text-sm";
const numCls = "h-9 text-sm text-right tabular-nums";

interface LineDraft extends FaSrSaleAdvanceLine {
  clientKey: string;
}

interface Draft {
  coa_id: "2003" | "2037";
  jewellery_type: FaSrJewelleryType;
  entry_date: string;
  branch_id: string | null;
  customer_name: string;
  nrc_no: string | null;
  phone: string | null;
  township: string | null;
  region: string | null;
  address: string | null;
  cashier_by: string | null;
  paid_by: string | null;
  check_by: string | null;
  account_by: string | null;
  lines: LineDraft[];
}

const emptyLine = (over: Partial<LineDraft> = {}): LineDraft => ({
  clientKey: `l-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  descriptions: null,
  gold_price: null,
  method: "Cash",
  bank_code: null,
  bank_name: null,
  holder_name: null,
  bank_account: null,
  receipt_amount: 0,
  remark: null,
  ...over,
});

const emptyDraft = (): Draft => ({
  coa_id: "2003",
  jewellery_type: "diamond",
  entry_date: new Date().toISOString().slice(0, 10),
  branch_id: null,
  customer_name: "",
  nrc_no: null,
  phone: null,
  township: null,
  region: null,
  address: null,
  cashier_by: null,
  paid_by: null,
  check_by: null,
  account_by: null,
  lines: [emptyLine()],
});

function Field({
  label,
  children,
  required,
  errKey,
  error,
}: {
  label: string;
  children: React.ReactNode;
  required?: boolean;
  errKey?: string;
  error?: string;
}) {
  return (
    <div className="space-y-1" data-ferr={errKey}>
      <Label className="text-xs text-muted-foreground">
        {label} {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
      {error ? (
        <p className="text-[10px] font-medium text-rose-600 dark:text-rose-400">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function ReadOnly({ value }: { value: string | number | null | undefined }) {
  return (
    <div className="flex h-9 items-center rounded-md border border-border/60 bg-muted/40 px-3 text-sm">
      <TruncatedText>
        {value === null || value === undefined || value === "" ? "—" : value}
      </TruncatedText>
    </div>
  );
}

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

/** Standalone print window — the SALE ADVANCE RECEIPT layout from Sheet 3. */
function printReceipt(opts: {
  voucherNo: string;
  coaId: "2003" | "2037";
  coaLabel: string;
  category: string;
  date: string;
  branch: string;
  customer: string;
  nrc: string;
  phone: string;
  township: string;
  region: string;
  address: string;
  lines: LineDraft[];
  cashier: string;
  paid: string;
  check: string;
  account: string;
}) {
  const total = opts.lines.reduce((s, l) => s + (l.receipt_amount ?? 0), 0);
  const bankLines = opts.lines.filter((l) => l.method === "Bank");
  const isCashBook = opts.coaId === "2003";
  const esc = (s: string | number | null | undefined) =>
    String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

  const rows = opts.lines
    .map(
      (l, i) => `<tr>
        <td>${i + 1}</td><td>${esc(l.descriptions)}</td>
        ${isCashBook ? `<td class="r">${l.gold_price ? formatMoney(l.gold_price) : ""}</td>` : ""}
        <td>${esc(l.method)}</td>
        <td class="r">${formatMoney(l.receipt_amount)}</td>
        <td>${esc(l.remark)}</td></tr>`,
    )
    .join("");

  const bankBlock = bankLines.length
    ? `<table class="bank"><tr><th>Bank Code</th><th>Bank Name</th><th>Holder Name</th><th>Bank Account</th></tr>
       ${bankLines
         .map(
           (l) => `<tr><td>${esc(l.bank_code)}</td><td>${esc(l.bank_name)}</td>
             <td>${esc(l.holder_name)}</td><td>${esc(l.bank_account)}</td></tr>`,
         )
         .join("")}</table>`
    : "";

  const w = window.open("", "_blank", "width=900,height=700");
  if (!w) {
    toast.error(trField("Popup blocked — allow popups to print"));
    return;
  }
  const headRow = (lbl: string, val: string) =>
    `<tr><td class="lbl">${lbl}</td><td class="dash">-</td><td class="val">${val}</td></tr>`;

  w.document.write(`<html><head><title>${esc(opts.voucherNo)}</title><style>
    * { font-family: "Pyidaungsu", "Myanmar Text", sans-serif; font-size: 13px; }
    body { margin: 24px; color: #000; }
    h1 { text-align: center; font-size: 18px; margin: 0 0 2px; }
    .logo { display: block; margin: 0 auto 6px; height: 72px; }
    .rno { text-align: right; margin-bottom: 10px; }
    .head { margin-bottom: 10px; border-collapse: collapse; }
    .head td { padding: 1px 4px 1px 0; vertical-align: top; }
    .head .lbl { width: 15rem; white-space: nowrap; }
    .head .dash { width: 1rem; }
    table.items, table.bank { width: 100%; border-collapse: collapse; margin-top: 8px; }
    .items th, .items td, .bank th, .bank td { border: 1px solid #333; padding: 4px 6px; }
    .items th, .bank th { background: #eee; font-size: 12px; }
    .r { text-align: right; }
    .items .total td { font-weight: 700; }
    .sig { margin-top: 48px; white-space: pre; }
  </style></head><body>
    ${isCashBook ? `<img class="logo" src="/images/29-logo.png" alt="29 ရတနာ" />` : ""}
    <h1>SALE ADVANCE RECEIPT</h1>
    <div class="rno">Advance Receipt No - ${esc(opts.voucherNo)}</div>
    <table class="head">
      ${headRow("အမျိုးအစား", esc(opts.category))}
      ${headRow("ရက်စွဲ", esc(opts.date))}
      ${headRow("ဆိုင်ခွဲအမှတ်", esc(opts.branch))}
      ${headRow("ဝယ်ယူသူအမည်", esc(opts.customer))}
      ${headRow("နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်", esc(opts.nrc))}
      ${headRow("ဖုန်းနံမှတ်", esc(opts.phone))}
      ${headRow("မြို့နယ်", esc(opts.township))}
      ${headRow("တိုင်း/ပြည်နယ်", esc(opts.region))}
      ${headRow("လိပ်စာ", esc(opts.address))}
    </table>
    <table class="items"><tr><th>No</th><th>Descriptions</th>${isCashBook ? "<th>ရွှေဈေး</th>" : ""}<th>Method</th><th>Receipt Amount</th><th>Remark</th></tr>
    ${rows}
    <tr class="total"><td colspan="${isCashBook ? 4 : 3}">Total Receipt Amount</td><td class="r">${formatMoney(total)}</td><td></td></tr></table>
    ${bankBlock}
    <div class="sig">Cashier By <b>${esc(opts.cashier)}</b>${" ".repeat(28)}Paid By <b>${esc(opts.paid)}</b>${" ".repeat(28)}Check By <b>${esc(opts.check)}</b>${" ".repeat(28)}Account By <b>${esc(opts.account)}</b></div>
  </body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
}

export function SaleAdvanceVoucherDrawer({ request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("edit");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [voucherNo, setVoucherNo] = useState<string | null>(null);
  const [nrc, setNrc] = useState<NrcParts>({ state: "", township: "", citizenship: "", digits: "" });
  const [nrcMode, setNrcMode] = useState<"registered" | "other">("registered");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmRemoveRefund, setConfirmRemoveRefund] = useState<string | null>(null);
  const [invoiceReq, setInvoiceReq] = useState<SalesInvoiceDrawerRequest | null>(null);
  const dirtyRef = useRef(false);
  const [ferrs, setFerrs] = useState<Record<string, string>>({});
  const [phoneOverride, setPhoneOverride] = useState(false);
  const ferr = (k: string) => ferrs[k];
  const errCls = "border-rose-500 focus-visible:ring-rose-500/40";
  const scrollToFirstError = (errors: Record<string, string>) => {
    const first = Object.keys(errors)[0];
    if (!first) return;
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-ferr="${first}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const voucherId = request?.id ?? null;
  const { data: voucher, loading: initialLoading, refetch } = useFaSrSaleAdvanceVoucher(
    rendered ? voucherId : null,
  );
  const { createVoucher, updateVoucher, deleteRefundVoucher, loading: saving } =
    useFaSrSaleAdvanceMutations();
  const { data: branches } = useFaSrBranches();
  const { lockedBranchId, lockedBranchLabel, isBranchLocked } =
    useInventoryBranchScope();
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");

  const isNew = voucherId === null;
  const editable = mode === "edit";
  const { canEdit: staffCanEdit } = useStaffEditWindow(
    isNew ? null : voucher?.created_at,
  );

  useEffect(() => {
    if (!request) return;
    setMode(request.mode);
    if (request.id === null) {
      const fresh = emptyDraft();
      if (lockedBranchId) fresh.branch_id = lockedBranchId;
      setDraft(fresh);
    } else {
      setDraft(null);
    }
    setVoucherNo(null);
    setNrc({ state: "", township: "", citizenship: "", digits: "" });
    setNrcMode("registered");
    setPhoneOverride(false);
    dirtyRef.current = false;
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [request, lockedBranchId]);

  useEffect(() => {
    if (!visible) {
      const t = setTimeout(() => {
        if (!visible) onClose();
      }, 200);
      return () => clearTimeout(t);
    }
  }, [visible, onClose]);

  useEffect(() => {
    if (voucher && request?.id) {
      setVoucherNo(voucher.voucher_no);
      setDraft({
        coa_id: voucher.coa_id,
        jewellery_type: voucher.jewellery_type ?? "diamond",
        entry_date: voucher.entry_date,
        branch_id: voucher.branch_id,
        customer_name: voucher.customer_name ?? "",
        nrc_no: voucher.nrc_no,
        phone: voucher.phone,
        township: voucher.township,
        region: voucher.region,
        address: voucher.address,
        cashier_by: voucher.cashier_by,
        paid_by: voucher.paid_by,
        check_by: voucher.check_by,
        account_by: voucher.account_by,
        lines: (voucher.lines ?? []).map((l, i) =>
          emptyLine({ ...l, clientKey: l.id ?? `l-${i}` }),
        ),
      });
      setPhoneOverride(assessPhone(voucher.phone) === "unusual");
      const parsed = parseNrc(voucher.nrc_no);
      setNrc(parsed ?? { state: "", township: "", citizenship: "", digits: "" });
      setNrcMode(parsed || !voucher.nrc_no?.trim() ? "registered" : "other");
      dirtyRef.current = false;
    }
  }, [voucher, request?.id]);

  useEffect(() => {
    if (!isBranchLocked || !lockedBranchId || !draft || !isNew) return;
    if (draft.branch_id === lockedBranchId) return;
    setDraft((d) => (d ? { ...d, branch_id: lockedBranchId } : d));
  }, [isBranchLocked, lockedBranchId, isNew, draft?.branch_id]);

  const patch = (partial: Partial<Draft>) => {
    dirtyRef.current = true;
    setDraft((prev) => (prev ? { ...prev, ...partial } : prev));
  };

  const patchLine = (key: string, partial: Partial<LineDraft>) => {
    dirtyRef.current = true;
    setDraft((prev) =>
      prev
        ? {
            ...prev,
            lines: prev.lines.map((l) => (l.clientKey === key ? { ...l, ...partial } : l)),
          }
        : prev,
    );
  };

  const patchNrc = (partial: Partial<NrcParts>) => {
    dirtyRef.current = true;
    setNrc((prev) => {
      const next = { ...prev, ...partial };
      // changing state clears an incompatible township
      if (partial.state !== undefined && partial.state !== prev.state) {
        const tw = NRC_TOWNSHIPS.find((t) => t.mm === next.township || t.en === next.township);
        const st = NRC_STATES.find((s) => s.mm === next.state || s.en === next.state);
        if (tw && st && tw.state !== st.value) next.township = "";
      }
      const composed = composeNrc(next);
      setDraft((p) => (p ? { ...p, nrc_no: composed } : p));
      return next;
    });
  };

  const branchOptions = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? []).map((b) => ({
          value: b.id,
          label: branchLabel(b),
          searchKeywords: `${b.name} ${b.code ?? ""} ${b.township ?? ""}`,
        })),
      [branches],
    ),
  );

  const bankOptions = useMemo(
    () =>
      (bankRows ?? []).map((r) => ({
        value: r.bank_code!,
        label: `${r.bank_code} — ${r.bank_name ?? ""}`,
        searchKeywords: `${r.bank_code} ${r.bank_name ?? ""} ${r.holder_name ?? ""}`,
      })),
    [bankRows],
  );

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
    const base = MYANMAR_REGIONS.map((r) => ({
      value: r.value,
      label: r.label,
      searchKeywords: `${r.value} ${r.label}`,
    }));
    return draft?.region && !MYANMAR_REGIONS.some((r) => r.value === draft.region)
      ? [...base, { value: draft.region, label: draft.region, searchKeywords: draft.region }]
      : base;
  }, [draft?.region]);

  const townshipOptions = useMemo(() => {
    const townships = getTownshipsForRegion(draft?.region ?? "");
    const opts = townships.map((t) => ({
      value: t.value,
      label: t.label,
      searchKeywords: `${t.value} ${t.label}`,
    }));
    if (draft?.township && !townships.some((t) => t.value === draft.township)) {
      return [...opts, { value: draft.township, label: draft.township, searchKeywords: draft.township }];
    }
    return opts;
  }, [draft?.region, draft?.township]);

  const totalReceipt = useMemo(
    () => (draft?.lines ?? []).reduce((s, l) => s + (l.receipt_amount ?? 0), 0),
    [draft?.lines],
  );

  const loadingRow = !!voucherId && initialLoading && !draft;

  const onBankSelect = (key: string, bankCode: string) => {
    const bank = (bankRows ?? []).find((r) => r.bank_code === bankCode);
    patchLine(key, {
      bank_code: bankCode || null,
      bank_name: bank?.bank_name ?? null,
      holder_name: bank?.holder_name ?? null,
      bank_account: bank?.account_no ?? null,
    });
  };

  const save = async () => {
    if (!draft) return;

    const errors: Record<string, string> = {};
    if (!draft.branch_id) errors.branch = trField("ဆိုင်ခွဲအမှတ် is required.");
    if (!draft.entry_date) errors.date = trField("ရက်စွဲ is required.");
    if (!draft.customer_name.trim())
      errors.customer = trField("ဝယ်ယူသူအမည် is required.");
    const phoneStatus = assessPhone(draft.phone);
    if (phoneStatus === "empty")
      errors.phone = trField("ဖုန်းနံမှတ် is required.");
    else if (phoneStatus === "invalid")
      errors.phone = trField(
        "Invalid phone number (e.g. 09xxxxxxxxx or +959xxxxxxxxx)",
      );
    else if (phoneStatus === "unusual" && !phoneOverride)
      errors.phone = trField("ဖုန်းနံပါတ်ပုံစံ ထူးဆန်းနေပါသည် — အတည်ပြုပါ");
    const lines = draft.lines.filter((l) => (l.receipt_amount ?? 0) > 0);
    if (!lines.length) {
      errors.lines = trField("Add at least one line with a receipt amount");
    }
    const bankErr = trField(
      "Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank",
    );
    draft.lines.forEach((l) => {
      if (l.method === "Bank") {
        if (!l.bank_code?.trim()) errors[`l.${l.clientKey}.bank_code`] = bankErr;
        if (!l.bank_name?.trim()) errors[`l.${l.clientKey}.bank_name`] = bankErr;
        if (!l.holder_name?.trim()) errors[`l.${l.clientKey}.holder_name`] = bankErr;
        if (!l.bank_account?.trim()) errors[`l.${l.clientKey}.bank_account`] = bankErr;
      }
    });
    if (Object.keys(errors).length) {
      setFerrs(errors);
      scrollToFirstError(errors);
      return;
    }
    setFerrs({});

    const payload: FaSrSaleAdvanceInput = {
      coa_id: draft.coa_id,
      jewellery_type: draft.jewellery_type,
      entry_date: draft.entry_date,
      branch_id: draft.branch_id!,
      customer_name: draft.customer_name.trim(),
      nrc_no: nrcMode === "registered" ? composeNrc(nrc) : normalizeBurmeseNrc(draft.nrc_no),
      phone: normalizePhone(draft.phone),
      township: draft.township,
      region: draft.region,
      address: draft.address,
      cashier_by: draft.cashier_by,
      paid_by: draft.paid_by,
      check_by: draft.check_by,
      account_by: draft.account_by,
      lines: lines.map(({ clientKey: _k, id: _id, line_no: _n, ...l }) => l),
    };
    const res = voucherId
      ? await updateVoucher(voucherId, payload)
      : await createVoucher(payload);
    if (res) {
      dirtyRef.current = false;
      onSaved();
      setVisible(false);
    }
  };

  const onRemoveRefund = async () => {
    if (!voucherId || !confirmRemoveRefund) return;
    const res = await deleteRefundVoucher(
      voucherId,
      confirmRemoveRefund === "_" ? null : confirmRemoveRefund,
    );
    if (res !== null) {
      refetch();
      onSaved();
    }
    setConfirmRemoveRefund(null);
  };

  const requestClose = () => {
    if (dirtyRef.current && editable) {
      setConfirmDiscard(true);
      return;
    }
    setVisible(false);
  };

  const doPrint = () => {
    if (!draft) return;
    printReceipt({
      voucherNo: voucherNo ?? "(pending)",
      coaId: draft.coa_id,
      coaLabel: COA_OPTIONS.find((o) => o.value === draft.coa_id)?.label ?? draft.coa_id,
      category: categoryLabel(draft.jewellery_type),
      date: draft.entry_date,
      branch: branches?.find((b) => b.id === draft.branch_id)
        ? branchLabel(branches.find((b) => b.id === draft.branch_id)!)
        : "",
      customer: draft.customer_name,
      nrc: nrcMode === "registered" ? composeNrc(nrc) ?? "" : draft.nrc_no ?? "",
      phone: draft.phone ?? "",
      township: draft.township ?? "",
      region: draft.region ?? "",
      address: draft.address ?? "",
      lines: draft.lines,
      cashier: draft.cashier_by ?? "",
      paid: draft.paid_by ?? "",
      check: draft.check_by ?? "",
      account: draft.account_by ?? "",
    });
  };

  if (!rendered) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div
        className={cn(
          "absolute inset-0 bg-black/40 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={requestClose}
      />
      <aside
        className={cn(
          "absolute inset-y-0 right-0 flex w-full max-w-5xl flex-col border-l border-border bg-background shadow-2xl transition-transform duration-200",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Sale Advance Voucher
            </p>
            <h2 className="text-lg font-semibold text-foreground">
              {isNew
                ? `+ $New Sale Advance`
                : `${editable ? trField("Edit") : trField("View")} — ${voucherNo ?? ""}`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={doPrint}>
              <Printer className="mr-1.5 h-3.5 w-3.5" />
              {trField("Print")}
            </Button>
            {!editable && draft && staffCanEdit ? (
              <Button type="button" variant="outline" size="sm" onClick={() => setMode("edit")}>
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                {trField("Edit")}
              </Button>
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
                <StaffEditWindowNotice createdAt={voucher?.created_at} />
              ) : null}
              {/* Receipt header */}
              <div className="rounded-lg border border-border/70 bg-card/40 p-4">
                <div className="mb-3 flex items-center justify-between">
                  <div className="text-sm font-semibold">{trField("SALE ADVANCE RECEIPT")}</div>
                  <div className="text-xs text-muted-foreground">
                    {trField("Advance Receipt No")} —{" "}
                    <span className="font-mono font-semibold text-foreground">
                      {voucherNo ?? trField("auto-generated on save")}
                    </span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <Field label={trField("Category")} required>
                    {editable ? (
                      <SegmentedPillToggle
                        variant="wide"
                        value={draft.jewellery_type}
                        onChange={(v) => patch({ jewellery_type: v as FaSrJewelleryType })}
                        options={CATEGORY_OPTIONS.map((o) => ({
                          value: o.value,
                          label: trField(o.label),
                        }))}
                      />
                    ) : (
                      <div className="flex h-9 items-center">
                        <span
                          className={cn(
                            "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium",
                            CATEGORY_BADGE[draft.jewellery_type] ?? "bg-muted text-muted-foreground",
                          )}
                        >
                          {categoryLabel(draft.jewellery_type)}
                        </span>
                      </div>
                    )}
                  </Field>
                  <Field label={trField("COA")} required>
                    {editable ? (
                      <SegmentedPillToggle
                        variant="wide"
                        value={draft.coa_id}
                        onChange={(v) => patch({ coa_id: v as "2003" | "2037" })}
                        options={COA_OPTIONS.map((o) => ({ value: o.value, label: trField(o.label) }))}
                      />
                    ) : (
                      <ReadOnly
                        value={COA_OPTIONS.find((o) => o.value === draft.coa_id)?.label}
                      />
                    )}
                  </Field>
                  <Field label={trField("ရက်စွဲ")} required errKey="date" error={ferr("date")}>
                    {editable ? (
                      <Input
                        type="date"
                        className={cn(inputCls, ferr("date") && errCls)}
                        value={draft.entry_date}
                        onChange={(e) => patch({ entry_date: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={draft.entry_date} />
                    )}
                  </Field>
                  <Field label={trField("ဆိုင်ခွဲအမှတ်")} required errKey="branch" error={ferr("branch")}>
                    {editable && !isBranchLocked ? (
                      <SearchableSelect
                        triggerClassName={ferr("branch") ? "border-rose-500" : undefined}
                        value={draft.branch_id ?? ""}
                        onChange={(v) => patch({ branch_id: v || null })}
                        options={branchOptions}
                        placeholder={trField("Select branch")}
                        searchThreshold={6}
                      />
                    ) : (
                      <ReadOnly
                        value={
                          branchOptions.find((b) => b.value === draft.branch_id)?.label ??
                          lockedBranchLabel ??
                          draft.branch_id
                        }
                      />
                    )}
                  </Field>
                </div>
              </div>

              {/* Customer */}
              <div className="rounded-lg border border-border/70 bg-card/40 p-4">
                <div className="grid grid-cols-2 gap-3">
                  <Field label={trField("ဝယ်ယူသူအမည်")} required errKey="customer" error={ferr("customer")}>
                    {editable ? (
                      <Input
                        className={cn(inputCls, ferr("customer") && errCls)}
                        value={draft.customer_name}
                        onChange={(e) => patch({ customer_name: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={draft.customer_name} />
                    )}
                  </Field>
                  <Field label={trField("ဖုန်းနံမှတ်")} required errKey="phone" error={ferr("phone")}>
                    {editable ? (
                      <>
                        <Input
                          className={cn(inputCls, ferr("phone") && errCls)}
                          value={draft.phone ?? ""}
                          onChange={(e) =>
                            patch({ phone: e.target.value.replace(PHONE_CHARS, "") || null })
                          }
                          onBlur={(e) => patch({ phone: normalizePhone(e.target.value) })}
                        />
                        <PhoneHelper />
                        {assessPhone(draft.phone) === "unusual" ? (
                          <PhoneOverrideCheck
                            checked={phoneOverride}
                            onChange={setPhoneOverride}
                          />
                        ) : null}
                      </>
                    ) : (
                      <ReadOnly value={draft.phone} />
                    )}
                  </Field>
                  <div className="col-span-2 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <Label className="text-xs text-muted-foreground">
                        {trField("နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်")}
                      </Label>
                      {editable ? (
                        <SegmentedPillToggle
                          value={nrcMode}
                          onChange={(key) => {
                            setNrcMode(key as "registered" | "other");
                            if (key === "other") {
                              patch({ nrc_no: normalizeBurmeseNrc(draft.nrc_no) ?? "" });
                            }
                          }}
                          options={[
                            { value: "registered", label: trField("မှတ်ပုံတင်ရှိ") },
                            { value: "other", label: trField("မရှိ / အခြား") },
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
                            placeholder={trField("တိုင်း")}
                            searchThreshold={3}
                          />
                          <SearchableSelect
                            value={nrc.township}
                            onChange={(v) => patchNrc({ township: v })}
                            options={nrcTownshipOptions}
                            placeholder={trField("မြို့နယ်")}
                            searchThreshold={4}
                          />
                          <SearchableSelect
                            value={nrc.citizenship}
                            onChange={(v) => patchNrc({ citizenship: v })}
                            options={nrcCitizenOptions}
                            placeholder={trField("(နိုင်)")}
                            searchThreshold={99}
                          />
                          <Input
                            className={cn(inputCls, "tabular-nums")}
                            inputMode="numeric"
                            placeholder={trField("၁၂၃၄၅၆")}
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
                            onChange={(e) => patch({ nrc_no: e.target.value || null })}
                            placeholder={trField("ဥပမာ - မှတ်ပုံတင်မရှိသေးပါ / Passport / မွေးစာရင်းအမှတ်")}
                          />
                          <div className="flex flex-wrap gap-1">
                            {[trField("မှတ်ပုံတင်မရှိသေးပါ"), "Passport", trField("မွေးစာရင်း")].map((label) => (
                              <button
                                key={label}
                                type="button"
                                onClick={() => patch({ nrc_no: label })}
                                className="rounded-full border border-border/70 px-2 py-0.5 text-[11px] text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground"
                              >
                                {label}
                              </button>
                            ))}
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
                            {trField("သိမ်းဆည်းမည့်ပုံစံ (Saved NRC)")}:{" "}
                          </span>
                          <span className="font-mono font-semibold text-slate-900 dark:text-slate-100">{preview}</span>
                        </div>
                      );
                    })()}
                  </div>
                  <Field label={trField("တိုင်း/ပြည်နယ်")}>
                    {editable ? (
                      <SearchableSelect
                        value={draft.region ?? ""}
                        onChange={(v) => {
                          const townshipValid =
                            !!draft.township &&
                            getTownshipsForRegion(v).some((t) => t.value === draft.township);
                          patch({
                            region: v || null,
                            township: townshipValid ? draft.township : null,
                          });
                        }}
                        options={regionOptions}
                        placeholder={trField("တိုင်း/ပြည်နယ် ရွေးပါ")}
                        searchThreshold={6}
                      />
                    ) : (
                      <ReadOnly value={draft.region} />
                    )}
                  </Field>
                  <Field label={trField("မြို့နယ်")}>
                    {editable ? (
                      <SearchableSelect
                        value={draft.township ?? ""}
                        onChange={(v) => patch({ township: v || null })}
                        options={townshipOptions}
                        placeholder={draft.region ? trField("မြို့နယ် ရွေးပါ") : trField("တိုင်း/ပြည်နယ် အရင်ရွေးပါ")}
                        disabled={!draft.region}
                        searchThreshold={6}
                      />
                    ) : (
                      <ReadOnly value={draft.township} />
                    )}
                  </Field>
                  <div className="col-span-2">
                    <Field label={trField("လိပ်စာ")}>
                      {editable ? (
                        <Textarea
                          rows={2}
                          value={draft.address ?? ""}
                          onChange={(e) => patch({ address: e.target.value || null })}
                        />
                      ) : (
                        <ReadOnly value={draft.address} />
                      )}
                    </Field>
                  </div>
                </div>
              </div>

              {/* Line items */}
              <div className="rounded-lg border border-border/70 bg-card/40 p-4">
                <div className="space-y-2">
                  {draft.lines.map((line, i) => (
                    <div
                      key={line.clientKey}
                      className="relative rounded-md border border-border/60 bg-card/30 p-2 pr-9"
                    >
                      {editable ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute right-1.5 top-1.5 h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            setDraft((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    lines: prev.lines.filter((x) => x.clientKey !== line.clientKey),
                                  }
                                : prev,
                            )
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                      <div className="grid grid-cols-12 items-end gap-x-2 gap-y-2">
                        <div className="col-span-1 text-center text-xs text-muted-foreground">
                          <div className="mb-0.5 text-[10px]">{trField("No")}</div>
                          <div className="px-1.5 py-1.5 text-sm">{i + 1}</div>
                        </div>
                        <div className="col-span-3 min-w-0">
                          <div className="mb-0.5 text-[10px] text-muted-foreground">{trField("Descriptions")}</div>
                          {editable ? (
                            <Input
                              className={inputCls}
                              value={line.descriptions ?? ""}
                              onChange={(e) =>
                                patchLine(line.clientKey, { descriptions: e.target.value || null })
                              }
                            />
                          ) : (
                            <TruncatedText className="px-1.5 py-1.5 text-sm">
                              {line.descriptions ?? "—"}
                            </TruncatedText>
                          )}
                        </div>
                        <div className="col-span-2 min-w-0">
                          <div className="mb-0.5 text-[10px] text-muted-foreground">{trField("ရွှေဈေး")}</div>
                          {editable ? (
                            <Input
                              className={numCls}
                              inputMode="decimal"
                              value={line.gold_price ?? ""}
                              onChange={(e) =>
                                patchLine(line.clientKey, {
                                  gold_price: parseAmountInput(e.target.value),
                                })
                              }
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-right text-sm tabular-nums">
                              {line.gold_price ? formatMoney(line.gold_price) : "—"}
                            </div>
                          )}
                        </div>
                        <div className="col-span-2 min-w-0">
                          <div className="mb-0.5 text-[10px] text-muted-foreground">{trField("Method")}</div>
                          {editable ? (
                            <SegmentedPillToggle
                              fill
                              value={line.method}
                              onChange={(v) =>
                                patchLine(line.clientKey, {
                                  method: v as LineDraft["method"],
                                  ...(v === "Bank"
                                    ? {}
                                    : {
                                        bank_code: null,
                                        bank_name: null,
                                        holder_name: null,
                                        bank_account: null,
                                      }),
                                })
                              }
                              options={METHOD_OPTIONS.map((o) => ({ value: o.value, label: trField(o.label) }))}
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-sm">{line.method ?? "—"}</div>
                          )}
                        </div>
                        <div className="col-span-2 min-w-0" data-ferr={`l.${line.clientKey}.amount`}>
                          <div className="mb-0.5 text-[10px] text-muted-foreground">{trField("Receipt Amount")}</div>
                          {editable ? (
                            <Input
                              className={cn(numCls, ferr(`l.${line.clientKey}.amount`) && errCls)}
                              inputMode="decimal"
                              value={line.receipt_amount || ""}
                              onChange={(e) =>
                                patchLine(line.clientKey, {
                                  receipt_amount: parseAmountInput(e.target.value) ?? 0,
                                })
                              }
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-right text-sm tabular-nums">
                              {formatMoney(line.receipt_amount)}
                            </div>
                          )}
                        </div>
                        <div className="col-span-2 min-w-0">
                          <div className="mb-0.5 text-[10px] text-muted-foreground">{trField("Remark")}</div>
                          {editable ? (
                            <Input
                              className={inputCls}
                              value={line.remark ?? ""}
                              onChange={(e) =>
                                patchLine(line.clientKey, { remark: e.target.value || null })
                              }
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-sm">{line.remark ?? "—"}</div>
                          )}
                        </div>
                        {line.method === "Bank" ? (
                          <div className="col-span-12 grid grid-cols-12 gap-x-2 rounded-md border border-dashed border-border/60 bg-muted/20 p-2">
                            <div className="col-span-3 min-w-0" data-ferr={`l.${line.clientKey}.bank_code`}>
                              <div className="mb-0.5 text-[10px] text-muted-foreground">{trField("Bank Code")}</div>
                              {editable ? (
                                <SearchableSelect
                                  triggerClassName={ferr(`l.${line.clientKey}.bank_code`) ? "border-rose-500" : undefined}
                                  value={line.bank_code ?? ""}
                                  onChange={(v) => onBankSelect(line.clientKey, v)}
                                  options={bankOptions}
                                  placeholder="—"
                                  searchThreshold={4}
                                />
                              ) : (
                                <div className="px-1.5 py-1.5 text-sm">{line.bank_code ?? "—"}</div>
                              )}
                            </div>
                            <div className="col-span-3 min-w-0" data-ferr={`l.${line.clientKey}.bank_name`}>
                              <div className="mb-0.5 text-[10px] text-muted-foreground">{trField("Bank Name")}</div>
                              <TruncatedText className="px-1.5 py-1.5 text-sm">
                                {line.bank_name ?? "—"}
                              </TruncatedText>
                              {ferr(`l.${line.clientKey}.bank_name`) ? (
                                <p className="text-[10px] font-medium text-rose-600 dark:text-rose-400">{ferr(`l.${line.clientKey}.bank_name`)}</p>
                              ) : null}
                            </div>
                            <div className="col-span-3 min-w-0" data-ferr={`l.${line.clientKey}.holder_name`}>
                              <div className="mb-0.5 text-[10px] text-muted-foreground">{trField("Holder Name")}</div>
                              {editable ? (
                                <Input
                                  className={cn(inputCls, ferr(`l.${line.clientKey}.holder_name`) && errCls)}
                                  value={line.holder_name ?? ""}
                                  onChange={(e) =>
                                    patchLine(line.clientKey, {
                                      holder_name: e.target.value || null,
                                    })
                                  }
                                />
                              ) : (
                                <div className="px-1.5 py-1.5 text-sm">{line.holder_name ?? "—"}</div>
                              )}
                            </div>
                            <div className="col-span-3 min-w-0" data-ferr={`l.${line.clientKey}.bank_account`}>
                              <div className="mb-0.5 text-[10px] text-muted-foreground">{trField("Bank Account")}</div>
                              {editable ? (
                                <Input
                                  className={cn(inputCls, ferr(`l.${line.clientKey}.bank_account`) && errCls)}
                                  value={line.bank_account ?? ""}
                                  onChange={(e) =>
                                    patchLine(line.clientKey, {
                                      bank_account: e.target.value || null,
                                    })
                                  }
                                />
                              ) : (
                                <div className="px-1.5 py-1.5 text-sm">{line.bank_account ?? "—"}</div>
                              )}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </div>
                  ))}
                  {ferr("lines") ? (
                    <p
                      data-ferr="lines"
                      className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                    >
                      {ferr("lines")}
                    </p>
                  ) : null}
                  {editable ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setDraft((prev) =>
                          prev ? { ...prev, lines: [...prev.lines, emptyLine()] } : prev,
                        )
                      }
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      {trField("Add line")}
                    </Button>
                  ) : null}
                  <div className="flex items-center justify-between rounded-md border-t-2 border-border bg-muted/40 px-3 py-2">
                    <span className="text-sm font-semibold">{trField("Total Receipt Amount")}</span>
                    <span className="text-base font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
                      {formatMoney(totalReceipt)}
                    </span>
                  </div>
                </div>
              </div>

              {/* Signatures */}
              <div className="rounded-lg border border-border/70 bg-card/40 p-4">
                <div className="grid grid-cols-4 gap-3">
                  <Field label={trField("Cashier By")}>
                    {editable ? (
                      <Input
                        className={inputCls}
                        value={draft.cashier_by ?? ""}
                        onChange={(e) => patch({ cashier_by: e.target.value || null })}
                      />
                    ) : (
                      <ReadOnly value={draft.cashier_by} />
                    )}
                  </Field>
                  <Field label={trField("Paid By")}>
                    {editable ? (
                      <Input
                        className={inputCls}
                        value={draft.paid_by ?? ""}
                        onChange={(e) => patch({ paid_by: e.target.value || null })}
                      />
                    ) : (
                      <ReadOnly value={draft.paid_by} />
                    )}
                  </Field>
                  <Field label={trField("Check By")}>
                    {editable ? (
                      <Input
                        className={inputCls}
                        value={draft.check_by ?? ""}
                        onChange={(e) => patch({ check_by: e.target.value || null })}
                      />
                    ) : (
                      <ReadOnly value={draft.check_by} />
                    )}
                  </Field>
                  <Field label={trField("Account By")}>
                    {editable ? (
                      <Input
                        className={inputCls}
                        value={draft.account_by ?? ""}
                        onChange={(e) => patch({ account_by: e.target.value || null })}
                      />
                    ) : (
                      <ReadOnly value={draft.account_by} />
                    )}
                  </Field>
                </div>
              </div>

              {/* Usage history — invoices that consumed this advance */}
              {(voucher?.usages?.length ?? 0) > 0 ? (
                <div className="rounded-lg border border-border/70 bg-card/40 p-4">
                  <p className="mb-3 flex items-center gap-2 text-sm font-medium text-violet-600 dark:text-violet-400">
                    <History className="h-4 w-4" />
                    {trField("အသုံးပြုမှတ်တမ်း")} ({trField("Usage History")})
                  </p>
                  <div className="overflow-x-auto rounded-md border border-border/60">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="border-b border-border/60 bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                          <th className="w-10 px-3 py-2 font-medium">{trField("စဉ်")}</th>
                          <th className="px-3 py-2 font-medium">{trField("VOUCHER")}</th>
                          <th className="px-3 py-2 font-medium">{trField("ကုန်သွည်း")}</th>
                          <th className="px-3 py-2 text-right font-medium">{trField("အသုံးပြုငွေ")}</th>
                          <th className="px-3 py-2 font-medium">{trField("ရက်စွဲ")}</th>
                          <th className="px-3 py-2 text-right font-medium">{trField("ACTIONS")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {voucher!.usages!.map((u, i) => (
                          <tr key={u.id} className="border-b border-border/40 last:border-0">
                            <td className="px-3 py-2 tabular-nums text-muted-foreground">{i + 1}</td>
                            <td className="px-3 py-2 font-medium">{u.invoice_no ?? "—"}</td>
                            <td className="px-3 py-2">{u.customer_name ?? "—"}</td>
                            <td className="px-3 py-2 text-right font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                              {u.amount.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>
                            <td className="px-3 py-2 tabular-nums">{u.invoice_date ?? "—"}</td>
                            <td className="px-3 py-2 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-blue-600 hover:text-blue-700 dark:text-blue-400"
                                title={trField("View")}
                                onClick={() =>
                                  setInvoiceReq({
                                    id: u.invoice_id,
                                    mode: "view",
                                    metal: u.metal ?? undefined,
                                  })
                                }
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                      <tfoot>
                        <tr className="bg-muted/60 text-sm font-semibold">
                          <td className="px-3 py-2.5" colSpan={3}>{trField("စုစုပေါင်း:")}</td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-emerald-600 dark:text-emerald-400">
                            {(voucher!.usages ?? []).reduce((s, u) => s + Number(u.amount ?? 0), 0)
                              .toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </td>
                          <td className="px-3 py-2.5" colSpan={2} />
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>
              ) : null}

              {/* Refund history — one card per Payment Vr */}
              {(voucher?.refund_vouchers?.length ?? 0) > 0 ? (
                <div className="rounded-lg border border-border/70 bg-card/40 p-4">
                  <p className="mb-3 flex items-center gap-2 text-sm font-medium text-rose-600 dark:text-rose-400">
                    <History className="h-4 w-4" />
                    {trField("Refund History")}
                  </p>
                  <div className="space-y-2">
                    {voucher!.refund_vouchers!.map((rv, vi) => (
                      <div
                        key={rv.payment_vr ?? vi}
                        className="overflow-x-auto rounded-md border border-border/60"
                      >
                        <div className="flex items-center justify-between gap-2 border-b border-border/60 bg-muted/40 px-3 py-1.5">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                            <span className="font-semibold text-muted-foreground">#{vi + 1}</span>
                            <span className="rounded bg-slate-500/10 px-1.5 py-px font-mono text-slate-700 dark:text-slate-300">
                              {rv.payment_vr ?? "—"}
                            </span>
                            <span className="text-muted-foreground">{rv.refund_date ?? "—"}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="text-sm font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                              {formatMoney(rv.amount)}
                            </span>
                            <button
                              type="button"
                              className="rounded p-1 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                              title={trField("Remove this refund voucher")}
                              onClick={() => setConfirmRemoveRefund(rv.payment_vr ?? "_")}
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </div>
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-border/60 bg-muted/50 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                              <th className="w-10 px-3 py-2 font-medium">{trField("စဉ်")}</th>
                              <th className="px-3 py-2 font-medium">{trField("Method")}</th>
                              <th className="px-3 py-2 font-medium">{trField("Bank Details")}</th>
                              <th className="px-3 py-2 text-right font-medium">{trField("Refund Amount")}</th>
                              <th className="px-3 py-2 font-medium">{trField("Remark")}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {rv.lines.map((l, li) => (
                              <tr key={l.id} className="border-b border-border/40 last:border-0">
                                <td className="px-3 py-2 tabular-nums text-muted-foreground">{li + 1}</td>
                                <td className="px-3 py-2">{l.method ?? "—"}</td>
                                <td className="max-w-[180px] px-3 py-2">
                                  {l.method === "Bank" ? (
                                    <TruncatedText>
                                      {[l.bank_code, l.bank_name, l.holder_name, l.bank_account]
                                        .filter(Boolean)
                                        .join(" · ") || "—"}
                                    </TruncatedText>
                                  ) : (
                                    "—"
                                  )}
                                </td>
                                <td className="px-3 py-2 text-right font-medium tabular-nums text-rose-600 dark:text-rose-400">
                                  {formatMoney(l.refund_amount)}
                                </td>
                                <td className="max-w-[180px] px-3 py-2 text-muted-foreground">
                                  <TruncatedText>{l.remark || "—"}</TruncatedText>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    ))}
                    <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 rounded-md border border-border/60 bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                      <span>
                        {trField("Total Refund")}:{" "}
                        <span className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                          {formatMoney(voucher?.refund_amount ?? 0)}
                        </span>
                      </span>
                      <span>
                        {trField("Balance")}:{" "}
                        <span className="font-semibold tabular-nums text-foreground">
                          {formatMoney(voucher?.balance_amount ?? 0)}
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              ) : null}
            </>
          ) : null}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-border/80 bg-card/60 px-5 py-3.5">
          <div className="flex items-center justify-between gap-3">
            <div className="text-sm">
              <span className="text-xs text-muted-foreground">{trField("Total Receipt Amount")}</span>
              <div className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatMoney(totalReceipt)}
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={requestClose}>
                {editable ? trField("Cancel") : trField("Close")}
              </Button>
              {editable ? (
                <Button
                  type="button"
                  onClick={save}
                  disabled={saving || loadingRow || !staffCanEdit}
                >
                  {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                  {trField("Save Advance Voucher")}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </aside>
      <ConfirmDialog
        open={confirmDiscard}
        title={trField("Discard unsaved changes?")}
        description={trField("You have unsaved changes. Closing now will discard all entered information.")}
        confirmText={trField("Discard Changes")}
        cancelText={trField("Keep Editing")}
        variant="warning"
        onConfirm={() => {
          setConfirmDiscard(false);
          dirtyRef.current = false;
          setVisible(false);
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
      <ConfirmDialog
        open={confirmRemoveRefund !== null}
        title={trField("Remove this refund voucher?")}
        description={trField("All its refund lines and Cash Book / Director Office Book entries will also be removed.")}
        confirmText={trField("Remove")}
        cancelText={trField("Cancel")}
        variant="destructive"
        onConfirm={onRemoveRefund}
        onCancel={() => setConfirmRemoveRefund(null)}
      />
      <SalesInvoiceDrawer
        request={invoiceReq}
        onClose={() => setInvoiceReq(null)}
        onSaved={() => setInvoiceReq(null)}
      />
    </div>
  );
}
