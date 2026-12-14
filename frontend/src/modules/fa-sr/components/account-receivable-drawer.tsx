"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useFaSrAccountReceivable,
  useFaSrAccountReceivableMutations,
  useFaSrAccountingMasters,
  useFaSrBranches,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrAccountReceivable,
  FaSrAccountReceivableInput,
  FaSrArReceiptInput,
  FaSrBranch,
  FaSrLedgerBookType,
} from "@/modules/fa-sr/types";
import {
  SalesInvoiceDrawer,
  type SalesInvoiceDrawerRequest,
} from "@/modules/fa-sr/components/sales-invoice-drawer";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import {
  formatMoney,
  parseAmountInput,
} from "@/modules/fa-sr/components/sales-invoice-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { Badge } from "@/components/ui/badge";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TruncatedText } from "@/components/ui/truncated-text";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Banknote,
  Eye,
  History,
  Loader2,
  Pencil,
  Trash2,
  X,
} from "lucide-react";
import { trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export type AccountReceivableDrawerRequest = {
  /** null id = create (manual credit sale) */
  id: string | null;
  mode: "view" | "edit";
  /** true opens the Receive Payment form immediately */
  receive?: boolean;
};

interface Props {
  request: AccountReceivableDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const BOOK_OPTIONS: { value: FaSrLedgerBookType; label: string }[] = [
  { value: "cash_book", label: "Cash Book" },
  { value: "director_office_book", label: "Director Office Book" },
];

const METAL_OPTIONS = [
  { value: "diamond", label: "Diamond" },
  { value: "gold", label: "Gold" },
  { value: "platinum", label: "Platinum" },
];

const STATUS_BADGE: Record<string, string> = {
  open: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  partial: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  paid: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
};

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

type Draft = FaSrAccountReceivableInput & { creditText: string; invoiceAmountText: string };

const emptyDraft = (): Draft => ({
  book_target: "cash_book",
  branch_id: null,
  sale_date: new Date().toISOString().slice(0, 10),
  invoice_no: "",
  item_code: "",
  item_category: "",
  inventory_type: "diamond",
  customer_name: "",
  phone_no: "",
  invoice_amount: null,
  credit_sale: 0,
  creditText: "",
  invoiceAmountText: "",
  sale_name: "",
  manager: "",
});

const emptyReceipt = (): FaSrArReceiptInput => ({
  receipt_date: new Date().toISOString().slice(0, 10),
  receipt_vr: "",
  method: "Cash",
  bank_code: "",
  bank_name: "",
  holder_name: "",
  bank_account: "",
  coa_id: "",
  coa_name: "",
  amount: 0,
  remark: "",
});

function Field({
  label,
  required,
  children,
  className,
  errKey,
  error,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
  className?: string;
  errKey?: string;
  error?: string;
}) {
  return (
    <div className={cn("space-y-1.5", className)} data-ferr={errKey}>
      <label className="text-xs font-medium text-muted-foreground">
        {label}
        {required ? <span className="ml-0.5 text-rose-500">*</span> : null}
      </label>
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
  const text = value === null || value === undefined || value === "" ? "—" : String(value);
  return (
    <div className="flex h-9 items-center">
      <TruncatedText className="text-sm text-foreground">{text}</TruncatedText>
    </div>
  );
}

export function AccountReceivableDrawer({ request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [receiptOpen, setReceiptOpen] = useState(false);
  const [receiptDraft, setReceiptDraft] = useState<FaSrArReceiptInput>(emptyReceipt());
  const [receiptText, setReceiptText] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmRemoveReceipt, setConfirmRemoveReceipt] = useState<string | null>(null);
  const [invoiceReq, setInvoiceReq] = useState<SalesInvoiceDrawerRequest | null>(null);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);

  const arId = request?.id ?? null;
  const { data: row, loading: initialLoading, refetch } = useFaSrAccountReceivable(
    rendered ? arId : null,
  );
  const {
    createReceivable,
    updateReceivable,
    receivePayment,
    deleteReceipt,
    loading: saving,
  } = useFaSrAccountReceivableMutations();
  const { data: branches } = useFaSrBranches();
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");

  const isNew = arId === null;
  const invoiceLinked = !!row?.sales_invoice_id;
  const editable = mode === "edit";
  const balance = row ? row.ar_balance : 0;

  useEffect(() => {
    if (!request) return;
    setMode(request.mode);
    setReceiptOpen(!!request.receive);
    setReceiptDraft(emptyReceipt());
    setReceiptText("");
    setDraft(request.id === null ? emptyDraft() : null);
    setDirty(false);
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [request]);

  useEffect(() => {
    if (visible) return;
    const t = setTimeout(() => onClose(), 200);
    return () => clearTimeout(t);
  }, [visible, onClose]);

  useEffect(() => {
    if (!row || !arId) return;
    setDraft({
      book_target: row.book_target,
      branch_id: row.branch_id,
      sale_date: row.sale_date ?? "",
      invoice_no: row.invoice_no,
      item_code: row.item_code ?? "",
      item_category: row.item_category ?? "",
      inventory_type: row.inventory_type ?? "diamond",
      customer_name: row.customer_name ?? "",
      phone_no: row.phone_no ?? "",
      invoice_amount: row.invoice_amount,
      credit_sale: row.credit_sale,
      creditText: String(row.credit_sale),
      invoiceAmountText: String(row.invoice_amount),
      sale_name: row.sale_name ?? "",
      manager: row.manager ?? "",
    });
    setDirty(false);
  }, [row, arId]);

  const patch = (partial: Partial<Draft>) => {
    setDirty(true);
    setDraft((prev) => (prev ? { ...prev, ...partial } : prev));
  };

  const branchOptions = useMemo(
    () =>
      (branches ?? []).map((b) => ({
        value: b.id,
        label: branchLabel(b),
        searchKeywords: `${b.name} ${b.code ?? ""}`,
      })),
    [branches],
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

  const coaOptions = useMemo(
    () =>
      (coaRows ?? [])
        .filter((r) => r.account_id)
        .map((r) => ({
          value: r.account_id!,
          label: `${r.account_id} — ${r.account_name ?? ""}`,
          searchKeywords: `${r.account_id} ${r.account_name ?? ""}`,
        })),
    [coaRows],
  );

  const receipts = row?.receipts ?? [];
  const receiptOver = (parseAmountInput(receiptText) ?? 0) - balance > 0.005;

  const [ferrs, setFerrs] = useState<Record<string, string>>({});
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

  /** "Capped" warning flash when typing above the AR Balance. */
  const [capHit, setCapHit] = useState(false);
  const capTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const flashCapHit = () => {
    setCapHit(true);
    if (capTimer.current) clearTimeout(capTimer.current);
    capTimer.current = setTimeout(() => setCapHit(false), 2200);
  };

  // Auto-fill the optimal amount (full AR Balance) when the receive form opens.
  const prefilledRef = useRef(false);
  useEffect(() => {
    if (!receiptOpen) {
      prefilledRef.current = false;
      return;
    }
    if (!prefilledRef.current && row && row.ar_balance > 0) {
      prefilledRef.current = true;
      setReceiptText(String(row.ar_balance));
    }
  }, [receiptOpen, row]);

  const requestClose = () => {
    if (dirty && editable) {
      setConfirmDiscard(true);
      return;
    }
    setVisible(false);
  };

  const onSave = async () => {
    if (!draft || busy) return;
    if (!draft.invoice_no.trim()) {
      toast.error("Invoice No is required");
      return;
    }
    const credit = parseAmountInput(draft.creditText);
    if (!credit || credit <= 0) {
      toast.error("Credit Sale must be greater than zero");
      return;
    }
    setBusy(true);
    try {
      const payload: FaSrAccountReceivableInput = {
        ...draft,
        credit_sale: credit,
        invoice_amount: parseAmountInput(draft.invoiceAmountText) || null,
      };
      const res = isNew
        ? await createReceivable(payload)
        : await updateReceivable(arId!, payload);
      if (res !== null) {
        onSaved();
        if (isNew) setVisible(false);
        else {
          setMode("view");
          setDirty(false);
          refetch();
        }
      }
    } finally {
      setBusy(false);
    }
  };

  const onReceive = async () => {
    if (!arId || busy) return;
    const amount = parseAmountInput(receiptText);

    const errors: Record<string, string> = {};
    if (!receiptDraft.receipt_date)
      errors["rc.date"] = trField("Receipt Date is required.");
    if (!receiptDraft.coa_id?.trim())
      errors["rc.coa"] = trField("Account ID is required.");
    if (receiptDraft.method === "Bank") {
      const bankErr = trField(
        "Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank",
      );
      if (!receiptDraft.bank_code?.trim()) errors["rc.bank_code"] = bankErr;
      if (!receiptDraft.bank_name?.trim()) errors["rc.bank_name"] = bankErr;
      if (!receiptDraft.holder_name?.trim()) errors["rc.holder"] = bankErr;
      if (!receiptDraft.bank_account?.trim()) errors["rc.bank_account"] = bankErr;
    }
    if (!amount || amount <= 0) {
      errors["rc.amount"] = trField("Receipt Amount must be greater than zero");
    } else if (amount - balance > 0.005) {
      errors["rc.amount"] = trField(
        `Receipt Amount cannot exceed AR Balance (${formatMoney(balance)})`,
      );
    }
    if (Object.keys(errors).length) {
      setFerrs(errors);
      scrollToFirstError(errors);
      return;
    }
    setFerrs({});

    setBusy(true);
    try {
      const res = await receivePayment(arId, {
        ...receiptDraft,
        amount: amount!,
      });
      if (res !== null) {
        setReceiptDraft(emptyReceipt());
        setReceiptText("");
        setReceiptOpen(false);
        refetch();
        onSaved();
      }
    } finally {
      setBusy(false);
    }
  };

  const onRemoveReceipt = async () => {
    if (!arId || !confirmRemoveReceipt || busy) return;
    setBusy(true);
    try {
      const res = await deleteReceipt(arId, confirmRemoveReceipt);
      if (res !== null) {
        refetch();
        onSaved();
      }
    } finally {
      setBusy(false);
      setConfirmRemoveReceipt(null);
    }
  };

  const loadingRow = !isNew && (initialLoading || !draft);
  const title = isNew
    ? "+ New Credit Sale"
    : `${editable ? trField("Edit") : trField("View")} — ${row?.invoice_no ?? ""}`;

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
          "absolute inset-y-0 right-0 flex w-full max-w-4xl flex-col border-l border-border bg-background shadow-2xl transition-transform duration-200",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Account Receivable
            </p>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isNew && !editable && balance > 0 ? (
              <Button
                type="button"
                size="sm"
                onClick={() => setReceiptOpen((v) => !v)}
              >
                <Banknote className="mr-1.5 h-3.5 w-3.5" />
                {trField("Receive Payment")}
              </Button>
            ) : null}
            {!isNew && !editable && !invoiceLinked ? (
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
          ) : draft ? (
            <>
              {/* Summary strip */}
              {!isNew && row ? (
                <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-card/40 p-4 sm:grid-cols-4">
                  <div>
                    <div className="text-xs text-muted-foreground">{trField("Credit Sale")}</div>
                    <div className="text-sm font-semibold">{formatMoney(row.credit_sale)}</div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">{trField("Receipt Amount")}</div>
                    <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                      {formatMoney(row.receipt_amount)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">{trField("AR Balance")}</div>
                    <div className="text-sm font-semibold text-rose-600 dark:text-rose-400">
                      {formatMoney(row.ar_balance)}
                    </div>
                  </div>
                  <div>
                    <div className="text-xs text-muted-foreground">{trField("Status")}</div>
                    <Badge
                      className={cn(
                        "mt-0.5 border-0 capitalize",
                        STATUS_BADGE[row.status] ?? "bg-muted text-muted-foreground",
                      )}
                    >
                      {row.status}
                    </Badge>
                  </div>
                </div>
              ) : null}

              {/* Receivable fields */}
              <div className="rounded-lg border border-border/70 bg-card/40 p-4">
                <div className="mb-3 text-sm font-semibold">
                  {trField("Account Receivable")}
                  {invoiceLinked ? (
                    <span className="ml-2 text-xs font-normal text-muted-foreground">
                      {trField("(synced from Sales Invoice)")}
                    </span>
                  ) : null}
                </div>
                <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                  <Field label={trField("Book Type")} required>
                    {editable && !invoiceLinked ? (
                      <SegmentedPillToggle
                        variant="wide"
                        value={draft.book_target}
                        onChange={(v) => patch({ book_target: v as FaSrLedgerBookType })}
                        options={BOOK_OPTIONS.map((o) => ({ value: o.value, label: trField(o.label) }))}
                      />
                    ) : (
                      <ReadOnly value={BOOK_OPTIONS.find((o) => o.value === draft.book_target)?.label} />
                    )}
                  </Field>
                  <Field label={trField("Branch")}>
                    {editable && !invoiceLinked ? (
                      <SearchableSelect
                        value={draft.branch_id ?? ""}
                        onChange={(v) => patch({ branch_id: v || null })}
                        options={branchOptions}
                        placeholder={trField("Select branch")}
                        searchThreshold={6}
                      />
                    ) : (
                      <ReadOnly value={row?.branch_name} />
                    )}
                  </Field>
                  <Field label={trField("Sale Date")}>
                    {editable && !invoiceLinked ? (
                      <Input
                        type="date"
                        className={inputCls}
                        value={draft.sale_date ?? ""}
                        onChange={(e) => patch({ sale_date: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={row?.sale_date} />
                    )}
                  </Field>
                  <Field label={trField("Invoice No")} required>
                    {editable && !invoiceLinked ? (
                      <Input
                        className={inputCls}
                        value={draft.invoice_no}
                        onChange={(e) => patch({ invoice_no: e.target.value })}
                      />
                    ) : (
                      <div className="flex h-9 items-center gap-2">
                        <span className="text-sm font-medium">{row?.invoice_no}</span>
                        {invoiceLinked ? (
                          <button
                            type="button"
                            className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                            title={trField("Open invoice")}
                            onClick={() =>
                              row?.sales_invoice_id &&
                              setInvoiceReq({
                                id: row.sales_invoice_id,
                                mode: "view",
                                metal: (row.inventory_type as "diamond" | "gold" | "platinum") ?? "diamond",
                              })
                            }
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                        ) : null}
                      </div>
                    )}
                  </Field>
                  <Field label={trField("Item Code")}>
                    {editable && !invoiceLinked ? (
                      <Input
                        className={inputCls}
                        value={draft.item_code ?? ""}
                        onChange={(e) => patch({ item_code: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={row?.item_code} />
                    )}
                  </Field>
                  <Field label={trField("Item Category")}>
                    {editable ? (
                      <Input
                        className={inputCls}
                        value={draft.item_category ?? ""}
                        onChange={(e) => patch({ item_category: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={row?.item_category} />
                    )}
                  </Field>
                  <Field label={trField("Inventory Type")}>
                    {editable && !invoiceLinked ? (
                      <SegmentedPillToggle
                        variant="wide"
                        value={draft.inventory_type ?? "diamond"}
                        onChange={(v) => patch({ inventory_type: v })}
                        options={METAL_OPTIONS.map((o) => ({ value: o.value, label: trField(o.label) }))}
                      />
                    ) : (
                      <ReadOnly value={row?.inventory_type} />
                    )}
                  </Field>
                  <Field label={trField("Customer Name")}>
                    {editable && !invoiceLinked ? (
                      <Input
                        className={inputCls}
                        value={draft.customer_name ?? ""}
                        onChange={(e) => patch({ customer_name: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={row?.customer_name} />
                    )}
                  </Field>
                  <Field label={trField("Phone No")}>
                    {editable && !invoiceLinked ? (
                      <Input
                        className={inputCls}
                        value={draft.phone_no ?? ""}
                        onChange={(e) => patch({ phone_no: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={row?.phone_no} />
                    )}
                  </Field>
                  <Field label={trField("Invoice Amount")}>
                    {editable && !invoiceLinked ? (
                      <Input
                        className={cn(inputCls, "text-right")}
                        inputMode="decimal"
                        value={draft.invoiceAmountText}
                        onChange={(e) => patch({ invoiceAmountText: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={row ? formatMoney(row.invoice_amount) : null} />
                    )}
                  </Field>
                  <Field label={trField("Credit Sale")} required>
                    {editable && !invoiceLinked ? (
                      <Input
                        className={cn(inputCls, "text-right")}
                        inputMode="decimal"
                        value={draft.creditText}
                        onChange={(e) => patch({ creditText: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={row ? formatMoney(row.credit_sale) : null} />
                    )}
                  </Field>
                  <Field label={trField("Sale Name")}>
                    {editable ? (
                      <Input
                        className={inputCls}
                        value={draft.sale_name ?? ""}
                        onChange={(e) => patch({ sale_name: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={row?.sale_name} />
                    )}
                  </Field>
                  <Field label={trField("Manager")}>
                    {editable ? (
                      <Input
                        className={inputCls}
                        value={draft.manager ?? ""}
                        onChange={(e) => patch({ manager: e.target.value })}
                      />
                    ) : (
                      <ReadOnly value={row?.manager} />
                    )}
                  </Field>
                </div>
              </div>

              {/* Receive Payment form */}
              {!isNew && receiptOpen ? (
                <div className="rounded-lg border border-primary/25 bg-primary/5 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Banknote className="h-4 w-4 text-primary" />
                      {trField("Receive Payment")}
                    </div>
                    <div className="text-xs text-muted-foreground">
                      {trField("AR Balance")}:{" "}
                      <span className="font-semibold text-foreground">{formatMoney(balance)}</span>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                    <Field label={trField("Receipt Date")} required errKey="rc.date" error={ferr("rc.date")}>
                      <Input
                        type="date"
                        className={cn(inputCls, ferr("rc.date") && errCls)}
                        value={receiptDraft.receipt_date}
                        onChange={(e) => setReceiptDraft((d) => ({ ...d, receipt_date: e.target.value }))}
                      />
                    </Field>
                    <Field label={trField("Receipt Vr")}>
                      <ReadOnly value={trField("(auto-generated: RV-AR …)")} />
                    </Field>
                    <Field label={trField("Paid Type")} required>
                      <SegmentedPillToggle
                        variant="wide"
                        value={receiptDraft.method}
                        onChange={(v) =>
                          setReceiptDraft((d) => ({ ...d, method: v as "Cash" | "Bank" }))
                        }
                        options={[
                          { value: "Cash", label: trField("Cash") },
                          { value: "Bank", label: trField("Bank") },
                        ]}
                      />
                    </Field>
                    <Field label={trField("Receipt Amount")} required errKey="rc.amount" error={ferr("rc.amount")}>
                      <Input
                        className={cn(inputCls, "text-right", (receiptOver || ferr("rc.amount")) && "border-rose-500 text-rose-600 dark:text-rose-400")}
                        inputMode="decimal"
                        value={receiptText}
                        onChange={(e) => {
                          const text = e.target.value.replace(/[^\d.-]/g, "");
                          const n = parseAmountInput(text);
                          if (n !== null && n > balance) {
                            setReceiptText(String(Math.max(0, Math.min(n, balance))));
                            flashCapHit();
                            return;
                          }
                          setReceiptText(text);
                        }}
                      />
                      <div className="mt-0.5 flex items-center justify-between gap-2 text-[10px]">
                        <span className="text-amber-600 dark:text-amber-400">
                          {trField("Available")}: {formatMoney(balance)}
                        </span>
                        {capHit ? (
                          <button
                            type="button"
                            className="rounded border border-rose-500/50 px-1.5 py-0.5 font-semibold uppercase tracking-wide text-rose-700 transition-colors hover:bg-rose-500/10 dark:text-rose-300"
                            onClick={() => setReceiptText(String(balance))}
                          >
                            {trField("Max")}
                          </button>
                        ) : null}
                      </div>
                      {capHit ? (
                        <p className="mt-0.5 text-right text-[10px] font-medium text-rose-600 dark:text-rose-400">
                          {trField("Capped at available balance")}: {formatMoney(balance)}
                        </p>
                      ) : null}
                    </Field>
                    <Field label={trField("COA ID / COA Name")} required errKey="rc.coa" error={ferr("rc.coa")}>
                      <SearchableSelect
                        triggerClassName={ferr("rc.coa") ? "border-rose-500" : undefined}
                        value={receiptDraft.coa_id ?? ""}
                        onChange={(v) => {
                          const coa = (coaRows ?? []).find((r) => r.account_id === v);
                          setReceiptDraft((d) => ({
                            ...d,
                            coa_id: v || "",
                            coa_name: coa?.account_name ?? "",
                          }));
                        }}
                        options={coaOptions}
                        placeholder={trField("Select COA")}
                        searchThreshold={0}
                      />
                    </Field>
                    {receiptDraft.method === "Bank" ? (
                      <>
                        <Field label={trField("Bank Code")} required errKey="rc.bank_code" error={ferr("rc.bank_code")}>
                          <SearchableSelect
                            triggerClassName={ferr("rc.bank_code") ? "border-rose-500" : undefined}
                            value={receiptDraft.bank_code ?? ""}
                            onChange={(v) => {
                              const b = (bankRows ?? []).find((r) => r.bank_code === v);
                              setReceiptDraft((d) => ({
                                ...d,
                                bank_code: v || "",
                                bank_name: b?.bank_name ?? d.bank_name,
                                holder_name: b?.holder_name ?? d.holder_name,
                                bank_account: b?.account_no ?? d.bank_account,
                              }));
                            }}
                            options={bankOptions}
                            placeholder={trField("Select bank")}
                            searchThreshold={6}
                          />
                        </Field>
                        <Field label={trField("Bank Name")} required errKey="rc.bank_name" error={ferr("rc.bank_name")}>
                          <Input
                            className={cn(inputCls, ferr("rc.bank_name") && errCls)}
                            value={receiptDraft.bank_name ?? ""}
                            onChange={(e) => setReceiptDraft((d) => ({ ...d, bank_name: e.target.value }))}
                          />
                        </Field>
                        <Field label={trField("Holder Name")} required errKey="rc.holder" error={ferr("rc.holder")}>
                          <Input
                            className={cn(inputCls, ferr("rc.holder") && errCls)}
                            value={receiptDraft.holder_name ?? ""}
                            onChange={(e) => setReceiptDraft((d) => ({ ...d, holder_name: e.target.value }))}
                          />
                        </Field>
                        <Field label={trField("Bank Account")} required errKey="rc.bank_account" error={ferr("rc.bank_account")}>
                          <Input
                            className={cn(inputCls, ferr("rc.bank_account") && errCls)}
                            value={receiptDraft.bank_account ?? ""}
                            onChange={(e) => setReceiptDraft((d) => ({ ...d, bank_account: e.target.value }))}
                          />
                        </Field>
                      </>
                    ) : null}
                    <Field label={trField("Remark")} className="col-span-2">
                      <Input
                        className={inputCls}
                        value={receiptDraft.remark ?? ""}
                        onChange={(e) => setReceiptDraft((d) => ({ ...d, remark: e.target.value }))}
                      />
                    </Field>
                  </div>
                  {receiptOver ? (
                    <p className="mt-2 text-xs text-rose-600 dark:text-rose-400">
                      {trField("Receipt Amount cannot exceed AR Balance")} ({formatMoney(balance)})
                    </p>
                  ) : null}
                  <div className="mt-3 flex justify-end gap-2">
                    <Button variant="outline" size="sm" onClick={() => setReceiptOpen(false)} disabled={busy}>
                      {trField("Cancel")}
                    </Button>
                    <Button size="sm" onClick={onReceive} disabled={busy || saving || receiptOver}>
                      {busy || saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                      {trField("Save Payment")}
                    </Button>
                  </div>
                </div>
              ) : null}

              {/* Repayment history */}
              {!isNew ? (
                <div className="rounded-lg border border-border/70 bg-card/40 p-4">
                  <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                    <History className="h-4 w-4 text-violet-500" />
                    {trField("ငွေပေးချေမှု မှတ်တမ်း (Receipt History)")}
                  </div>
                  {receipts.length ? (
                    <div className="overflow-x-auto rounded-md border border-border/60">
                      <Table>
                        <TableHeader>
                          <TableRow className="hover:bg-transparent">
                            <TableHead className="w-10 text-center text-xs">{trField("စဉ်")}</TableHead>
                            <TableHead className="whitespace-nowrap text-xs">{trField("Receipt Date")}</TableHead>
                            <TableHead className="whitespace-nowrap text-xs">{trField("Receipt Vr")}</TableHead>
                            <TableHead className="whitespace-nowrap text-xs">{trField("Paid Type")}</TableHead>
                            <TableHead className="whitespace-nowrap text-xs">{trField("COA")}</TableHead>
                            <TableHead className="whitespace-nowrap text-xs">{trField("Bank Details")}</TableHead>
                            <TableHead className="whitespace-nowrap text-right text-xs">{trField("Receipt Amount")}</TableHead>
                            <TableHead className="whitespace-nowrap text-xs">{trField("Remark")}</TableHead>
                            <TableHead className="w-10 text-center text-xs" />
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {receipts.map((r, i) => (
                            <TableRow key={r.id}>
                              <TableCell className="text-center text-xs">{i + 1}</TableCell>
                              <TableCell className="whitespace-nowrap text-sm">{r.receipt_date}</TableCell>
                              <TableCell className="whitespace-nowrap text-sm">{r.receipt_vr || "—"}</TableCell>
                              <TableCell className="whitespace-nowrap text-sm">{r.method}</TableCell>
                              <TableCell className="whitespace-nowrap text-sm">
                                {r.coa_id ? `${r.coa_id} ${r.coa_name ?? ""}`.trim() : "—"}
                              </TableCell>
                              <TableCell className="max-w-[180px] text-sm">
                                {r.method === "Bank" ? (
                                  <TruncatedText>
                                    {[r.bank_code, r.bank_name, r.holder_name, r.bank_account]
                                      .filter(Boolean)
                                      .join(" · ") || "—"}
                                  </TruncatedText>
                                ) : (
                                  "—"
                                )}
                              </TableCell>
                              <TableCell className="whitespace-nowrap text-right text-sm font-medium text-emerald-600 dark:text-emerald-400">
                                {formatMoney(r.amount)}
                              </TableCell>
                              <TableCell className="max-w-[180px] text-sm text-muted-foreground">
                                <TruncatedText>{r.remark || "—"}</TruncatedText>
                              </TableCell>
                              <TableCell className="text-center">
                                <button
                                  type="button"
                                  className="rounded p-1 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                                  title={trField("Remove receipt")}
                                  onClick={() => setConfirmRemoveReceipt(r.id)}
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </TableCell>
                            </TableRow>
                          ))}
                          <TableRow className="bg-muted/40 font-medium">
                            <TableCell colSpan={6} className="text-right text-xs">
                              {trField("Total Receipt Amount")}:
                            </TableCell>
                            <TableCell className="text-right text-sm">
                              {formatMoney(row?.receipt_amount ?? 0)}
                            </TableCell>
                            <TableCell colSpan={2} />
                          </TableRow>
                          <TableRow className="bg-muted/40 text-xs">
                            <TableCell colSpan={9} className="py-1.5">
                              <div className="flex flex-wrap items-center justify-end gap-x-6 gap-y-1 text-muted-foreground">
                                <span>
                                  {trField("Credit Sale")}:{" "}
                                  <span className="font-semibold tabular-nums text-blue-600 dark:text-blue-400">
                                    {formatMoney(row?.credit_sale ?? 0)}
                                  </span>
                                </span>
                                <span>
                                  {trField("AR Balance")}:{" "}
                                  <span className="font-semibold tabular-nums text-rose-600 dark:text-rose-400">
                                    {formatMoney(row?.ar_balance ?? 0)}
                                  </span>
                                </span>
                              </div>
                            </TableCell>
                          </TableRow>
                        </TableBody>
                      </Table>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">{trField("No payments received yet")}</p>
                  )}
                </div>
              ) : null}
            </>
          ) : null}
        </div>

        {/* Footer */}
        {editable && draft ? (
          <div className="flex items-center justify-end gap-2 border-t border-border/80 px-5 py-3">
            <Button variant="outline" size="sm" onClick={requestClose} disabled={busy}>
              {trField("Cancel")}
            </Button>
            <Button size="sm" onClick={onSave} disabled={busy || saving}>
              {busy || saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
              {trField(isNew ? "Create" : "Save")}
            </Button>
          </div>
        ) : null}
      </aside>

      <ConfirmDialog
        open={confirmDiscard}
        title={trField("Discard changes?")}
        description={trField("Unsaved changes will be lost.")}
        confirmText={trField("Discard")}
        cancelText={trField("Keep editing")}
        variant="destructive"
        onConfirm={() => {
          setConfirmDiscard(false);
          setDirty(false);
          setVisible(false);
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
      <ConfirmDialog
        open={confirmRemoveReceipt !== null}
        title={trField("Remove this receipt?")}
        description={trField("Its Cash Book / Director Office Book entry will also be removed.")}
        confirmText={trField("Remove")}
        cancelText={trField("Cancel")}
        variant="destructive"
        onConfirm={onRemoveReceipt}
        onCancel={() => setConfirmRemoveReceipt(null)}
      />
      <SalesInvoiceDrawer
        request={invoiceReq}
        onClose={() => setInvoiceReq(null)}
        onSaved={() => setInvoiceReq(null)}
      />
    </div>
  );
}
