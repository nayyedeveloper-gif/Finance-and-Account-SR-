"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrVoucher,
  useFaSrVoucherMutations,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrLedgerBookType,
  FaSrVoucher,
  FaSrVoucherInput,
  FaSrVoucherItemInput,
  FaSrVoucherKind,
} from "@/modules/fa-sr/types";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import { DecimalTextInput } from "@/modules/fa-sr/components/decimal-input";
import {
  formatMoney,
  parseAmountInput,
} from "@/modules/fa-sr/components/sales-invoice-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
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
  Loader2,
  Pencil,
  Plus,
  Printer,
  Trash2,
  X,
} from "lucide-react";
import { trField } from "@/lib/i18n/i18n-store";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { StaffEditWindowNotice } from "@/modules/fa-sr/components/staff-edit-window-notice";

export type VoucherDrawerRequest = {
  /** null id = create a new voucher */
  id: string | null;
  mode: "view" | "edit";
};

interface Props {
  kind: FaSrVoucherKind;
  request: VoucherDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const BOOK_OPTIONS: { value: FaSrLedgerBookType; label: string }[] = [
  { value: "cash_book", label: "Cash Book" },
  { value: "director_office_book", label: "Director Office Book" },
];

const PAID_TYPE_OPTIONS = [
  { value: "Cash", label: "Cash" },
  { value: "Bank", label: "Bank" },
];

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

type ItemDraft = FaSrVoucherItemInput & { amountText: string };

type Draft = {
  book_target: FaSrLedgerBookType;
  branch_id: string | null;
  voucher_date: string;
  party_name: string;
  cashier_name: string;
  account_by: string;
  approving_authority: string;
  items: ItemDraft[];
};

const emptyItem = (): ItemDraft => ({
  descriptions: "",
  reference_code: "",
  amount: 0,
  amountText: "",
  coa_id: "",
  coa_name: "",
  paid_type: "Cash",
  bank_code: "",
  bank_name: "",
  holder_name: "",
  bank_account: "",
  remark: "",
});

const emptyDraft = (): Draft => ({
  book_target: "cash_book",
  branch_id: null,
  voucher_date: new Date().toISOString().slice(0, 10),
  party_name: "",
  cashier_name: "",
  account_by: "",
  approving_authority: "",
  items: [emptyItem()],
});

const draftFromRow = (v: FaSrVoucher): Draft => ({
  book_target: v.book_target,
  branch_id: v.branch_id,
  voucher_date: v.voucher_date ?? "",
  party_name: v.party_name ?? "",
  cashier_name: v.cashier_name ?? "",
  account_by: v.account_by ?? "",
  approving_authority: v.approving_authority ?? "",
  items: (v.items ?? []).map((it) => ({
    descriptions: it.descriptions ?? "",
    reference_code: it.reference_code ?? "",
    amount: it.amount,
    amountText: String(it.amount),
    coa_id: it.coa_id ?? "",
    coa_name: it.coa_name ?? "",
    paid_type: it.paid_type,
    bank_code: it.bank_code ?? "",
    bank_name: it.bank_name ?? "",
    holder_name: it.holder_name ?? "",
    bank_account: it.bank_account ?? "",
    remark: it.remark ?? "",
  })),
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
  /** Stable key for scroll-to-error targeting (data-ferr). */
  errKey?: string;
  /** Inline message rendered under the field when present. */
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
  const text =
    value === null || value === undefined || value === "" ? "—" : String(value);
  return (
    <div className="flex h-9 items-center">
      <TruncatedText className="text-sm text-foreground">{text}</TruncatedText>
    </div>
  );
}

/** Standalone print window — the official RECEIPT/PAYMENT VOUCHER layout. */
export function printVoucher(kind: FaSrVoucherKind, v: FaSrVoucher) {
  const isReceipt = kind === "receipt";
  const title = isReceipt ? "RECEIPT VOUCHER" : "PAYMENT VOUCHER";
  const partyLabel = isReceipt ? "ငွေသွင်းသူအမည်" : "ငွေထုတ်သူအမည်";
  const amountCol = isReceipt ? "Receipt Amount" : "Payment Amount";
  const sigSecond = isReceipt
    ? "Paid By\n( Name & Sign )"
    : "Received By\n( Name & Sign )";
  const esc = (s: string | number | null | undefined) =>
    String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");
  const items = v.items ?? [];
  const bankLines = items.filter((i) => i.paid_type === "Bank");

  const rows = items
    .map(
      (it, i) => `<tr>
        <td class="c">${i + 1}</td>
        <td>${esc(it.descriptions)}</td>
        <td class="r">${formatMoney(it.amount)}</td>
        <td>${esc(it.coa_name)}</td>
        <td class="c">${esc(it.paid_type)}</td></tr>`,
    )
    .join("");

  const bankBlock = bankLines.length
    ? `<table class="items bank"><tr><th>Bank Code</th><th>Bank Name</th><th>Holder Name</th><th>Bank Account</th></tr>
       ${bankLines
         .map(
           (it) => `<tr><td>${esc(it.bank_code)}</td><td>${esc(it.bank_name)}</td>
             <td>${esc(it.holder_name)}</td><td>${esc(it.bank_account)}</td></tr>`,
         )
         .join("")}</table>`
    : "";

  const w = window.open("", "_blank", "width=1100,height=750");
  if (!w) {
    toast.error(trField("Popup blocked — allow popups to print"));
    return;
  }

  w.document.write(`<html><head><title>${esc(v.voucher_no)}</title><style>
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
    .sig { margin-top: 56px; white-space: pre-wrap; display: flex; justify-content: space-between; }
    .sig div { width: 24%; }
  </style></head><body>
    <img class="logo" src="/images/29-logo.png" alt="29 ရတနာ" />
    <h1>${title}</h1>
    <table class="head"><tr>
      <td style="width:55%">
        <table class="head"><tr><td class="lbl">ဆိုင်အမှတ်</td><td class="dash">-</td><td>${esc(v.branch_label)}</td></tr>
        <tr><td class="lbl">${partyLabel}</td><td class="dash">-</td><td>${esc(v.party_name)}</td></tr></table>
      </td>
      <td>
        <table class="head"><tr><td class="lbl">ပြေစာအမှတ်</td><td class="dash">-</td><td><b>${esc(v.voucher_no)}</b></td></tr>
        <tr><td class="lbl">ရက်စွဲ</td><td class="dash">-</td><td>${esc(v.voucher_date)}</td></tr></table>
      </td>
    </tr></table>
    <table class="items"><tr><th>No</th><th>Descriptions</th><th>${amountCol}</th><th>Account Name</th><th>Paid Type</th></tr>
    ${rows}
    <tr class="total"><td colspan="2">Grand Total Amount</td><td class="r">${formatMoney(v.grand_total_amount)}</td><td colspan="2"></td></tr></table>
    ${bankBlock}
    <div class="sig">
      <div>Cashier\n<b>${esc(v.cashier_name)}</b></div>
      <div>${sigSecond}\n<b>${esc(v.party_name)}</b></div>
      <div>Account By\n<b>${esc(v.account_by)}</b></div>
      <div>Approving / Authority\n<b>${esc(v.approving_authority)}</b></div>
    </div>
  </body></html>`);
  w.document.close();
  w.focus();
  setTimeout(() => w.print(), 250);
}

export function VoucherDrawer({ kind, request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  const isReceipt = kind === "receipt";
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [dirty, setDirty] = useState(false);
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

  const voucherId = request?.id ?? null;
  const { data: row, loading: initialLoading } = useFaSrVoucher(
    kind,
    rendered ? voucherId : null,
  );
  const { createVoucher, updateVoucher, loading: saving } =
    useFaSrVoucherMutations(kind);
  const { data: branches } = useFaSrBranches();
  const { lockedBranchId, lockedBranchLabel, isBranchLocked } =
    useInventoryBranchScope();
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");

  const isNew = voucherId === null;
  const editable = mode === "edit";
  const { canEdit: staffCanEdit } = useStaffEditWindow(
    isNew ? null : row?.created_at,
  );

  useEffect(() => {
    if (!request) return;
    setMode(request.id === null ? "edit" : request.mode);
    if (request.id === null) {
      const fresh = emptyDraft();
      if (lockedBranchId) fresh.branch_id = lockedBranchId;
      setDraft(fresh);
    } else {
      setDraft(null);
    }
    setDirty(false);
    setFerrs({});
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [request, lockedBranchId]);

  useEffect(() => {
    if (visible) return;
    const t = setTimeout(() => onClose(), 200);
    return () => clearTimeout(t);
  }, [visible, onClose]);

  useEffect(() => {
    if (!row || !voucherId) return;
    setDraft(draftFromRow(row));
    setDirty(false);
  }, [row, voucherId]);

  // Staff: receipt / payment vouchers always post at their assigned shop.
  useEffect(() => {
    if (!isBranchLocked || !lockedBranchId || !draft || !isNew) return;
    if (draft.branch_id === lockedBranchId) return;
    setDraft((d) => (d ? { ...d, branch_id: lockedBranchId } : d));
  }, [isBranchLocked, lockedBranchId, isNew, draft?.branch_id]);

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

  const branchOptions = useMemo(() => {
    const opts = (branches ?? []).map((b) => ({
      value: b.id,
      label: branchLabel(b),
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

  const grandTotal = useMemo(
    () =>
      (draft?.items ?? []).reduce(
        (s, it) => s + (parseAmountInput(it.amountText) ?? 0),
        0,
      ),
    [draft?.items],
  );

  const patch = (p: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...p } : d));
    setDirty(true);
  };

  const patchItem = (idx: number, p: Partial<ItemDraft>) => {
    setDraft((d) =>
      d
        ? {
            ...d,
            items: d.items.map((it, i) => (i === idx ? { ...it, ...p } : it)),
          }
        : d,
    );
    setDirty(true);
  };

  const requestClose = () => {
    if (editable && dirty) {
      setConfirmDiscard(true);
    } else {
      setVisible(false);
    }
  };

  const save = async () => {
    if (!draft) return;

    // ---- strict field validation (mirrors the backend 422 rules) ----
    const errors: Record<string, string> = {};
    if (!draft.branch_id) errors.branch = trField("ဆိုင်အမှတ် is required.");
    if (!draft.voucher_date) errors.voucher_date = trField("ရက်စွဲ is required.");
    if (!draft.party_name.trim())
      errors.party = trField(`${partyLabel} is required.`);
    draft.items.forEach((it, i) => {
      if ((parseAmountInput(it.amountText) ?? 0) <= 0)
        errors[`i${i}.amount`] = trField(`${amountCol} must be greater than zero.`);
      if (!it.coa_id?.trim())
        errors[`i${i}.coa`] = trField("Account ID is required.");
      if (it.paid_type === "Bank") {
        const bankErr = trField(
          "Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank",
        );
        if (!it.bank_code?.trim()) errors[`i${i}.bank_code`] = bankErr;
        if (!it.bank_name?.trim()) errors[`i${i}.bank_name`] = bankErr;
        if (!it.holder_name?.trim()) errors[`i${i}.holder`] = bankErr;
        if (!it.bank_account?.trim()) errors[`i${i}.bank_account`] = bankErr;
      }
    });
    if (Object.keys(errors).length) {
      setFerrs(errors);
      scrollToFirstError(errors);
      return;
    }
    setFerrs({});

    const items: FaSrVoucherItemInput[] = draft.items
      .map((it) => ({
        descriptions: it.descriptions || null,
        reference_code: it.reference_code || null,
        amount: parseAmountInput(it.amountText) ?? 0,
        coa_id: it.coa_id || null,
        coa_name: it.coa_name || null,
        paid_type: it.paid_type,
        bank_code: it.paid_type === "Bank" ? it.bank_code || null : null,
        bank_name: it.paid_type === "Bank" ? it.bank_name || null : null,
        holder_name: it.paid_type === "Bank" ? it.holder_name || null : null,
        bank_account: it.paid_type === "Bank" ? it.bank_account || null : null,
        remark: it.remark || null,
      }))
      .filter((it) => it.amount > 0 || it.descriptions);

    if (!items.some((it) => it.amount > 0)) {
      toast.error(trField("Add at least one line with an amount greater than zero"));
      return;
    }

    const input: FaSrVoucherInput = {
      book_type:
        BOOK_OPTIONS.find((o) => o.value === draft.book_target)?.label ??
        draft.book_target,
      branch_id: draft.branch_id,
      voucher_date: draft.voucher_date,
      party_name: draft.party_name || null,
      cashier_name: draft.cashier_name || null,
      account_by: draft.account_by || null,
      approving_authority: draft.approving_authority || null,
      items,
    };

    const ok = voucherId
      ? await updateVoucher(voucherId, input)
      : await createVoucher(input);
    if (!ok) return;
    setDirty(false);
    if (voucherId) {
      setMode("view");
    } else {
      setVisible(false);
    }
    onSaved();
  };

  const moduleName = isReceipt ? "Receipt Voucher" : "Payment Voucher";
  const partyLabel = isReceipt ? "ငွေသွင်းသူအမည်" : "ငွေထုတ်သူအမည်";
  const amountCol = isReceipt ? "Receipt Amount" : "Payment Amount";
  const loadingRow = !isNew && (initialLoading || !draft);
  const title = isNew
    ? `+ New ${moduleName}`
    : `${editable ? trField("Edit") : trField("View")} — ${row?.voucher_no ?? ""}`;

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
              {moduleName}
            </p>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isNew && !editable && row ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => printVoucher(kind, row)}
                >
                  <Printer className="mr-1.5 h-3.5 w-3.5" />
                  {trField("Print Voucher")}
                </Button>
                {staffCanEdit ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setMode("edit")}
                  >
                    <Pencil className="mr-1.5 h-3.5 w-3.5" />
                    {trField("Edit")}
                  </Button>
                ) : null}
              </>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={requestClose}
            >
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
              {/* Header fields */}
              <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 bg-card/40 p-4 sm:grid-cols-4">
                <Field label={trField("Book Type")} required>
                  {editable ? (
                    <SegmentedPillToggle
                      variant="wide"
                      value={draft.book_target}
                      onChange={(v) =>
                        patch({ book_target: v as FaSrLedgerBookType })
                      }
                      options={BOOK_OPTIONS.map((o) => ({
                        value: o.value,
                        label: trField(o.label),
                      }))}
                    />
                  ) : (
                    <ReadOnly
                      value={
                        BOOK_OPTIONS.find((o) => o.value === draft.book_target)
                          ?.label
                      }
                    />
                  )}
                </Field>
                <Field label={trField("ဆိုင်အမှတ်")} required errKey="branch" error={ferr("branch")}>
                  {editable && !isBranchLocked ? (
                    <SearchableSelect
                      value={draft.branch_id ?? ""}
                      onChange={(v) => patch({ branch_id: v || null })}
                      options={branchOptions}
                      placeholder={trField("Select branch")}
                      searchThreshold={6}
                      triggerClassName={ferr("branch") ? "border-rose-500" : undefined}
                    />
                  ) : (
                    <ReadOnly
                      value={
                        row?.branch_label ||
                        (branchOptions.find((b) => b.value === draft.branch_id)
                          ?.label as string) ||
                        lockedBranchLabel ||
                        draft.branch_id
                      }
                    />
                  )}
                </Field>
                <Field label={trField("ရက်စွဲ")} required errKey="voucher_date" error={ferr("voucher_date")}>
                  {editable ? (
                    <Input
                      type="date"
                      className={cn(inputCls, ferr("voucher_date") && errCls)}
                      value={draft.voucher_date}
                      onChange={(e) => patch({ voucher_date: e.target.value })}
                    />
                  ) : (
                    <ReadOnly value={draft.voucher_date} />
                  )}
                </Field>
                <Field label={trField("ပြေစာအမှတ်")}>
                  <ReadOnly
                    value={isNew ? trField("(auto-generated)") : row?.voucher_no}
                  />
                </Field>
                <Field label={partyLabel} className="col-span-2" required errKey="party" error={ferr("party")}>
                  {editable ? (
                    <Input
                      className={cn(inputCls, ferr("party") && errCls)}
                      value={draft.party_name}
                      onChange={(e) => patch({ party_name: e.target.value })}
                      placeholder={partyLabel}
                    />
                  ) : (
                    <ReadOnly value={draft.party_name} />
                  )}
                </Field>
                <Field label={trField("Cashier")}>
                  {editable ? (
                    <Input
                      className={inputCls}
                      value={draft.cashier_name}
                      onChange={(e) => patch({ cashier_name: e.target.value })}
                    />
                  ) : (
                    <ReadOnly value={draft.cashier_name} />
                  )}
                </Field>
                <Field label={trField("Account By")}>
                  {editable ? (
                    <Input
                      className={inputCls}
                      value={draft.account_by}
                      onChange={(e) => patch({ account_by: e.target.value })}
                    />
                  ) : (
                    <ReadOnly value={draft.account_by} />
                  )}
                </Field>
                <Field label={trField("Approving / Authority")}>
                  {editable ? (
                    <Input
                      className={inputCls}
                      value={draft.approving_authority}
                      onChange={(e) =>
                        patch({ approving_authority: e.target.value })
                      }
                    />
                  ) : (
                    <ReadOnly value={draft.approving_authority} />
                  )}
                </Field>
              </div>

              {/* Line items */}
              {editable ? (
                <div className="space-y-3 rounded-lg border border-border/70 bg-card/40 p-4">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-medium text-foreground">
                      {trField("Line Items")}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() =>
                        patch({ items: [...draft.items, emptyItem()] })
                      }
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      {trField("Add Line")}
                    </Button>
                  </div>
                  {draft.items.map((it, idx) => (
                    <div
                      key={idx}
                      className="space-y-2 rounded-md border border-border/60 bg-background/60 p-3"
                    >
                      <div className="grid grid-cols-12 items-end gap-2">
                        <div className="col-span-1 pb-1 text-center text-xs text-muted-foreground">
                          {idx + 1}
                        </div>
                        <Field label={trField("Descriptions")} className="col-span-3">
                          <Input
                            className={cn(inputCls, ferr(`i${idx}.desc`) && errCls)}
                            value={it.descriptions ?? ""}
                            onChange={(e) =>
                              patchItem(idx, { descriptions: e.target.value })
                            }
                          />
                        </Field>
                        <Field
                          label={trField("Product Code / Reference")}
                          className="col-span-2"
                        >
                          <Input
                            className={inputCls}
                            value={it.reference_code ?? ""}
                            onChange={(e) =>
                              patchItem(idx, { reference_code: e.target.value })
                            }
                          />
                        </Field>
                        <Field label={amountCol} className="col-span-2" required errKey={`i${idx}.amount`} error={ferr(`i${idx}.amount`)}>
                          <DecimalTextInput
                            className={cn(inputCls, ferr(`i${idx}.amount`) && errCls)}
                            value={it.amountText}
                            onValue={(v) =>
                              patchItem(idx, { amountText: v })
                            }
                            placeholder="0"
                          />
                        </Field>
                        <Field label={trField("Paid Type")} className="col-span-3">
                          <SegmentedPillToggle
                            fill
                            value={it.paid_type}
                            onChange={(v) =>
                              patchItem(idx, {
                                paid_type: v as "Cash" | "Bank",
                              })
                            }
                            options={PAID_TYPE_OPTIONS.map((o) => ({
                              value: o.value,
                              label: trField(o.label),
                            }))}
                          />
                        </Field>
                        <div className="col-span-1 flex justify-end pb-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-rose-500"
                            disabled={draft.items.length <= 1}
                            onClick={() =>
                              patch({
                                items: draft.items.filter((_, i) => i !== idx),
                              })
                            }
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </div>
                      <div className="grid grid-cols-12 items-end gap-2">
                        <Field
                          label={trField("Account ID / Account Name")}
                          className="col-span-6"
                          required
                          errKey={`i${idx}.coa`}
                          error={ferr(`i${idx}.coa`)}
                        >
                          <SearchableSelect
                            triggerClassName={ferr(`i${idx}.coa`) ? "border-rose-500" : undefined}
                            value={it.coa_id ?? ""}
                            onChange={(v) => {
                              const coa = (coaRows ?? []).find(
                                (r) => r.account_id === v,
                              );
                              patchItem(idx, {
                                coa_id: v || "",
                                coa_name: coa?.account_name ?? "",
                              });
                            }}
                            options={coaOptions}
                            placeholder={trField("Select COA")}
                            searchThreshold={0}
                          />
                        </Field>
                        <Field label={trField("Remark")} className="col-span-6">
                          <Input
                            className={inputCls}
                            value={it.remark ?? ""}
                            onChange={(e) =>
                              patchItem(idx, { remark: e.target.value })
                            }
                          />
                        </Field>
                      </div>
                      {it.paid_type === "Bank" ? (
                        <div className="grid grid-cols-12 items-end gap-2">
                          <Field label={trField("Bank Code")} className="col-span-4" required errKey={`i${idx}.bank_code`} error={ferr(`i${idx}.bank_code`)}>
                            <SearchableSelect
                              triggerClassName={ferr(`i${idx}.bank_code`) ? "border-rose-500" : undefined}
                              value={it.bank_code ?? ""}
                              onChange={(v) => {
                                const b = (bankRows ?? []).find(
                                  (r) => r.bank_code === v,
                                );
                                patchItem(idx, {
                                  bank_code: v || "",
                                  bank_name: b?.bank_name ?? it.bank_name,
                                  holder_name:
                                    b?.holder_name ?? it.holder_name,
                                  bank_account:
                                    b?.account_no ?? it.bank_account,
                                });
                              }}
                              options={bankOptions}
                              placeholder={trField("Select bank")}
                              searchThreshold={6}
                            />
                          </Field>
                          <Field label={trField("Bank Name")} className="col-span-3" required errKey={`i${idx}.bank_name`} error={ferr(`i${idx}.bank_name`)}>
                            <Input
                              className={cn(inputCls, ferr(`i${idx}.bank_name`) && errCls)}
                              value={it.bank_name ?? ""}
                              onChange={(e) =>
                                patchItem(idx, { bank_name: e.target.value })
                              }
                            />
                          </Field>
                          <Field label={trField("Holder Name")} className="col-span-2" required errKey={`i${idx}.holder`} error={ferr(`i${idx}.holder`)}>
                            <Input
                              className={cn(inputCls, ferr(`i${idx}.holder`) && errCls)}
                              value={it.holder_name ?? ""}
                              onChange={(e) =>
                                patchItem(idx, { holder_name: e.target.value })
                              }
                            />
                          </Field>
                          <Field label={trField("Bank Account")} className="col-span-3" required errKey={`i${idx}.bank_account`} error={ferr(`i${idx}.bank_account`)}>
                            <Input
                              className={cn(inputCls, ferr(`i${idx}.bank_account`) && errCls)}
                              value={it.bank_account ?? ""}
                              onChange={(e) =>
                                patchItem(idx, { bank_account: e.target.value })
                              }
                            />
                          </Field>
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="overflow-x-auto rounded-lg border border-border/70">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10 text-center">{trField("No")}</TableHead>
                        <TableHead>{trField("Descriptions")}</TableHead>
                        <TableHead className="text-right">{trField(amountCol)}</TableHead>
                        <TableHead>{trField("Account ID")}</TableHead>
                        <TableHead>{trField("Account Name")}</TableHead>
                        <TableHead>{trField("Paid Type")}</TableHead>
                        <TableHead>{trField("Bank Code")}</TableHead>
                        <TableHead>{trField("Bank Name")}</TableHead>
                        <TableHead>{trField("Holder Name")}</TableHead>
                        <TableHead>{trField("Bank Account")}</TableHead>
                        <TableHead>{trField("Remark")}</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {(row?.items ?? []).map((it) => (
                        <TableRow key={it.id}>
                          <TableCell className="text-center">{it.line_no}</TableCell>
                          <TableCell>{it.descriptions}</TableCell>
                          <TableCell className="text-right tabular-nums">
                            {formatMoney(it.amount)}
                          </TableCell>
                          <TableCell>{it.coa_id}</TableCell>
                          <TableCell>{it.coa_name}</TableCell>
                          <TableCell>{it.paid_type}</TableCell>
                          <TableCell>{it.bank_code}</TableCell>
                          <TableCell>{it.bank_name}</TableCell>
                          <TableCell>{it.holder_name}</TableCell>
                          <TableCell>{it.bank_account}</TableCell>
                          <TableCell>{it.remark}</TableCell>
                        </TableRow>
                      ))}
                      <TableRow className="bg-muted/30 font-semibold">
                        <TableCell colSpan={2}>{trField("Grand Total Amount")}</TableCell>
                        <TableCell className="text-right tabular-nums">
                          {formatMoney(row?.grand_total_amount ?? 0)}
                        </TableCell>
                        <TableCell colSpan={8} />
                      </TableRow>
                    </TableBody>
                  </Table>
                </div>
              )}
            </>
          ) : null}
        </div>

        {/* Footer */}
        {editable && draft ? (
          <div className="shrink-0 flex items-center justify-between border-t border-border/80 px-5 py-3">
            <div className="text-sm text-muted-foreground">
              {trField("Grand Total Amount")}:{" "}
              <span className="font-semibold text-foreground">
                {formatMoney(grandTotal)} Ks
              </span>
            </div>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={requestClose}>
                {trField("Cancel")}
              </Button>
              <Button
                type="button"
                onClick={save}
                disabled={saving || !staffCanEdit}
              >
                {saving ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : null}
                {isNew ? trField("Create Voucher") : trField("Save Changes")}
              </Button>
            </div>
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
    </div>
  );
}
