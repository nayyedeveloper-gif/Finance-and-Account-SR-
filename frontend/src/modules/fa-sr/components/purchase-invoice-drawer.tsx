"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  lookupPurchaseInvoiceItem,
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrDiamondInventories,
  useFaSrPurchaseInvoice,
  useFaSrPurchaseInvoiceBookTypes,
  useFaSrPurchaseInvoiceMutations,
} from "@/modules/fa-sr/hooks";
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
  type DraftRow,
  type PaymentDraft,
  derive,
  gramOf,
  emptyDraft,
  emptyPayment,
  formatAmountInput,
  formatMoney,
  fromApi,
  normalizePhone,
  parseAmountInput,
  round2,
  PHONE_CHARS,
  patchPayment,
  payloadOf,
  
} from "@/modules/fa-sr/components/purchase-invoice-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecimalInput } from "@/modules/fa-sr/components/decimal-input";
import {
  CalcWeightRow,
  ManualWeightRow,
} from "@/modules/fa-sr/components/weight-rows";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TruncatedText } from "@/components/ui/truncated-text";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react";
import { trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { useBranchScope } from "@/lib/access";

export type PurchaseInvoiceDrawerRequest = {
  /** null id = create */
  id: string | null;
  mode: "view" | "edit";
};

interface Props {
  request: PurchaseInvoiceDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const CHANNEL_OPTIONS = [
  { value: "offline", label: "Offline" },
  { value: "online", label: "Online" },
];

const PAID_TYPE_OPTIONS = [
  { value: "Cash", label: "Cash" },
  { value: "Bank", label: "Bank" },
];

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
    <div className="space-y-1" data-vfield={errKey}>
      <Label className="text-xs text-muted-foreground">
        {label} {required ? <span className="text-destructive">*</span> : null}
      </Label>
      {children}
      {error ? (
        <p className="text-[10px] font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : null}
    </div>
  );
}

function ReadOnly({ value }: { value: string | number | null | undefined }) {
  return (
    <div className="flex h-9 items-center rounded-md border border-border/60 bg-muted/40 px-3 text-sm text-foreground">
      <TruncatedText>
        {value === null || value === undefined || value === "" ? "—" : value}
      </TruncatedText>
    </div>
  );
}

function PayCell({
  label,
  span,
  title,
  errKey,
  error,
  children,
}: {
  label: string;
  span: string;
  title?: string | null;
  errKey?: string;
  error?: string;
  children: React.ReactNode;
}) {
  const cell = (
    <div className={cn("min-w-0", span)} data-vfield={errKey}>
      <div className="mb-0.5 text-[10px] text-muted-foreground">{label}</div>
      {children}
      {error ? (
        <p className="mt-0.5 text-[10px] font-medium text-rose-600 dark:text-rose-400">{error}</p>
      ) : null}
    </div>
  );
  if (!title) return cell;
  return (
    <Tooltip>
      <TooltipTrigger render={cell} />
      <TooltipContent className="max-w-xs whitespace-normal">{title}</TooltipContent>
    </Tooltip>
  );
}

const inputCls = "h-9 text-sm";
const numCls = "h-9 text-sm text-right tabular-nums";


export function PurchaseInvoiceDrawer({ request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("edit");
  const [row, setRow] = useState<DraftRow | null>(null);
  const branchScope = useBranchScope();

  useEffect(() => {
    if (branchScope.locked) {
      setRow((p) => (p && !p.branch_id ? { ...p, branch_id: branchScope.branchId } : p));
    }
  }, [branchScope.locked, branchScope.branchId]);
  const [nrc, setNrc] = useState<NrcParts>({ state: "", township: "", citizenship: "", digits: "" });
  const [nrcMode, setNrcMode] = useState<"registered" | "other">("registered");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dirtyRef = useRef(false);
  const [verrs, setVerrs] = useState<Record<string, string>>({});
  const verr = (k: string) => verrs[k];
  const errCls = "border-rose-500 focus-visible:ring-rose-500/40";
  const scrollToFirstError = (errors: Record<string, string>) => {
    const first = Object.keys(errors)[0];
    if (!first) return;
    requestAnimationFrame(() => {
      document
        .querySelector(`[data-vfield="${first}"]`)
        ?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  };

  const invoiceId = request?.id ?? null;
  const { data: invoice, loading: initialLoading } = useFaSrPurchaseInvoice(rendered ? invoiceId : null);
  const { createInvoice, updateInvoice, loading: saving } = useFaSrPurchaseInvoiceMutations();
  const { data: branches } = useFaSrBranches();
  const { data: inventories } = useFaSrDiamondInventories({ stockView: "in_stock" });
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");
  const { data: bookTypes } = useFaSrPurchaseInvoiceBookTypes();

  const isNew = invoiceId === null;
  const editable = mode === "edit";

  useEffect(() => {
    if (!request) return;
    setMode(request.mode);
    setRow(request.id === null ? emptyDraft() : null);
    setNrc({ state: "", township: "", citizenship: "", digits: "" });
    setNrcMode("registered");
    dirtyRef.current = false;
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [request]);

  useEffect(() => {
    if (!visible) {
      const t = setTimeout(() => {
        if (!visible) onClose();
      }, 200);
      return () => clearTimeout(t);
    }
  }, [visible, onClose]);

  useEffect(() => {
    if (invoice && request?.id) {
      const draft = fromApi(invoice);
      setRow(draft);
      const parsed = parseNrc(draft.nrc_no);
      setNrc(
        parsed ?? {
          state: "",
          township: "",
          citizenship: "",
          digits: "",
        },
      );
      setNrcMode(parsed || !draft.nrc_no?.trim() ? "registered" : "other");
      dirtyRef.current = false;
    }
  }, [invoice, request?.id]);

  const patch = (partial: Partial<DraftRow>) => {
    if (!editable) return;
    dirtyRef.current = true;
    setRow((prev) => (prev ? { ...prev, ...partial } : prev));
  };

  /** NRC sub-field change — recomposes the stored normalized code. */
  const patchNrc = (partial: Partial<NrcParts>) => {
    if (!editable) return;
    dirtyRef.current = true;
    setNrc((prev) => {
      const next = { ...prev, ...partial };
      // changing state clears an incompatible township
      if (partial.state !== undefined && partial.state !== prev.state) {
        const tw = NRC_TOWNSHIPS.find((t) => t.mm === next.township || t.en === next.township);
        const st = NRC_STATES.find((s) => s.mm === next.state || s.en === next.state);
        if (tw && st && tw.state !== st.value) next.township = "";
      }
      setRow((r) => (r ? { ...r, nrc_no: composeNrc(next) } : r));
      return next;
    });
  };

  const requestClose = () => {
    if (editable && dirtyRef.current) {
      setConfirmDiscard(true);
      return;
    }
    setVisible(false);
  };

  const d = useMemo(() => (row ? derive(row) : null), [row]);

  const branchOptions = useMemo(
    () =>
      (branches ?? []).map((b) => ({
        value: b.id,
        label: b.mtl_shop_no?.trim() || b.name,
      })),
    [branches],
  );

  const itemCodeOptions = useMemo(() => {
    const seen = new Set<string>();
    const opts: { value: string; label: string }[] = [];
    for (const inv of inventories ?? []) {
      const code = inv.item_code?.trim();
      if (code && !seen.has(code)) {
        seen.add(code);
        opts.push({ value: code, label: code });
      }
    }
    return opts;
  }, [inventories]);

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

  const coaOptions = useMemo(
    () =>
      (coaRows ?? [])
        .filter((r) => r.account_id)
        .map((r) => ({
          value: r.account_id!,
          label: `${r.account_id} — ${r.account_name ?? ""}`,
        })),
    [coaRows],
  );

  const bankOptions = useMemo(
    () =>
      (bankRows ?? [])
        .filter((r) => r.bank_code)
        .map((r) => ({
          value: r.bank_code!,
          label: `${r.bank_code} — ${r.bank_name ?? ""}`,
        })),
    [bankRows],
  );

  const regionOptions = useMemo(() => {
    const opts = MYANMAR_REGIONS.map((r) => ({
      value: r.value,
      label: r.label,
      searchKeywords: r.label,
    }));
    if (
      row?.state_region &&
      !MYANMAR_REGIONS.some((r) => r.value === row.state_region)
    ) {
      opts.unshift({
        value: row.state_region,
        label: row.state_region,
        searchKeywords: row.state_region,
      });
    }
    return opts;
  }, [row?.state_region]);

  const townshipOptions = useMemo(() => {
    const townships = getTownshipsForRegion(row?.state_region ?? "");
    const opts = townships.map((t) => ({
      value: t.value,
      label: t.label,
      searchKeywords: t.label,
    }));
    if (row?.township && !townships.some((t) => t.value === row.township)) {
      opts.unshift({
        value: row.township,
        label: row.township,
        searchKeywords: row.township,
      });
    }
    return opts;
  }, [row?.state_region, row?.township]);

  const onItemCode = async (code: string) => {
    patch({ item_code: code || null });
    if (!code) return;
    const info = await lookupPurchaseInvoiceItem(code);
    if (!info) return;
    setRow((prev) =>
      prev
        ? {
            ...prev,
            item_code: code,
            inventory_id: info.inventory_id,
            item_category: info.item_category ?? null,
            item_name: info.item_name ?? null,
            density: info.density ?? null,
            production_type: info.production_type ?? null,
            goldsmith_date: info.goldsmith_date ?? null,
            one_gram_price: info.one_gram_price ?? null,
            ready_to_sale_gram: info.ready_to_sale_gram ?? null,
            ready_to_sale_amount: info.ready_to_sale_amount ?? null,
            branch_id: prev.branch_id ?? info.branch_id ?? null,
          }
        : prev,
    );
    dirtyRef.current = true;
  };

  const patchPay = (key: string, partial: Partial<PaymentDraft>) => {
    if (!editable) return;
    dirtyRef.current = true;
    setRow((prev) => (prev ? patchPayment(prev, key, partial) : prev));
  };

  // Raw text while a money input is focused; comma format + round(2dp) on blur.
  const [amountEdit, setAmountEdit] = useState<{
    key: string;
    field: "receipt" | "payment";
    text: string;
  } | null>(null);

  const amountInputProps = (
    key: string,
    field: "receipt" | "payment",
    value: number | null,
  ) => ({
    value:
      amountEdit?.key === key && amountEdit.field === field
        ? amountEdit.text
        : formatAmountInput(value),
    onFocus: () =>
      setAmountEdit({ key, field, text: value == null ? "" : String(value) }),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      const text = e.target.value.replace(/[^\d.-]/g, "");
      setAmountEdit({ key, field, text });
      patchPay(key, { [field]: parseAmountInput(text) } as Partial<PaymentDraft>);
    },
    onBlur: () => {
      patchPay(key, { [field]: round2(value) } as Partial<PaymentDraft>);
      setAmountEdit(null);
    },
  });

  const onCoaSelect = (key: string, accountId: string) => {
    const coa = (coaRows ?? []).find((r) => r.account_id === accountId);
    patchPay(key, { account_id: accountId || null, account_name: coa?.account_name ?? null });
  };

  const onBankSelect = (key: string, bankCode: string) => {
    const bank = (bankRows ?? []).find((r) => r.bank_code === bankCode);
    patchPay(key, {
      bank_code: bankCode || null,
      bank_name: bank?.bank_name ?? null,
      holder_name: bank?.holder_name ?? null,
      bank_account: bank?.account_no ?? null,
    });
  };

  const save = async () => {
    if (!row) return;

    const errors: Record<string, string> = {};
    if (!row.branch_id) errors.branch_id = trField("Select the branch (ဆိုင်ခွဲအမှတ်)");
    if (!row.invoice_no?.trim()) errors.invoice_no = trField("Enter the voucher number");
    if (!row.invoice_date) errors.invoice_date = trField("Pick the date");
    if (!row.book_type?.trim()) errors.book_type = trField("Enter the book type");
    if (!row.customer_name?.trim())
      errors.customer_name = trField("Enter the customer name (ဝယ်ယူသူအမည်)");
    if (!row.item_code?.trim()) errors.item_code = trField("Select the item code");
    if (d == null || d.totalDueVoucher == null || d.totalDueVoucher <= 0)
      errors.total_due = trField("စုစုပေါင်းကျသင့်ငွေ must be greater than zero");

    const hasPayment = row.payments.some(
      (p) =>
        (p.account_id ?? "").trim() !== "" ||
        Number(p.receipt ?? 0) > 0 ||
        Number(p.payment ?? 0) > 0,
    );
    if (!hasPayment) errors.payments = trField("Fill at least one payment row");

    const bankErr = trField(
      "Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank",
    );
    for (const p of row.payments) {
      const k = p.clientKey;
      const receipt = Number(p.receipt ?? 0);
      const payment = Number(p.payment ?? 0);
      if (p.paid_type === "Bank") {
        if (!p.bank_code?.trim()) errors[`p.${k}.bank_code`] = bankErr;
        if (!p.bank_name?.trim()) errors[`p.${k}.bank_name`] = bankErr;
        if (!p.holder_name?.trim()) errors[`p.${k}.holder_name`] = bankErr;
        if (!p.bank_account?.trim()) errors[`p.${k}.bank_account`] = bankErr;
      }
      if (!p.account_id?.trim()) errors[`p.${k}.account_id`] = trField("Account ID is required.");
      if (receipt <= 0 && payment <= 0)
        errors[`p.${k}.receipt`] = trField("Receipt or Payment must be greater than zero.");
    }
    const grandTotalReceipt = d?.grandReceipt ?? 0;
    if (
      d != null &&
      d.totalDueVoucher != null &&
      Math.round(grandTotalReceipt) !== Math.round(d.totalDueVoucher)
    ) {
      errors.settlement = `${trField("Settlement mismatch: Grand Total Receipt")} (${formatMoney(grandTotalReceipt)}) ${trField("must equal စုစုပေါင်းကျသင့်ငွေ Voucher Amount")} (${formatMoney(d.totalDueVoucher)}).`;
    }

    if (Object.keys(errors).length) {
      setVerrs(errors);
      scrollToFirstError(errors);
      return;
    }
    setVerrs({});

    const payload = {
      ...payloadOf(row),
      w_diamond_gold_gram: d?.wDiamondGold ?? null,
      w_total_gram: d?.wTotal ?? null,
      item_value_voucher: d?.itemValueVoucher ?? null,
      tax_voucher: d?.taxVoucher ?? null,
      total_due_voucher: d?.totalDueVoucher ?? null,
      sale_amount: d?.saleAmount ?? null,
      discount_amount: d?.discountAmount ?? null,
      grand_receipt: d?.grandReceipt ?? 0,
      grand_payment: d?.grandPayment ?? 0,
      net_receipt_amount: d?.netReceipt ?? 0,
      total_amount: d?.netReceipt ?? d?.saleAmount ?? 0,
    };
    const res = isNew ? await createInvoice(payload) : await updateInvoice(invoiceId!, payload);
    if (res) {
      dirtyRef.current = false;
      onSaved();
      requestClose();
    }
  };

  const wManualRow = (
    label: string,
    gram: number | null | undefined,
    setGram: (v: number | null) => void,
  ) => (
    <ManualWeightRow label={label} gram={gram} editable={editable} onGram={setGram} gramOf={gramOf} />
  );

  const wCalcRow = (label: string, gram: number | null | undefined, highlight = false) => (
    <CalcWeightRow label={label} gram={gram} highlight={highlight} />
  );

  const priceRow = (
    label: React.ReactNode,
    calc: number | null | undefined,
    voucher: number | null | undefined,
    onVoucher?: ((v: number | null) => void) | "auto",
    highlight = false,
  ) => {
    const diff = voucher != null && calc != null ? calc - voucher : null;
    return (
      <tr className={cn("border-b border-border/50", highlight && "bg-muted/30 font-medium")}>
        <td className="px-2 py-1.5 text-sm">{label}</td>
        <td className="px-2 py-1.5 text-right text-sm tabular-nums">
          {calc == null ? "—" : calc.toLocaleString("en-US", { maximumFractionDigits: 0 })}
        </td>
        <td className="px-2 py-1">
          {editable && onVoucher && onVoucher !== "auto" ? (
            <DecimalInput
              className={numCls}
              value={voucher ?? null}
              onValue={(v) => onVoucher(v)}
            />
          ) : (
            <div className={cn("px-1 py-1.5 text-right text-sm tabular-nums", onVoucher === "auto" && "bg-muted/30 rounded")}>
              {voucher == null ? "—" : voucher.toLocaleString("en-US", { maximumFractionDigits: 0 })}
            </div>
          )}
        </td>
        <td
          className={cn(
            "px-2 py-1.5 text-right text-sm tabular-nums",
            diff != null && Math.abs(diff) > 0.5 && "text-amber-600 dark:text-amber-400",
          )}
        >
          {diff == null ? "—" : diff.toLocaleString("en-US", { maximumFractionDigits: 0 })}
        </td>
      </tr>
    );
  };

  const groupCard = (title: string, children: React.ReactNode, cls?: string) => (
    <section className={cn("rounded-xl border border-border/80 bg-card", cls)}>
      <div className="border-b border-border/60 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      </div>
      <div className="p-4">{children}</div>
    </section>
  );

  const loadingRow = !isNew && initialLoading && !row;
  const titleCode = row?.invoice_no?.trim() || "…";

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
              Diamond Purchase Invoice
            </p>
            <h2 className="text-lg font-semibold text-foreground">
              {isNew
                ? `+ ${trField("New Purchase Invoice")}`
                : `${editable ? trField("Edit") : trField("View")} — ${titleCode}`}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {!editable && row ? (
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
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {loadingRow ? (
            <div className="flex h-40 items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : row ? (
            <>
              {/* Group 1 + 2 */}
              <div className="grid gap-4 lg:grid-cols-2">
                {groupCard(
                  trField("ပြေစာ အချက်အလက်များ"),
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={trField("ဆိုင်ခွဲအမှတ်")} required errKey="branch_id" error={verr("branch_id")}>
                      {editable ? (
                        <SearchableSelect
                          triggerClassName={verr("branch_id") ? "border-rose-500" : undefined}
                          disabled={branchScope.locked}
                          value={row.branch_id ?? ""}
                          onChange={(v) => patch({ branch_id: v || null })}
                          options={branchOptions}
                          placeholder={trField("Select branch")}
                          searchThreshold={6}
                        />
                      ) : (
                        <ReadOnly
                          value={branchOptions.find((b) => b.value === row.branch_id)?.label as string}
                        />
                      )}
                    </Field>
                    <Field label={trField("ပြေစာအမှတ်")} required errKey="invoice_no" error={verr("invoice_no")}>
                      {editable ? (
                        <Input
                          className={cn(inputCls, verr("invoice_no") && errCls)}
                          value={row.invoice_no ?? ""}
                          onChange={(e) => patch({ invoice_no: e.target.value })}
                        />
                      ) : (
                        <ReadOnly value={row.invoice_no} />
                      )}
                    </Field>
                    <Field label={trField("ရက်စွဲ")} required errKey="invoice_date" error={verr("invoice_date")}>
                      {editable ? (
                        <Input
                          type="date"
                          className={cn(inputCls, verr("invoice_date") && errCls)}
                          value={row.invoice_date ?? ""}
                          onChange={(e) => patch({ invoice_date: e.target.value })}
                        />
                      ) : (
                        <ReadOnly value={row.invoice_date} />
                      )}
                    </Field>
                    <Field label={trField("Online/Offline")}>
                      {editable ? (
                        <SearchableSelect
                          value={row.channel ?? "offline"}
                          onChange={(v) => patch({ channel: v as "online" | "offline" })}
                          options={CHANNEL_OPTIONS.map((o) => ({ value: o.value, label: trField(o.label) }))}
                          searchThreshold={99}
                        />
                      ) : (
                        <ReadOnly value={row.channel} />
                      )}
                    </Field>
                    <Field label={trField("Book Type")} required errKey="book_type" error={verr("book_type")}>
                      {editable ? (
                        <>
                          <Input
                            className={cn(inputCls, verr("book_type") && errCls)}
                            list="si-book-types"
                            value={row.book_type ?? ""}
                            onChange={(e) => patch({ book_type: e.target.value || null })}
                          />
                          <datalist id="si-book-types">
                            {(bookTypes ?? []).map((bt) => (
                              <option key={bt} value={bt} />
                            ))}
                          </datalist>
                        </>
                      ) : (
                        <ReadOnly value={row.book_type} />
                      )}
                    </Field>
                  </div>,
                )}
                {groupCard(
                  trField("ဖောက်သည်အချက်အလက်များ"),
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={trField("ဝယ်ယူသူအမည်")} required errKey="customer_name" error={verr("customer_name")}>
                      {editable ? (
                        <Input
                          className={cn(inputCls, verr("customer_name") && errCls)}
                          value={row.customer_name ?? ""}
                          onChange={(e) => patch({ customer_name: e.target.value || null })}
                        />
                      ) : (
                        <ReadOnly value={row.customer_name} />
                      )}
                    </Field>
                    <div className="col-span-2 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <Label className="text-xs text-muted-foreground">{trField("နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်")}</Label>
                        {editable ? (
                          <SegmentedPillToggle
                            value={nrcMode}
                            onChange={(key) => {
                              setNrcMode(key as "registered" | "other");
                              if (key === "other") {
                                patch({
                                  nrc_no: normalizeBurmeseNrc(row.nrc_no) ?? "",
                                });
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
                              value={row.nrc_no ?? ""}
                              onChange={(e) =>
                                patch({ nrc_no: e.target.value || null })
                              }
                              placeholder={trField("ဥပမာ - မှတ်ပုံတင်မရှိသေးပါ / Passport / မွေးစာရင်းအမှတ်")}
                            />
                            <div className="flex flex-wrap gap-1">
                              {[trField("မှတ်ပုံတင်မရှိသေးပါ"), "Passport", trField("မွေးစာရင်း")].map(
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
                              : row.nrc_no
                          }
                        />
                      )}
                      {(() => {
                        const preview =
                          nrcMode === "registered"
                            ? nrc.state || nrc.township || nrc.citizenship || nrc.digits
                              ? `${nrc.state}${nrc.township ? `/${nrc.township}` : ""}${nrc.citizenship ? `(${nrc.citizenship})` : ""}${nrc.digits}`
                              : null
                            : normalizeBurmeseNrc(row.nrc_no);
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
                    <Field label={trField("ဖုန်းနံမှတ်")}>
                      {editable ? (
                        <Input
                          className={inputCls}
                          value={row.customer_phone ?? ""}
                          onChange={(e) =>
                            patch({
                              customer_phone:
                                e.target.value.replace(PHONE_CHARS, "") || null,
                            })
                          }
                          onBlur={(e) =>
                            patch({ customer_phone: normalizePhone(e.target.value) })
                          }
                        />
                      ) : (
                        <ReadOnly value={row.customer_phone} />
                      )}
                    </Field>
                    <Field label={trField("တိုင်း/ပြည်နယ်")}>
                      {editable ? (
                        <SearchableSelect
                          value={row.state_region ?? ""}
                          onChange={(v) => {
                            const townshipValid =
                              !!row.township &&
                              getTownshipsForRegion(v).some(
                                (t) => t.value === row.township,
                              );
                            patch({
                              state_region: v || null,
                              township: townshipValid ? row.township : null,
                            });
                          }}
                          options={regionOptions}
                          placeholder={trField("တိုင်း/ပြည်နယ် ရွေးပါ")}
                          searchPlaceholder={trField("တိုင်း/ပြည်နယ် ရှာပါ (မြန်မာ / English)…")}
                          searchThreshold={6}
                        />
                      ) : (
                        <ReadOnly value={row.state_region} />
                      )}
                    </Field>
                    <Field label={trField("မြို့နယ်")}>
                      {editable ? (
                        <SearchableSelect
                          value={row.township ?? ""}
                          onChange={(v) => patch({ township: v || null })}
                          options={townshipOptions}
                          placeholder={
                            row.state_region
                              ? trField("မြို့နယ် ရွေးပါ")
                              : trField("တိုင်း/ပြည်နယ် အရင်ရွေးပါ")
                          }
                          searchPlaceholder={trField("မြို့နယ် ရှာပါ (မြန်မာ / English)…")}
                          disabled={!row.state_region}
                          searchThreshold={6}
                        />
                      ) : (
                        <ReadOnly value={row.township} />
                      )}
                    </Field>
                    <Field label={trField("လိပ်စာ")}>
                      {editable ? (
                        <Textarea
                          className={inputCls}
                          rows={2}
                          value={row.address ?? ""}
                          onChange={(e) => patch({ address: e.target.value || null })}
                          placeholder={trField("ဥပမာ - အမှတ် (၁၂)၊ ဗညားဒလလမ်း၊ ကျောက်မြောင်းရပ်ကွက်")}
                        />
                      ) : (
                        <ReadOnly value={row.address} />
                      )}
                    </Field>
                  </div>,
                )}
              </div>

              {/* Group 3 — item */}
              {groupCard(
                trField("ပစ္စည်းအချက်အလက်များ"),
                <div className="space-y-3">
                  <div className="max-w-sm">
                    <Field label={trField("Item Code")} required errKey="item_code" error={verr("item_code")}>
                      {editable ? (
                        <SearchableSelect
                          triggerClassName={verr("item_code") ? "border-rose-500" : undefined}
                          value={row.item_code ?? ""}
                          onChange={onItemCode}
                          options={itemCodeOptions}
                          placeholder={trField("Select item code")}
                          searchThreshold={3}
                        />
                      ) : (
                        <ReadOnly value={row.item_code} />
                      )}
                    </Field>
                  </div>
                  <div className="grid gap-x-6 gap-y-3 md:grid-cols-2">
                    <div className="space-y-3">
                      <Field label={trField("Item Category")}><ReadOnly value={row.item_category} /></Field>
                      <Field label={trField("Item Name")}><ReadOnly value={row.item_name} /></Field>
                      <Field label={trField("Density")}><ReadOnly value={row.density} /></Field>
                      <Field label={trField("Production Type")}><ReadOnly value={row.production_type} /></Field>
                      <Field label={trField("Goldsmith Date")}><ReadOnly value={row.goldsmith_date} /></Field>
                    </div>
                    <div className="space-y-3">
                      <Field label="1 Gram Price"><ReadOnly value={formatMoney(row.one_gram_price)} /></Field>
                      <Field label={trField("Ready to Sale Gram")}><ReadOnly value={row.ready_to_sale_gram} /></Field>
                      <Field label={trField("Ready to Sale Amount")}>
                        <div className="flex h-9 items-center rounded-md border border-primary/40 bg-primary/10 px-3 text-sm font-semibold text-primary">
                          {formatMoney(row.ready_to_sale_amount)}
                        </div>
                      </Field>
                    </div>
                  </div>
                </div>,
              )}

              {/* Group 4 — weight + pricing */}
              {groupCard(
                trField("အလေးချိန်နှင့်ဈေးနှုန်းတွက်ချက်မှု"),
                <div className="grid gap-4 lg:grid-cols-5">
                  <div className="lg:col-span-2">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b border-border/80 text-left text-xs text-muted-foreground">
                          <th className="px-2 py-1.5 font-medium">{trField("အမျိုးအမည်")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("ကျပ်")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("ပဲ")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("ရွေး")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("ဂရမ်")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {wManualRow(trField("စိန်/ကျောတ် အလေးချိန်"), d?.wDiamond ?? null, (v) =>
                          patch({ w_diamond_gram: v }),
                        )}
                        {wManualRow(trField("ရွှေအလေးချိန်"), d?.wGold ?? null, (v) =>
                          patch({ w_gold_gram: v }),
                        )}
                        {wCalcRow(trField("စိန်/ကျောတ်+ရွှေအလေးချိန်"), d?.wDiamondGold ?? null)}
                        {wManualRow(trField("အလျော့တွက် အလေးချိန်"), d?.wDeduction ?? null, (v) =>
                          patch({ w_deduction_gram: v }),
                        )}
                        {wCalcRow(trField("စုစုပေါင်းအလေးချိန်"), d?.wTotal ?? null, true)}
                      </tbody>
                    </table>
                  </div>
                  <div className="lg:col-span-3">
                    <table className="w-full border-collapse">
                      <thead>
                        <tr className="border-b border-border/80 text-left text-xs text-muted-foreground">
                          <th className="px-2 py-1.5 font-medium">{trField("Descriptions")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("Calculation")}</th>
                          <th className="w-28 px-2 py-1.5 text-right font-medium">{trField("Voucher Amount")}</th>
                          <th className="px-2 py-1.5 text-right font-medium">{trField("Different")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="border-b border-border/50">
                          <td className="px-2 py-1.5 text-sm">{trField("ရွှေဈေးနူန်း")}</td>
                          <td className="px-2 py-1.5 text-right text-sm text-muted-foreground">—</td>
                          <td className="px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.gold_rate ?? null}
                                onValue={(v) => patch({ gold_rate: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.gold_rate)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm text-muted-foreground">—</td>
                        </tr>
                        {priceRow(trField("ရွှေဖိုးကျသင့်ငွေ"), d?.goldCostCalc ?? null, row.gold_cost_voucher, (v) =>
                          patch({ gold_cost_voucher: v }),
                        )}
                        <tr className="border-b border-border/50">
                          <td className="px-2 py-1.5 text-sm">{trField("စိန်/ကျောတ်တန်ဖိုး ကျသင့်ငွေ")}</td>
                          <td className="w-28 px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.diamond_cost_calc ?? null}
                                onValue={(v) => patch({ diamond_cost_calc: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.diamond_cost_calc)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.diamond_cost_voucher ?? null}
                                onValue={(v) => patch({ diamond_cost_voucher: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.diamond_cost_voucher)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm tabular-nums">
                            {row.diamond_cost_voucher != null && d?.diamondCostCalc != null
                              ? (d.diamondCostCalc - row.diamond_cost_voucher).toLocaleString("en-US", { maximumFractionDigits: 0 })
                              : "—"}
                          </td>
                        </tr>
                        {priceRow(trField("ပစ္စည်းတန်ဖိုးကျသင့်ငွေ"), d?.itemValueCalc ?? null, d?.itemValueVoucher ?? null, "auto")}
                        {priceRow(trField("အလျော့တွက်သင့်ငွေ"), d?.deductionCostCalc ?? null, row.deduction_cost_voucher, (v) =>
                          patch({ deduction_cost_voucher: v }),
                        )}
                        <tr className="border-b border-border/50">
                          <td className="px-2 py-1.5 text-sm">{trField("လက်ခသင့်ငွေ")}</td>
                          <td className="w-28 px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.service_cost_calc ?? null}
                                onValue={(v) => patch({ service_cost_calc: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.service_cost_calc)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1">
                            {editable ? (
                              <DecimalInput
                                className={numCls}
                                value={row.service_cost_voucher ?? null}
                                onValue={(v) => patch({ service_cost_voucher: v })}
                              />
                            ) : (
                              <div className="px-1 py-1.5 text-right text-sm tabular-nums">
                                {formatMoney(row.service_cost_voucher)}
                              </div>
                            )}
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm tabular-nums">
                            {row.service_cost_voucher != null && d?.serviceCostCalc != null
                              ? (d.serviceCostCalc - row.service_cost_voucher).toLocaleString("en-US", { maximumFractionDigits: 0 })
                              : "—"}
                          </td>
                        </tr>
                        <tr className="border-b border-border/50">
                          <td className="px-2 py-1.5 text-sm">
                            <span className="flex items-center gap-1.5">
                              အခွန်
                              {editable ? (
                                <DecimalInput
                                  className="h-7 w-16 text-right text-xs tabular-nums"
                                  value={row.tax_percent ?? null}
                                  onValue={(v) => patch({ tax_percent: v })}
                                />
                              ) : (
                                <span className="tabular-nums">{row.tax_percent ?? 5}</span>
                              )}
                              %
                            </span>
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm tabular-nums">
                            {d?.taxCalc == null ? "—" : d.taxCalc.toLocaleString("en-US", { maximumFractionDigits: 0 })}
                          </td>
                          <td className="px-2 py-1">
                            <div className="px-1 py-1.5 text-right text-sm tabular-nums bg-muted/30 rounded">
                              {formatMoney(d?.taxVoucher ?? null)}
                            </div>
                          </td>
                          <td className="px-2 py-1.5 text-right text-sm tabular-nums">
                            {d?.taxCalc != null && d?.taxVoucher != null
                              ? (d.taxCalc - d.taxVoucher).toLocaleString("en-US", { maximumFractionDigits: 0 })
                              : "—"}
                          </td>
                        </tr>
                        {priceRow(
                          trField("စုစုပေါင်းကျသင့်ငွေ"),
                          d?.totalDueCalc ?? null,
                          d?.totalDueVoucher ?? null,
                          "auto",
                          true,
                        )}
                      </tbody>
                    </table>
                    {verr("total_due") ? (
                      <p
                        data-vfield="total_due"
                        className="mt-2 text-[10px] font-medium text-rose-600 dark:text-rose-400"
                      >
                        {verr("total_due")}
                      </p>
                    ) : null}
                    <div className="mt-3 grid grid-cols-3 gap-3">
                      <Field label={trField("Sale Amount")}>
                        <ReadOnly value={formatMoney(d?.saleAmount ?? null)} />
                      </Field>
                      <Field label={trField("Discount Amount")}>
                        <ReadOnly value={formatMoney(d?.discountAmount ?? null)} />
                      </Field>
                      <Field label={trField("Discount %")}>
                        <ReadOnly value={d?.discountPct == null ? "—" : `${d.discountPct.toFixed(2)}%`} />
                      </Field>
                    </div>
                  </div>
                </div>,
              )}

              {/* Group 5 */}
              <div className="grid gap-4 lg:grid-cols-2">
                {groupCard(
                  trField("တာဝန်ခံများ"),
                  <div className="grid grid-cols-2 gap-3">
                    {(
                      [
                        ["cashier_name", "Cashier Name"],
                        ["branch_manager_name", "Branch Manager Name"],
                        ["sale_name", "Sale Name"],
                        ["operation_group", "Operation Group"],
                      ] as const
                    ).map(([key, label]) => (
                      <Field key={key} label={label}>
                        {editable ? (
                          <Input
                            className={inputCls}
                            value={(row[key] as string | null) ?? ""}
                            onChange={(e) => patch({ [key]: e.target.value || null })}
                          />
                        ) : (
                          <ReadOnly value={row[key] as string | null} />
                        )}
                      </Field>
                    ))}
                  </div>,
                )}
              </div>

              {/* Group 6 — payments */}
              {groupCard(
                trField("ငွေပေးချေမှု အချက်အလက်များ"),
                <div className="space-y-2">
                  {verr("settlement") ? (
                    <p
                      data-vfield="settlement"
                      className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                    >
                      {verr("settlement")}
                    </p>
                  ) : null}
                  {verr("payments") ? (
                    <p
                      data-vfield="payments"
                      className="rounded-md border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-600 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-400"
                    >
                      {verr("payments")}
                    </p>
                  ) : null}
                  {row.payments.map((p) => (
                    <div
                      key={p.clientKey}
                      className="relative rounded-md border border-border/60 bg-card/30 p-2 pr-9"
                    >
                      {editable ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="absolute right-1.5 top-1.5 h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() =>
                            setRow((prev) =>
                              prev
                                ? {
                                    ...prev,
                                    payments: prev.payments.filter(
                                      (x) => x.clientKey !== p.clientKey,
                                    ),
                                  }
                                : prev,
                            )
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                      <div className="grid grid-cols-12 gap-x-2 gap-y-2">
                        <PayCell
                          label={trField("Account ID")}
                          span="col-span-3"
                          errKey={`p.${p.clientKey}.account_id`}
                          error={verr(`p.${p.clientKey}.account_id`)}
                          title={
                            coaOptions.find((o) => o.value === p.account_id)?.label ??
                            p.account_id
                          }
                        >
                          {editable ? (
                            <SearchableSelect
                              triggerClassName={verr(`p.${p.clientKey}.account_id`) ? "border-rose-500" : undefined}
                              value={p.account_id ?? ""}
                              onChange={(v) => onCoaSelect(p.clientKey, v)}
                              options={coaOptions}
                              placeholder="—"
                              searchThreshold={4}
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-sm">{p.account_id ?? "—"}</div>
                          )}
                        </PayCell>
                        <PayCell label={trField("Account Name")} span="col-span-3">
                          <TruncatedText className="px-1.5 py-1.5 text-sm">{p.account_name ?? "—"}</TruncatedText>
                        </PayCell>
                        <PayCell label={trField("Paid Type")} span="col-span-2">
                          {editable ? (
                            <SearchableSelect
                              value={p.paid_type ?? ""}
                              onChange={(v) => patchPay(p.clientKey, { paid_type: v || null })}
                              options={PAID_TYPE_OPTIONS.map((o) => ({ value: o.value, label: trField(o.label) }))}
                              placeholder="—"
                              searchThreshold={99}
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-sm">{p.paid_type ?? "—"}</div>
                          )}
                        </PayCell>
                        <PayCell
                          label={trField("Bank Code")}
                          span="col-span-2"
                          errKey={`p.${p.clientKey}.bank_code`}
                          error={verr(`p.${p.clientKey}.bank_code`)}
                          title={
                            bankOptions.find((o) => o.value === p.bank_code)?.label ??
                            p.bank_code
                          }
                        >
                          {editable ? (
                            <SearchableSelect
                              triggerClassName={verr(`p.${p.clientKey}.bank_code`) ? "border-rose-500" : undefined}
                              value={p.bank_code ?? ""}
                              onChange={(v) => onBankSelect(p.clientKey, v)}
                              options={bankOptions}
                              placeholder="—"
                              searchThreshold={4}
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-sm">{p.bank_code ?? "—"}</div>
                          )}
                        </PayCell>
                        <PayCell
                          label={trField("Bank Name")}
                          span="col-span-2"
                          errKey={`p.${p.clientKey}.bank_name`}
                          error={verr(`p.${p.clientKey}.bank_name`)}
                        >
                          <TruncatedText className="px-1.5 py-1.5 text-sm">{p.bank_name ?? "—"}</TruncatedText>
                        </PayCell>
                        <PayCell
                          label={trField("Holder Name")}
                          span="col-span-3"
                          errKey={`p.${p.clientKey}.holder_name`}
                          error={verr(`p.${p.clientKey}.holder_name`)}
                        >
                          {editable ? (
                            <Input
                              className={cn(inputCls, verr(`p.${p.clientKey}.holder_name`) && errCls)}
                              value={p.holder_name ?? ""}
                              onChange={(e) =>
                                patchPay(p.clientKey, { holder_name: e.target.value || null })
                              }
                            />
                          ) : (
                            <TruncatedText className="px-1.5 py-1.5 text-sm">{p.holder_name ?? "—"}</TruncatedText>
                          )}
                        </PayCell>
                        <PayCell
                          label={trField("Bank Account")}
                          span="col-span-3"
                          errKey={`p.${p.clientKey}.bank_account`}
                          error={verr(`p.${p.clientKey}.bank_account`)}
                        >
                          {editable ? (
                            <Input
                              className={cn(inputCls, verr(`p.${p.clientKey}.bank_account`) && errCls)}
                              value={p.bank_account ?? ""}
                              onChange={(e) =>
                                patchPay(p.clientKey, { bank_account: e.target.value || null })
                              }
                            />
                          ) : (
                            <TruncatedText className="px-1.5 py-1.5 text-sm">{p.bank_account ?? "—"}</TruncatedText>
                          )}
                        </PayCell>
                        <PayCell
                          label={trField("Receipt")}
                          span="col-span-2"
                          errKey={`p.${p.clientKey}.receipt`}
                          error={verr(`p.${p.clientKey}.receipt`)}
                        >
                          {editable ? (
                            <Input
                              className={cn(numCls, verr(`p.${p.clientKey}.receipt`) && errCls)}
                              inputMode="decimal"
                              {...amountInputProps(p.clientKey, "receipt", p.receipt)}
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-right text-sm tabular-nums">
                              {formatMoney(p.receipt)}
                            </div>
                          )}
                        </PayCell>
                        <PayCell label={trField("Payment")} span="col-span-2">
                          {editable ? (
                            <Input
                              className={numCls}
                              inputMode="decimal"
                              {...amountInputProps(p.clientKey, "payment", p.payment)}
                            />
                          ) : (
                            <div className="px-1.5 py-1.5 text-right text-sm tabular-nums">
                              {formatMoney(p.payment)}
                            </div>
                          )}
                        </PayCell>
                        <PayCell label={trField("Remark")} span="col-span-2">
                          {editable ? (
                            <Input
                              className={inputCls}
                              value={p.remark ?? ""}
                              onChange={(e) =>
                                patchPay(p.clientKey, { remark: e.target.value || null })
                              }
                            />
                          ) : (
                            <TruncatedText className="px-1.5 py-1.5 text-sm">{p.remark ?? "—"}</TruncatedText>
                          )}
                        </PayCell>
                      </div>
                    </div>
                  ))}
                  {editable ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        setRow((prev) =>
                          prev ? { ...prev, payments: [...prev.payments, emptyPayment()] } : prev,
                        )
                      }
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      {trField("Add payment row")}
                    </Button>
                  ) : null}
                </div>,
              )}
            </>
          ) : null}
        </div>

        {/* Sticky footer */}
        <div className="border-t border-border/80 bg-card/60 px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4 text-sm">
              <div>
                <span className="text-xs text-muted-foreground">{trField("Grand Total Receipt")}</span>
                <div className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                  {formatMoney(d?.grandReceipt ?? 0)}
                </div>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">{trField("Grand Total Payment")}</span>
                <div className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                  {formatMoney(d?.grandPayment ?? 0)}
                </div>
              </div>
              <div>
                <span className="text-xs text-muted-foreground">{trField("Net Receipt Amount")}</span>
                <div
                  className={cn(
                    "font-semibold tabular-nums",
                    (d?.netReceipt ?? 0) < 0 && "text-destructive",
                  )}
                >
                  {formatMoney(d?.netReceipt ?? 0)}
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={requestClose}>
                {editable ? trField("Cancel") : trField("Close")}
              </Button>
              {editable ? (
                <Button type="button" onClick={save} disabled={saving || loadingRow}>
                  {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                  {trField("Save Purchase Invoice")}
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
    </div>
  );
}
