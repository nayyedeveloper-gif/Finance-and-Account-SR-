"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrOpeningBalanceMutations,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrLedgerBookType,
  FaSrOpeningBalance,
  FaSrOpeningBalanceInput,
} from "@/modules/fa-sr/types";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecimalInput } from "@/modules/fa-sr/components/decimal-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import { Loader2, Pencil, X } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { StaffEditWindowNotice } from "@/modules/fa-sr/components/staff-edit-window-notice";

export type OpeningBalanceDrawerRequest = {
  /** null row = create a new opening balance */
  row: FaSrOpeningBalance | null;
  mode: "view" | "edit";
};

interface Props {
  request: OpeningBalanceDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";
const errCls = "border-rose-500 focus-visible:ring-rose-500/40";

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

const BOOK_OPTIONS = [
  { value: "cash_book", label: "Cash Book" },
  { value: "director_office_book", label: "Director Office Book" },
] as const;

export const bookLabel = (t: string | null | undefined) =>
  BOOK_OPTIONS.find((o) => o.value === t)?.label ?? t ?? "—";

type Draft = {
  book_type: FaSrLedgerBookType;
  entry_date: string;
  branch_id: string | null;
  descriptions: string;
  coa_id: string;
  coa_name: string;
  direction: "receipt" | "payment";
  amount: number | null;
  method: "Cash" | "Bank";
  bank_code: string;
  bank_name: string;
  holder_name: string;
  bank_account: string;
  for_cash_flow: boolean;
  remark: string;
};

const emptyDraft = (): Draft => ({
  book_type: "cash_book",
  entry_date: new Date().toISOString().slice(0, 10),
  branch_id: null,
  descriptions: "Opening Balance",
  coa_id: "",
  coa_name: "",
  direction: "receipt",
  amount: null,
  method: "Cash",
  bank_code: "",
  bank_name: "",
  holder_name: "",
  bank_account: "",
  for_cash_flow: true,
  remark: "",
});

const draftFromRow = (r: FaSrOpeningBalance): Draft => ({
  book_type: r.book_type ?? "cash_book",
  entry_date: r.entry_date ?? new Date().toISOString().slice(0, 10),
  branch_id: r.branch_id,
  descriptions: r.descriptions ?? "",
  coa_id: r.coa_id ?? "",
  coa_name: r.coa_name ?? "",
  direction: (r.payment_amount ?? 0) > 0 ? "payment" : "receipt",
  amount:
    (r.payment_amount ?? 0) > 0
      ? (r.payment_amount ?? null)
      : (r.receipt_amount ?? null),
  method: r.method === "Bank" ? "Bank" : "Cash",
  bank_code: r.bank_code ?? "",
  bank_name: r.bank_name ?? "",
  holder_name: r.holder_name ?? "",
  bank_account: r.bank_account ?? "",
  for_cash_flow: r.for_cash_flow ?? true,
  remark: r.remark ?? "",
});

const Field = ({
  label,
  children,
  error,
  className,
  required,
}: {
  label: string;
  children: React.ReactNode;
  error?: string;
  className?: string;
  required?: boolean;
}) => (
  <div className={className}>
    <label className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {label}
      {required ? <span className="ml-0.5 text-rose-500">*</span> : null}
    </label>
    {children}
    {error ? <p className="mt-1 text-[11px] text-rose-500">{error}</p> : null}
  </div>
);

export function OpeningBalanceDrawer({ request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [ferrs, setFerrs] = useState<Record<string, string>>({});
  const ferr = (k: string) => ferrs[k];

  const row = request?.row ?? null;
  const isNew = request !== null && row === null;
  const editable = mode === "edit";

  const { createEntry, updateEntry, loading: saving } =
    useFaSrOpeningBalanceMutations();
  const { data: branches } = useFaSrBranches();
  const { lockedBranchId, lockedBranchLabel, isBranchLocked } =
    useInventoryBranchScope();
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");
  const { canEdit: staffCanEdit } = useStaffEditWindow(
    isNew ? null : row?.created_at,
  );

  useEffect(() => {
    if (!request) return;
    setMode(request.row === null ? "edit" : request.mode);
    if (request.row === null) {
      const fresh = emptyDraft();
      if (lockedBranchId) fresh.branch_id = lockedBranchId;
      setDraft(fresh);
    } else {
      setDraft(draftFromRow(request.row));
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
    if (!isBranchLocked || !lockedBranchId || !draft || !isNew) return;
    if (draft.branch_id === lockedBranchId) return;
    setDraft((d) => (d ? { ...d, branch_id: lockedBranchId } : d));
  }, [isBranchLocked, lockedBranchId, isNew, draft?.branch_id]);

  const branchOptions = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? []).map((b) => ({
          value: b.id,
          label: branchLabel(b),
          searchKeywords: `${b.name} ${b.code ?? ""}`,
        })),
      [branches],
    ),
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

  const bankOptions = useMemo(
    () =>
      (bankRows ?? [])
        .filter((r) => r.bank_code)
        .map((r) => ({
          value: r.bank_code!,
          label: `${r.bank_code} — ${r.bank_name ?? ""}`,
          searchKeywords: `${r.bank_code} ${r.bank_name ?? ""} ${r.holder_name ?? ""}`,
        })),
    [bankRows],
  );

  const updateDraft = (patch: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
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

    const errors: Record<string, string> = {};
    if (!draft.entry_date) errors.date = "Date is required.";
    if (!draft.amount || draft.amount <= 0)
      errors.amount = "Amount must be greater than zero.";
    if (draft.method === "Bank") {
      if (!draft.bank_name.trim()) errors.bank = "Bank is required.";
    }
    if (Object.keys(errors).length) {
      setFerrs(errors);
      return;
    }
    setFerrs({});

    const isReceipt = draft.direction === "receipt";
    const input: FaSrOpeningBalanceInput = {
      book_type: draft.book_type,
      entry_date: draft.entry_date,
      branch_id: draft.branch_id,
      descriptions: draft.descriptions || null,
      coa_id: draft.coa_id || null,
      coa_name: draft.coa_name || null,
      method: draft.method,
      bank_code: draft.method === "Bank" ? draft.bank_code || null : null,
      bank_name: draft.method === "Bank" ? draft.bank_name || null : null,
      holder_name: draft.method === "Bank" ? draft.holder_name || null : null,
      bank_account:
        draft.method === "Bank" ? draft.bank_account || null : null,
      receipt_amount: isReceipt ? draft.amount : null,
      payment_amount: isReceipt ? null : draft.amount,
      for_cash_flow: draft.for_cash_flow,
      remark: draft.remark || null,
    };

    const ok = row
      ? await updateEntry(row.id, input)
      : await createEntry(input);
    if (!ok) return;
    setDirty(false);
    if (row) {
      setMode("view");
      onSaved();
    } else {
      setVisible(false);
      onSaved();
    }
  };

  const title = isNew
    ? "+ New Opening Balance"
    : `${editable ? "Edit" : "View"} — Opening Balance`;

  if (!rendered) return null;

  return createPortal(
    <div className="fixed inset-0 z-[80]">
      <div
        className={cn(
          "absolute inset-0 bg-black/40 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={requestClose}
      />
      <aside
        className={cn(
          "fixed inset-y-0 right-0 flex h-dvh max-h-dvh w-full max-w-xl flex-col overflow-hidden border-l border-border bg-background shadow-2xl transition-transform duration-200 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Opening Balance
            </p>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isNew && !editable && staffCanEdit ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setMode("edit")}
              >
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                Edit
              </Button>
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
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
          {!draft ? (
            <div className="flex h-40 items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : !editable ? (
            /* ------------------------- VIEW MODE ------------------------- */
            <>
              <StaffEditWindowNotice createdAt={row?.created_at} />
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-border/70 p-4 text-sm">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Book</p>
                  <p className="font-medium">{bookLabel(row?.book_type)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Branch</p>
                  <p className="font-medium">
                    {branches?.find((b) => b.id === row?.branch_id)
                      ? branchLabel(branches.find((b) => b.id === row?.branch_id)!)
                      : (row?.branch_name ?? "—")}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Date</p>
                  <p className="font-medium">{row?.entry_date ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Method</p>
                  <p className="font-medium">{row?.method ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Receipt</p>
                  <p className="font-medium text-emerald-600 dark:text-emerald-400">
                    {(row?.receipt_amount ?? 0) > 0
                      ? formatMoney(row!.receipt_amount)
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Payment</p>
                  <p className="font-medium text-rose-600 dark:text-rose-400">
                    {(row?.payment_amount ?? 0) > 0
                      ? formatMoney(row!.payment_amount)
                      : "—"}
                  </p>
                </div>
                <div className="col-span-2">
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Description</p>
                  <p className="font-medium">{row?.descriptions ?? "—"}</p>
                </div>
                {row?.coa_id || row?.coa_name ? (
                  <div className="col-span-2">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">COA</p>
                    <p className="font-medium">
                      {[row?.coa_id, row?.coa_name].filter(Boolean).join(" — ")}
                    </p>
                  </div>
                ) : null}
                {row?.method === "Bank" ? (
                  <div className="col-span-2 grid grid-cols-2 gap-x-6 gap-y-3">
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Bank Code</p>
                      <p className="font-medium">{row?.bank_code ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Bank Name</p>
                      <p className="font-medium">{row?.bank_name ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Holder Name</p>
                      <p className="font-medium">{row?.holder_name ?? "—"}</p>
                    </div>
                    <div>
                      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Bank Account</p>
                      <p className="font-medium">{row?.bank_account ?? "—"}</p>
                    </div>
                  </div>
                ) : null}
                {row?.remark ? (
                  <div className="col-span-2">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Remark</p>
                    <p className="font-medium">{row.remark}</p>
                  </div>
                ) : null}
              </div>
            </>
          ) : (
            /* ------------------------- EDIT MODE ------------------------- */
            <>
              {!isNew ? (
                <StaffEditWindowNotice createdAt={row?.created_at} />
              ) : null}
              <Field label="Book" required>
                <SegmentedPillToggle
                  variant="wide"
                  value={draft.book_type}
                  onChange={(v) =>
                    updateDraft({ book_type: v as FaSrLedgerBookType })
                  }
                  options={[...BOOK_OPTIONS]}
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Branch" error={ferr("branch")}>
                  {!isBranchLocked ? (
                    <SearchableSelect
                      value={draft.branch_id ?? ""}
                      onChange={(v) => updateDraft({ branch_id: v || null })}
                      options={branchOptions}
                      placeholder="— Select —"
                      searchThreshold={6}
                    />
                  ) : (
                    <div className="flex h-9 items-center text-sm font-medium">
                      {branchOptions.find((b) => b.value === draft.branch_id)
                        ?.label ??
                        lockedBranchLabel ??
                        "—"}
                    </div>
                  )}
                </Field>
                <Field label="Date" required error={ferr("date")}>
                  <Input
                    type="date"
                    className={cn(inputCls, ferr("date") && errCls)}
                    value={draft.entry_date}
                    onChange={(e) =>
                      updateDraft({ entry_date: e.target.value })
                    }
                  />
                </Field>
              </div>

              <Field label="Description">
                <Input
                  className={inputCls}
                  value={draft.descriptions}
                  onChange={(e) => updateDraft({ descriptions: e.target.value })}
                  placeholder="Opening Balance"
                />
              </Field>

              <Field label="COA">
                <SearchableSelect
                  value={draft.coa_id}
                  onChange={(v) => {
                    const c = (coaRows ?? []).find((r) => r.account_id === v);
                    updateDraft({
                      coa_id: v || "",
                      coa_name: c?.account_name ?? "",
                    });
                  }}
                  options={[{ value: "", label: "— None —" }, ...coaOptions]}
                  placeholder="— Select —"
                  searchThreshold={6}
                />
              </Field>

              <div className="grid grid-cols-2 gap-3">
                <Field label="Direction">
                  <SegmentedPillToggle
                    variant="wide"
                    value={draft.direction}
                    onChange={(v) =>
                      updateDraft({
                        direction: v as "receipt" | "payment",
                      })
                    }
                    options={[
                      { value: "receipt", label: "Receipt" },
                      { value: "payment", label: "Payment" },
                    ]}
                  />
                </Field>
                <Field label="Amount" required error={ferr("amount")}>
                  <DecimalInput
                    className={cn(inputCls, ferr("amount") && errCls)}
                    value={draft.amount}
                    onValue={(v) => updateDraft({ amount: v })}
                    placeholder="0.00"
                  />
                </Field>
              </div>

              <Field label="Method">
                <SegmentedPillToggle
                  variant="wide"
                  value={draft.method}
                  onChange={(v) =>
                    updateDraft({ method: v as "Cash" | "Bank" })
                  }
                  options={[
                    { value: "Cash", label: "Cash" },
                    { value: "Bank", label: "Bank" },
                  ]}
                />
              </Field>

              {draft.method === "Bank" ? (
                <div className="grid grid-cols-2 gap-3">
                  <Field
                    label="Bank"
                    required
                    error={ferr("bank")}
                    className="col-span-2"
                  >
                    <SearchableSelect
                      triggerClassName={ferr("bank") ? "border-rose-500" : undefined}
                      value={draft.bank_code}
                      onChange={(v) => {
                        const b = (bankRows ?? []).find(
                          (r) => r.bank_code === v,
                        );
                        updateDraft({
                          bank_code: v || "",
                          bank_name: b?.bank_name ?? draft.bank_name,
                          holder_name: b?.holder_name ?? draft.holder_name,
                          bank_account: b?.account_no ?? draft.bank_account,
                        });
                      }}
                      options={bankOptions}
                      placeholder="Select bank"
                      searchThreshold={6}
                    />
                  </Field>
                  <Field label="Bank Name">
                    <Input
                      className={inputCls}
                      value={draft.bank_name}
                      onChange={(e) => updateDraft({ bank_name: e.target.value })}
                    />
                  </Field>
                  <Field label="Holder Name">
                    <Input
                      className={inputCls}
                      value={draft.holder_name}
                      onChange={(e) =>
                        updateDraft({ holder_name: e.target.value })
                      }
                    />
                  </Field>
                  <Field label="Bank Account" className="col-span-2">
                    <Input
                      className={inputCls}
                      value={draft.bank_account}
                      onChange={(e) =>
                        updateDraft({ bank_account: e.target.value })
                      }
                    />
                  </Field>
                </div>
              ) : null}

              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="h-4 w-4 rounded border-input accent-primary"
                  checked={draft.for_cash_flow}
                  onChange={(e) =>
                    updateDraft({ for_cash_flow: e.target.checked })
                  }
                />
                For Cash Flow
              </label>

              <Field label="Remark">
                <Input
                  className={inputCls}
                  value={draft.remark}
                  onChange={(e) => updateDraft({ remark: e.target.value })}
                  placeholder="Optional"
                />
              </Field>
            </>
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 flex items-center justify-end gap-2 border-t border-border/80 px-5 py-3">
          <Button variant="outline" size="sm" onClick={requestClose}>
            {editable ? "Cancel" : "Close"}
          </Button>
          {editable ? (
            <Button size="sm" onClick={save} disabled={saving}>
              {saving ? (
                <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
              ) : null}
              {isNew ? "Save" : "Save Changes"}
            </Button>
          ) : null}
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        description="You have unsaved changes. Close without saving?"
        confirmText="Discard"
        cancelText="Keep editing"
        variant="destructive"
        onConfirm={() => {
          setConfirmDiscard(false);
          setDirty(false);
          setVisible(false);
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </div>,
    document.body,
  );
}
