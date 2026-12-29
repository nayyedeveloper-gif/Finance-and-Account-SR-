"use client";

import { useEffect, useMemo, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { DecimalInput } from "@/modules/fa-sr/components/decimal-input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, Pencil } from "lucide-react";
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

export const sideLabel = (row: Pick<FaSrOpeningBalance, "receipt_amount" | "payment_amount">) =>
  (row.payment_amount ?? 0) > 0 ? "Payment" : "Receipt";

export const openingAmount = (row: Pick<FaSrOpeningBalance, "receipt_amount" | "payment_amount">) =>
  (row.payment_amount ?? 0) > 0 ? row.payment_amount : row.receipt_amount;

type Draft = {
  book_type: FaSrLedgerBookType;
  entry_date: string;
  branch_id: string | null;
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

export function OpeningBalanceDrawer({ request, onClose, onSaved }: Props) {
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [ferrs, setFerrs] = useState<Record<string, string>>({});
  const ferr = (k: string) => ferrs[k];

  const row = request?.row ?? null;
  const isNew = request !== null && row === null;
  const editable = mode === "edit";
  const open = request !== null;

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
  }, [request, lockedBranchId]);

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
          label: r.account_name?.trim()
            ? `${r.account_name} (${r.account_id})`
            : r.account_id!,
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
      return;
    }
    onClose();
  };

  const save = async () => {
    if (!draft) return;

    const errors: Record<string, string> = {};
    if (!draft.entry_date) errors.date = "Opening date is required.";
    if (!draft.amount || draft.amount <= 0)
      errors.amount = "Opening amount must be greater than zero.";
    if (draft.method === "Bank" && !draft.bank_name.trim()) {
      errors.bank = "Bank is required.";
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
      descriptions: draft.remark.trim() || "Opening Balance",
      coa_id: draft.coa_id || null,
      coa_name: draft.coa_name || null,
      method: draft.method,
      bank_code: draft.method === "Bank" ? draft.bank_code || null : null,
      bank_name: draft.method === "Bank" ? draft.bank_name || null : null,
      holder_name: draft.method === "Bank" ? draft.holder_name || null : null,
      bank_account:
        draft.method === "Bank" ? draft.bank_account || null : null,
      receipt_amount: isReceipt ? draft.amount : 0,
      payment_amount: isReceipt ? 0 : draft.amount,
      for_cash_flow: draft.for_cash_flow,
      remark: draft.remark || null,
    };

    const ok = row
      ? await updateEntry(row.id, input)
      : await createEntry(input);
    if (!ok) return;
    setDirty(false);
    onSaved();
    onClose();
  };

  const title = isNew
    ? "Add Opening Balance"
    : editable
      ? "Edit Opening Balance"
      : "Opening Balance";

  const accountLabel =
    [draft?.coa_name, draft?.coa_id].filter(Boolean).join(" — ") || "—";
  const branchName =
    branchOptions.find((b) => b.value === draft?.branch_id)?.label ??
    lockedBranchLabel ??
    "—";

  return (
    <>
      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) requestClose();
        }}
      >
        <DialogContent className="bg-background sm:max-w-md" showCloseButton>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>

          {!draft ? (
            <div className="flex h-32 items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : !editable ? (
            <div className="grid gap-3 py-1 text-sm">
              <StaffEditWindowNotice createdAt={row?.created_at} />
              <ViewRow label="Book Type" value={bookLabel(draft.book_type)} />
              <ViewRow label="Account Name" value={accountLabel} />
              <div className="grid grid-cols-2 gap-3">
                <ViewRow
                  label="Side"
                  value={draft.direction === "payment" ? "Payment" : "Receipt"}
                />
                <ViewRow label="Opening Date" value={draft.entry_date || "—"} />
              </div>
              <ViewRow
                label="Opening Amount"
                value={draft.amount ? `${formatMoney(draft.amount)} Ks` : "—"}
              />
              <ViewRow label="Remarks" value={draft.remark || "—"} />
              <ViewRow label="Branch" value={branchName} />
              <ViewRow label="Method" value={draft.method} />
              {draft.method === "Bank" ? (
                <ViewRow
                  label="Bank"
                  value={[draft.bank_code, draft.bank_name].filter(Boolean).join(" — ") || "—"}
                />
              ) : null}
            </div>
          ) : (
            <div className="grid gap-3 py-1">
              {!isNew ? <StaffEditWindowNotice createdAt={row?.created_at} /> : null}

              <div className="grid gap-1.5">
                <Label htmlFor="ob-book">Book Type *</Label>
                <NativeSelect
                  id="ob-book"
                  className="h-9"
                  value={draft.book_type}
                  onChange={(e) =>
                    updateDraft({ book_type: e.target.value as FaSrLedgerBookType })
                  }
                >
                  {BOOK_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="grid gap-1.5">
                <Label>Account Name</Label>
                <SearchableSelect
                  value={draft.coa_id}
                  onChange={(v) => {
                    const account = (coaRows ?? []).find((r) => r.account_id === v);
                    updateDraft({
                      coa_id: v || "",
                      coa_name: account?.account_name ?? "",
                    });
                  }}
                  options={[{ value: "", label: "Select Account" }, ...coaOptions]}
                  placeholder="Select Account"
                  searchThreshold={6}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label htmlFor="ob-side">Side *</Label>
                  <NativeSelect
                    id="ob-side"
                    className="h-9"
                    value={draft.direction}
                    onChange={(e) =>
                      updateDraft({
                        direction: e.target.value as "receipt" | "payment",
                      })
                    }
                  >
                    <option value="receipt">Receipt</option>
                    <option value="payment">Payment</option>
                  </NativeSelect>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ob-date">Opening Date *</Label>
                  <Input
                    id="ob-date"
                    type="date"
                    className={cn(inputCls, ferr("date") && errCls)}
                    value={draft.entry_date}
                    onChange={(e) => updateDraft({ entry_date: e.target.value })}
                  />
                  {ferr("date") ? (
                    <p className="text-[11px] text-rose-500">{ferr("date")}</p>
                  ) : null}
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="ob-amount">Opening Amount *</Label>
                <DecimalInput
                  className={cn(inputCls, ferr("amount") && errCls)}
                  value={draft.amount}
                  onValue={(v) => updateDraft({ amount: v })}
                  placeholder="0.00"
                />
                {ferr("amount") ? (
                  <p className="text-[11px] text-rose-500">{ferr("amount")}</p>
                ) : null}
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="ob-remark">Remarks</Label>
                <Input
                  id="ob-remark"
                  className={inputCls}
                  value={draft.remark}
                  onChange={(e) => updateDraft({ remark: e.target.value })}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="grid gap-1.5">
                  <Label>Branch</Label>
                  {!isBranchLocked ? (
                    <SearchableSelect
                      value={draft.branch_id ?? ""}
                      onChange={(v) => updateDraft({ branch_id: v || null })}
                      options={[{ value: "", label: "— Optional —" }, ...branchOptions]}
                      placeholder="Optional"
                      searchThreshold={6}
                    />
                  ) : (
                    <div className="flex h-9 items-center text-sm font-medium">
                      {branchName}
                    </div>
                  )}
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="ob-method">Method</Label>
                  <NativeSelect
                    id="ob-method"
                    className="h-9"
                    value={draft.method}
                    onChange={(e) =>
                      updateDraft({ method: e.target.value as "Cash" | "Bank" })
                    }
                  >
                    <option value="Cash">Cash</option>
                    <option value="Bank">Bank</option>
                  </NativeSelect>
                </div>
              </div>

              {draft.method === "Bank" ? (
                <div className="grid gap-1.5">
                  <Label>Bank *</Label>
                  <SearchableSelect
                    triggerClassName={ferr("bank") ? "border-rose-500" : undefined}
                    value={draft.bank_code}
                    onChange={(v) => {
                      const bank = (bankRows ?? []).find((r) => r.bank_code === v);
                      updateDraft({
                        bank_code: v || "",
                        bank_name: bank?.bank_name ?? "",
                        holder_name: bank?.holder_name ?? "",
                        bank_account: bank?.account_no ?? "",
                      });
                    }}
                    options={bankOptions}
                    placeholder="Select bank"
                    searchThreshold={6}
                  />
                  {ferr("bank") ? (
                    <p className="text-[11px] text-rose-500">{ferr("bank")}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          )}

          <DialogFooter>
            {!isNew && !editable && staffCanEdit ? (
              <Button
                type="button"
                variant="outline"
                onClick={() => setMode("edit")}
              >
                <Pencil className="mr-1.5 h-3.5 w-3.5" />
                Edit
              </Button>
            ) : null}
            <Button variant="outline" onClick={requestClose}>
              {editable ? "Cancel" : "Close"}
            </Button>
            {editable ? (
              <Button onClick={save} disabled={saving || !draft}>
                {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                {isNew ? "Add Opening Balance" : "Save Changes"}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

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
          onClose();
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </>
  );
}

function ViewRow({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="font-medium">{value}</p>
    </div>
  );
}
