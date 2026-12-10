"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import {
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrLedgerMutations,
} from "@/modules/fa-sr/hooks";
import type { FaSrLedgerBookType } from "@/modules/fa-sr/types";
import { trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

export interface LedgerEntryDrawerRequest {
  bookType: FaSrLedgerBookType;
}

interface Props {
  request: LedgerEntryDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

interface Draft {
  entry_date: string;
  branch_id: string | null;
  voucher_no: string;
  product_code_ref: string;
  customer_name: string;
  account_id: string | null;
  account_name: string;
  payment_method: "Cash" | "Bank" | "Currency";
  bank_code: string | null;
  bank_name: string;
  holder_name: string;
  bank_account: string;
  income_amount: string;
  expense_amount: string;
  transaction_type: string;
  for_cash_flow: boolean;
  remark: string;
}

const today = () => new Date().toISOString().slice(0, 10);

const emptyDraft = (): Draft => ({
  entry_date: today(),
  branch_id: null,
  voucher_no: "",
  product_code_ref: "",
  customer_name: "",
  account_id: null,
  account_name: "",
  payment_method: "Cash",
  bank_code: null,
  bank_name: "",
  holder_name: "",
  bank_account: "",
  income_amount: "",
  expense_amount: "",
  transaction_type: "အရောင်း",
  for_cash_flow: false,
  remark: "",
});

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

export function LedgerEntryDrawer({ request, onClose, onSaved }: Props) {
  const [visible, setVisible] = useState(false);
  const [rendered, setRendered] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const { createEntry, loading } = useFaSrLedgerMutations();
  const { data: branches } = useFaSrBranches();
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");

  useEffect(() => {
    if (!request) return;
    setRendered(true);
    setDraft(emptyDraft());
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [request]);

  useEffect(() => {
    if (!visible && rendered) {
      const t = setTimeout(() => {
        setRendered(false);
        onClose();
      }, 200);
      return () => clearTimeout(t);
    }
  }, [visible, rendered, onClose]);

  const requestClose = () => setVisible(false);
  const patch = (p: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...p } : d));

  const branchOptions = useMemo(
    () =>
      (branches ?? []).map((b) => ({
        value: b.id,
        label: `${b.name}${b.code ? ` (${b.code})` : ""}`,
      })),
    [branches],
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

  const onCoaSelect = (accountId: string) => {
    const coa = (coaRows ?? []).find((r) => r.account_id === accountId);
    patch({ account_id: accountId || null, account_name: coa?.account_name ?? "" });
  };

  const onBankSelect = (bankCode: string) => {
    const bank = (bankRows ?? []).find((r) => r.bank_code === bankCode);
    patch({
      bank_code: bankCode || null,
      bank_name: bank?.bank_name ?? "",
      holder_name: bank?.holder_name ?? "",
      bank_account: bank?.account_no ?? "",
    });
  };

  const save = async () => {
    if (!draft || !request) return;
    const income = Number(draft.income_amount) || 0;
    const expense = Number(draft.expense_amount) || 0;
    if (!draft.entry_date) {
      toast.error(trField("Date is required"));
      return;
    }
    if (income === 0 && expense === 0) {
      toast.error(trField("Enter an income or expense amount"));
      return;
    }
    const ok = await createEntry({
      book_type: request.bookType,
      entry_date: draft.entry_date,
      branch_id: draft.branch_id,
      voucher_no: draft.voucher_no || null,
      product_code_ref: draft.product_code_ref || null,
      customer_name: draft.customer_name || null,
      account_id: draft.account_id,
      account_name: draft.account_name || null,
      payment_method: draft.payment_method,
      bank_code: draft.payment_method === "Bank" ? draft.bank_code : null,
      bank_name: draft.payment_method === "Bank" ? draft.bank_name || null : null,
      holder_name: draft.payment_method === "Bank" ? draft.holder_name || null : null,
      bank_account: draft.payment_method === "Bank" ? draft.bank_account || null : null,
      income_amount: income || null,
      expense_amount: expense || null,
      transaction_type: draft.transaction_type || null,
      for_cash_flow: draft.for_cash_flow,
      remark: draft.remark || null,
    });
    if (ok) {
      onSaved();
      requestClose();
    }
  };

  if (!rendered || !draft) return null;
  const isBank = draft.payment_method === "Bank";

  return (
    <div className="fixed inset-0 z-[80]">
      <div
        className={cn(
          "absolute inset-0 bg-black/45 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={requestClose}
      />
      <aside
        className={cn(
          "absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-background shadow-2xl transition-transform duration-200 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {request?.bookType === "director_office_book"
                ? "Director Office Book"
                : "Cash Book"}
            </p>
            <h2 className="text-lg font-semibold text-foreground">
              + {trField("New Entry")}
            </h2>
          </div>
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={requestClose}>
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="ရက်စွဲ *">
              <Input
                type="date"
                className={inputCls}
                value={draft.entry_date}
                onChange={(e) => patch({ entry_date: e.target.value })}
              />
            </Field>
            <Field label="ဆိုင်ခွဲအမှတ်">
              <SearchableSelect
                value={draft.branch_id ?? ""}
                onChange={(v) => patch({ branch_id: v || null })}
                options={branchOptions}
                placeholder="—"
              />
            </Field>
            <Field label="ပြေစာအမှတ်">
              <Input
                className={inputCls}
                value={draft.voucher_no}
                onChange={(e) => patch({ voucher_no: e.target.value })}
              />
            </Field>
            <Field label="ITEM CODE">
              <Input
                className={inputCls}
                value={draft.product_code_ref}
                onChange={(e) => patch({ product_code_ref: e.target.value })}
              />
            </Field>
            <div className="col-span-2">
              <Field label="ဝယ်ယူသူအမည်">
                <Input
                  className={inputCls}
                  value={draft.customer_name}
                  onChange={(e) => patch({ customer_name: e.target.value })}
                />
              </Field>
            </div>
            <Field label="Transaction Type">
              <SegmentedPillToggle
                variant="wide"
                value={draft.transaction_type}
                onChange={(v) => patch({ transaction_type: v })}
                options={[
                  { value: "အရောင်း", label: "အရောင်း" },
                  { value: "အဝယ်", label: "အဝယ်" },
                ]}
              />
            </Field>
            <Field label="Payment Method">
              <SegmentedPillToggle
                variant="wide"
                value={draft.payment_method}
                onChange={(v) => patch({ payment_method: v as Draft["payment_method"] })}
                options={[
                  { value: "Cash", label: "Cash" },
                  { value: "Bank", label: "Bank" },
                  { value: "Currency", label: "Currency" },
                ]}
              />
            </Field>
            <div className="col-span-2">
              <Field label="COA Account">
                <SearchableSelect
                  value={draft.account_id ?? ""}
                  onChange={onCoaSelect}
                  options={coaOptions}
                  placeholder="—"
                  searchThreshold={4}
                />
              </Field>
            </div>
            {isBank ? (
              <>
                <Field label="Bank Code">
                  <SearchableSelect
                    value={draft.bank_code ?? ""}
                    onChange={onBankSelect}
                    options={bankOptions}
                    placeholder="—"
                  />
                </Field>
                <Field label="Bank Name">
                  <Input className={inputCls} value={draft.bank_name} readOnly />
                </Field>
                <Field label="Holder Name">
                  <Input
                    className={inputCls}
                    value={draft.holder_name}
                    onChange={(e) => patch({ holder_name: e.target.value })}
                  />
                </Field>
                <Field label="Bank Account">
                  <Input
                    className={inputCls}
                    value={draft.bank_account}
                    onChange={(e) => patch({ bank_account: e.target.value })}
                  />
                </Field>
              </>
            ) : null}
            <Field label="Income">
              <Input
                className={cn(inputCls, "text-right tabular-nums")}
                inputMode="decimal"
                value={draft.income_amount}
                onChange={(e) =>
                  patch({ income_amount: e.target.value.replace(/[^\d.-]/g, "") })
                }
                placeholder="0"
              />
            </Field>
            <Field label="Expense">
              <Input
                className={cn(inputCls, "text-right tabular-nums")}
                inputMode="decimal"
                value={draft.expense_amount}
                onChange={(e) =>
                  patch({ expense_amount: e.target.value.replace(/[^\d.-]/g, "") })
                }
                placeholder="0"
              />
            </Field>
            <div className="col-span-2 flex items-center gap-2">
              <input
                id="le-cashflow"
                type="checkbox"
                className="h-4 w-4 accent-primary"
                checked={draft.for_cash_flow}
                onChange={(e) => patch({ for_cash_flow: e.target.checked })}
              />
              <Label htmlFor="le-cashflow" className="text-sm">
                {trField("For Cash Flow")}
              </Label>
            </div>
            <div className="col-span-2">
              <Field label="မှတ်ချက်">
                <Textarea
                  rows={2}
                  value={draft.remark}
                  onChange={(e) => patch({ remark: e.target.value })}
                />
              </Field>
            </div>
          </div>
        </div>

        <div className="border-t border-border/80 bg-card/60 px-5 py-3.5">
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={requestClose}>
              {trField("Cancel")}
            </Button>
            <Button type="button" onClick={save} disabled={loading}>
              {loading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {trField("Save Entry")}
            </Button>
          </div>
        </div>
      </aside>
    </div>
  );
}
