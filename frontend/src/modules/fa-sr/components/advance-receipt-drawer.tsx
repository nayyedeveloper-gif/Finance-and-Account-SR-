"use client";

import { useEffect, useMemo, useState } from "react";
import {
  fetchFaSrReceiptVrPreview,
  useFaSrAccountingMasters,
  useFaSrAdvancePaymentMutations,
  useFaSrAdvancePayments,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrAdvancePayment,
  FaSrAdvanceReceiptInput,
  FaSrAdvanceReceiptLineInput,
} from "@/modules/fa-sr/types";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import {
  formatMoney,
  parseAmountInput,
} from "@/modules/fa-sr/components/sales-invoice-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type AdvanceReceiptDrawerRequest = {
  /** null → "+ New Advance Receipt" — the user picks an unsettled
   *  Advance Payment Vr inside the drawer. */
  advance: FaSrAdvancePayment | null;
};

interface Props {
  request: AdvanceReceiptDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const PAID_TYPE_OPTIONS = [
  { value: "Cash", label: "Cash" },
  { value: "Bank", label: "Bank" },
];

type LineDraft = Omit<FaSrAdvanceReceiptLineInput, "amount"> & { amountText: string };

type Draft = {
  receipt_date: string;
  receipt_vr: string;
  name: string;
  cashier_name: string;
  account_by: string;
  approving_authority: string;
  lines: LineDraft[];
};

const Field = ({
  label,
  children,
  error,
  className,
}: {
  label: string;
  children: React.ReactNode;
  error?: string;
  className?: string;
}) => (
  <div className={className}>
    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {label}
    </label>
    {children}
    {error ? <p className="mt-1 text-[11px] text-rose-500">{error}</p> : null}
  </div>
);

const emptyLineDraft = (ref: string): Omit<FaSrAdvanceReceiptLineInput, "amount"> & { amountText: string } => ({
  descriptions: ref ? `Settlement — ${ref}` : "",
  reference: ref,
  amountText: "",
  coa_id: "1609",
  coa_name: "Advance Payment",
  paid_type: "Cash",
  bank_code: "",
  bank_name: "",
  holder_name: "",
  bank_account: "",
  remark: "",
});

export function AdvanceReceiptDrawer({ request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  // `advance` — pre-selected from the workbench row, or picked inside
  // the drawer when opened via "+ New Advance Receipt".
  const [advance, setAdvance] = useState<FaSrAdvancePayment | null>(null);
  const needsAdvancePick = request !== null && request.advance === null;
  const [visible, setVisible] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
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

  const { settleAdvance, loading: saving } = useFaSrAdvancePaymentMutations();
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");
  // Unsettled advances for the "+ New Advance Receipt" picker.
  const { data: openAdvances } = useFaSrAdvancePayments(
    { status: "unsettled" },
    needsAdvancePick,
  );
  const advanceOptions = useMemo(
    () =>
      (openAdvances ?? [])
        .filter((a) => a.balance > 0.005)
        .map((a) => ({
          value: a.id,
          label: `${a.advance_vr} — ${a.name ?? ""} (${formatMoney(a.balance)})`,
          searchKeywords: `${a.advance_vr} ${a.name ?? ""}`,
        })),
    [openAdvances],
  );

  useEffect(() => {
    if (!request) return;
    const a = request.advance;
    setAdvance(a);
    setFerrs({});
    setDraft({
      receipt_date: new Date().toISOString().slice(0, 10),
      receipt_vr: "",
      name: a?.name ?? "",
      cashier_name: a?.cashier_name ?? "",
      account_by: a?.account_by ?? "",
      approving_authority: a?.approving_authority ?? "",
      lines: [
        {
          ...emptyLineDraft(a?.advance_vr ?? ""),
          amountText: a && a.balance > 0 ? String(a.balance) : "",
        },
      ],
    });
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [request]);

  /** Selecting an unsettled advance auto-fills depositor, reference and
   *  the remaining balance. */
  const pickAdvance = (id: string) => {
    const a = (openAdvances ?? []).find((x) => x.id === id) ?? null;
    setAdvance(a);
    setDraft((d) =>
      d
        ? {
            ...d,
            name: a?.name ?? "",
            cashier_name: a?.cashier_name ?? d.cashier_name,
            account_by: a?.account_by ?? d.account_by,
            approving_authority: a?.approving_authority ?? d.approving_authority,
            lines: d.lines.map((l, i) =>
              i === 0
                ? {
                    ...l,
                    reference: a?.advance_vr ?? l.reference,
                    descriptions:
                      l.descriptions && !l.descriptions.startsWith("Settlement —")
                        ? l.descriptions
                        : `Settlement — ${a?.advance_vr ?? ""}`,
                    amountText: a && a.balance > 0 ? String(a.balance) : l.amountText,
                  }
                : { ...l, reference: a?.advance_vr ?? l.reference },
            ),
          }
        : d,
    );
  };

  useEffect(() => {
    if (visible) return;
    const t = setTimeout(() => onClose(), 200);
    return () => clearTimeout(t);
  }, [visible, onClose]);

  // Advance Receipt Vr preview — PV-ADVC/ADVD-REC S{n} DDMMYYYYNNN.
  useEffect(() => {
    if (!advance || !visible || !draft) return;
    let cancelled = false;
    fetchFaSrReceiptVrPreview(advance.id, draft.receipt_date)
      .then((vr) => {
        if (!cancelled) {
          setDraft((d) => (d ? { ...d, receipt_vr: vr } : d));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [advance?.id, visible, draft?.receipt_date]);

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

  const balance = advance?.balance ?? 0;
  const grandTotal = useMemo(
    () =>
      (draft?.lines ?? []).reduce(
        (s, l) => s + (parseAmountInput(l.amountText) ?? 0),
        0,
      ),
    [draft?.lines],
  );
  const overBalance = grandTotal - balance > 0.005;

  const updateDraft = (patch: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
  };

  const updateLine = (i: number, patch: Partial<LineDraft>) => {
    setDraft((d) =>
      d
        ? {
            ...d,
            lines: d.lines.map((l, li) => (li === i ? { ...l, ...patch } : l)),
          }
        : d,
    );
  };

  const save = async () => {
    if (!draft) return;

    const errors: Record<string, string> = {};
    if (!advance) errors.advance = "Advance Payment Vr is required.";
    if (!draft.receipt_date) errors.date = "ရက်စွဲ is required.";
    if (!draft.name.trim()) errors.name = "ငွေသွင်းသူအမည် is required.";
    draft.lines.forEach((l, i) => {
      if ((parseAmountInput(l.amountText) ?? 0) <= 0)
        errors[`l${i}.amount`] = "Advance Receipt Amount must be greater than zero.";
      if (l.paid_type === "Bank") {
        const bankErr =
          "Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank.";
        if (!l.bank_code?.trim()) errors[`l${i}.bank_code`] = bankErr;
        if (!l.bank_name?.trim()) errors[`l${i}.bank_name`] = bankErr;
        if (!l.holder_name?.trim()) errors[`l${i}.holder`] = bankErr;
        if (!l.bank_account?.trim()) errors[`l${i}.bank_account`] = bankErr;
      }
    });
    if (overBalance)
      errors.lines = `Total Advance Receipt Amount cannot exceed Advance Payment Balance (${formatMoney(balance)}).`;
    if (Object.keys(errors).length || !advance) {
      setFerrs(errors);
      scrollToFirstError(errors);
      return;
    }
    setFerrs({});

    const input: FaSrAdvanceReceiptInput = {
      receipt_date: draft.receipt_date,
      receipt_vr: draft.receipt_vr || null,
      name: draft.name,
      cashier_name: draft.cashier_name || null,
      account_by: draft.account_by || null,
      approving_authority: draft.approving_authority || null,
      lines: draft.lines.map((l) => ({
        descriptions: l.descriptions || null,
        reference: l.reference || advance.advance_vr,
        amount: parseAmountInput(l.amountText) ?? 0,
        coa_id: l.coa_id || null,
        coa_name: l.coa_name || null,
        paid_type: l.paid_type,
        bank_code: l.paid_type === "Bank" ? l.bank_code || null : null,
        bank_name: l.paid_type === "Bank" ? l.bank_name || null : null,
        holder_name: l.paid_type === "Bank" ? l.holder_name || null : null,
        bank_account: l.paid_type === "Bank" ? l.bank_account || null : null,
        remark: l.remark || null,
      })),
    };

    const ok = await settleAdvance(advance.id, input);
    if (!ok) return;
    setVisible(false);
    onSaved();
  };

  if (!rendered) return null;

  return (
    <div className="fixed inset-0 z-50">
      <div
        className={cn(
          "absolute inset-0 bg-black/40 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={() => setVisible(false)}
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
              Advance Receipt Vr
            </p>
            <h2 className="text-lg font-semibold text-foreground">
              {advance ? `+ Settle / Receive — ${advance.advance_vr}` : "+ New Advance Receipt"}
            </h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={() => setVisible(false)}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        {/* Body */}
        <div className="flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {!draft ? null : (
            <>
              {/* Advance Payment Vr picker (opened via "+ New Advance Receipt") */}
              {needsAdvancePick ? (
                <Field label="Advance Payment Vr" error={ferr("advance")}>
                  <div data-ferr="advance">
                    <SearchableSelect
                      value={advance?.id ?? ""}
                      onChange={pickAdvance}
                      options={advanceOptions}
                      placeholder="Select an unsettled Advance Payment Vr"
                      searchThreshold={4}
                    />
                  </div>
                </Field>
              ) : null}

              {/* Parent context */}
              {advance ? (
                <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-border/70 bg-muted/30 p-4 text-sm sm:grid-cols-4">
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Advance Payment Vr</p>
                    <p className="font-mono font-medium">{advance.advance_vr}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Book Type</p>
                    <p className="font-medium">{advance.book_type}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Advance Payment Amount</p>
                    <p className="font-medium">{formatMoney(advance.advance_amount)}</p>
                  </div>
                  <div>
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Advance Payment Balance</p>
                    <p className="font-semibold text-rose-600 dark:text-rose-400">{formatMoney(balance)}</p>
                  </div>
                </div>
              ) : null}

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Field label="ပြေစာအမှတ်">
                  <Input
                    className={cn(inputCls, "font-mono")}
                    value={draft.receipt_vr}
                    onChange={(e) => updateDraft({ receipt_vr: e.target.value })}
                    placeholder="auto"
                  />
                </Field>
                <Field label="ရက်စွဲ (Claim Date)" error={ferr("date")}>
                  <Input
                    data-ferr="date"
                    type="date"
                    className={cn(inputCls, ferr("date") && errCls)}
                    value={draft.receipt_date}
                    onChange={(e) => updateDraft({ receipt_date: e.target.value })}
                  />
                </Field>
                <Field label="ငွေသွင်းသူအမည်" error={ferr("name")} className="col-span-2">
                  <Input
                    data-ferr="name"
                    className={cn(inputCls, ferr("name") && errCls)}
                    value={draft.name}
                    onChange={(e) => updateDraft({ name: e.target.value })}
                  />
                </Field>
              </div>

              {/* Receipt lines */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Advance Receipt Vr Lines
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() =>
                      setDraft((d) =>
                        d
                          ? {
                              ...d,
                              lines: [
                                ...d.lines,
                                {
                                  descriptions: "",
                                  reference: advance?.advance_vr ?? "",
                                  amountText: "",
                                  coa_id: "1609",
                                  coa_name: "Advance Payment",
                                  paid_type: "Cash",
                                  bank_code: "",
                                  bank_name: "",
                                  holder_name: "",
                                  bank_account: "",
                                  remark: "",
                                },
                              ],
                            }
                          : d,
                      )
                    }
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add line
                  </Button>
                </div>
                {ferr("lines") ? (
                  <p className="text-[11px] text-rose-500">{ferr("lines")}</p>
                ) : null}

                {draft.lines.map((l, i) => (
                  <div key={i} className="relative rounded-lg border border-border/70 p-3">
                    <div className="absolute -left-px top-3 rounded-r bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      {i + 1}
                    </div>
                    <button
                      type="button"
                      className="absolute right-2 top-2 rounded p-1 text-muted-foreground/60 transition-colors hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-30"
                      disabled={draft.lines.length <= 1}
                      title="Remove line"
                      onClick={() =>
                        setDraft((d) =>
                          d ? { ...d, lines: d.lines.filter((_, li) => li !== i) } : d,
                        )
                      }
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>

                    <div className="grid grid-cols-12 gap-2 pl-8">
                      <Field label="Descriptions" className="col-span-8 sm:col-span-4">
                        <Input
                          className={inputCls}
                          value={l.descriptions ?? ""}
                          onChange={(e) => updateLine(i, { descriptions: e.target.value })}
                        />
                      </Field>
                      <Field label="Reference" className="col-span-4 sm:col-span-3">
                        <Input
                          className={cn(inputCls, "font-mono")}
                          value={l.reference ?? ""}
                          onChange={(e) => updateLine(i, { reference: e.target.value })}
                        />
                      </Field>
                      <Field label="Advance Receipt Amount" error={ferr(`l${i}.amount`)} className="col-span-6 sm:col-span-3">
                        <Input
                          data-ferr={`l${i}.amount`}
                          className={cn(inputCls, "w-full text-right", ferr(`l${i}.amount`) && errCls)}
                          inputMode="decimal"
                          placeholder="0"
                          value={l.amountText}
                          onChange={(e) => {
                            let text = e.target.value;
                            // Real-time clamp: a single Cash line may not
                            // exceed the remaining Advance Payment Balance.
                            const otherTotal = draft.lines.reduce(
                              (s, x, xi) => xi === i ? s : s + (parseAmountInput(x.amountText) ?? 0),
                              0,
                            );
                            const v = parseAmountInput(text);
                            if (v !== null && v + otherTotal > balance && balance - otherTotal >= 0) {
                              text = String(Math.max(balance - otherTotal, 0));
                            }
                            updateLine(i, { amountText: text });
                          }}
                        />
                      </Field>
                      <Field label="Paid Type" className="col-span-6 sm:col-span-2">
                        <SegmentedPillToggle
                          variant="wide"
                          options={PAID_TYPE_OPTIONS}
                          value={l.paid_type}
                          onChange={(v) => updateLine(i, { paid_type: v as "Cash" | "Bank" })}
                        />
                      </Field>
                      <Field label="Account" className="col-span-6 sm:col-span-4">
                        <SearchableSelect
                          value={l.coa_id ?? ""}
                          onChange={(v) => {
                            const acc = (coaRows ?? []).find((r) => r.account_id === v);
                            updateLine(i, {
                              coa_id: v,
                              coa_name: acc?.account_name ?? l.coa_name,
                            });
                          }}
                          options={coaOptions}
                          placeholder="1609 — Advance Payment"
                          searchThreshold={6}
                        />
                      </Field>
                      <Field label="Remark" className="col-span-6 sm:col-span-4">
                        <Input
                          className={inputCls}
                          value={l.remark ?? ""}
                          onChange={(e) => updateLine(i, { remark: e.target.value })}
                        />
                      </Field>
                      {l.paid_type === "Bank" ? (
                        <>
                          <Field label="Bank Code" error={ferr(`l${i}.bank_code`)} className="col-span-6 sm:col-span-3">
                            <div data-ferr={`l${i}.bank_code`}>
                              <SearchableSelect
                                value={l.bank_code ?? ""}
                                onChange={(v) => {
                                  const bank = (bankRows ?? []).find((r) => r.bank_code === v);
                                  updateLine(i, {
                                    bank_code: v,
                                    bank_name: bank?.bank_name ?? l.bank_name,
                                    holder_name: bank?.holder_name ?? l.holder_name,
                                    bank_account: bank?.account_no ?? l.bank_account,
                                  });
                                }}
                                options={bankOptions}
                                placeholder="Bank Code"
                                searchThreshold={6}
                              />
                            </div>
                          </Field>
                          <Field label="Bank Name" error={ferr(`l${i}.bank_name`)} className="col-span-6 sm:col-span-3">
                            <Input
                              data-ferr={`l${i}.bank_name`}
                              className={cn(inputCls, ferr(`l${i}.bank_name`) && errCls)}
                              value={l.bank_name ?? ""}
                              onChange={(e) => updateLine(i, { bank_name: e.target.value })}
                            />
                          </Field>
                          <Field label="Holder Name" error={ferr(`l${i}.holder`)} className="col-span-6 sm:col-span-3">
                            <Input
                              data-ferr={`l${i}.holder`}
                              className={cn(inputCls, ferr(`l${i}.holder`) && errCls)}
                              value={l.holder_name ?? ""}
                              onChange={(e) => updateLine(i, { holder_name: e.target.value })}
                            />
                          </Field>
                          <Field label="Bank Account" error={ferr(`l${i}.bank_account`)} className="col-span-6 sm:col-span-3">
                            <Input
                              data-ferr={`l${i}.bank_account`}
                              className={cn(inputCls, ferr(`l${i}.bank_account`) && errCls)}
                              value={l.bank_account ?? ""}
                              onChange={(e) => updateLine(i, { bank_account: e.target.value })}
                            />
                          </Field>
                        </>
                      ) : null}
                    </div>
                  </div>
                ))}

                <div
                  className={cn(
                    "flex flex-wrap items-center justify-end gap-x-6 gap-y-1 rounded-lg border px-4 py-2.5 text-sm",
                    overBalance
                      ? "border-rose-500/40 bg-rose-500/5"
                      : "border-emerald-500/40 bg-emerald-500/5",
                  )}
                >
                  <span className="text-muted-foreground">
                    Grand Total Amount:{" "}
                    <b className="text-emerald-600 dark:text-emerald-400">
                      {formatMoney(grandTotal)}
                    </b>
                  </span>
                  <span className="text-muted-foreground">
                    Balance after:{" "}
                    <b
                      className={cn(
                        overBalance
                          ? "text-rose-600 dark:text-rose-400"
                          : "text-foreground",
                      )}
                    >
                      {formatMoney(Math.round((balance - grandTotal) * 100) / 100)}
                    </b>
                  </span>
                </div>
              </div>

              {/* Signature fields */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <Field label="Cashier">
                  <Input
                    className={inputCls}
                    value={draft.cashier_name}
                    onChange={(e) => updateDraft({ cashier_name: e.target.value })}
                  />
                </Field>
                <Field label="Account By">
                  <Input
                    className={inputCls}
                    value={draft.account_by}
                    onChange={(e) => updateDraft({ account_by: e.target.value })}
                  />
                </Field>
                <Field label="Approving / Authority">
                  <Input
                    className={inputCls}
                    value={draft.approving_authority}
                    onChange={(e) => updateDraft({ approving_authority: e.target.value })}
                  />
                </Field>
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        {draft ? (
          <div className="flex items-center justify-between border-t border-border/80 px-5 py-4">
            <p className="text-xs text-muted-foreground">
              {advance
                ? `Lines post as Receipts to ${advance.book_type}`
                : "Select an Advance Payment Vr to settle"}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={() => setVisible(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                disabled={saving || !advance || grandTotal <= 0 || overBalance}
                onClick={save}
              >
                {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                Post Advance Receipt Voucher
              </Button>
            </div>
          </div>
        ) : null}
      </aside>
    </div>
  );
}
