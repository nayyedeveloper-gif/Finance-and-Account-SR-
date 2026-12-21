"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  fetchFaSrPaymentVrPreview,
  useFaSrAccountingMasters,
  useFaSrAdvancePayment,
  useFaSrAdvancePaymentMutations,
  useFaSrBranches,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrAdvancePayment,
  FaSrAdvancePaymentInput,
  FaSrAdvancePaymentLineInput,
  FaSrAdvanceReceiptLine,
  FaSrAdvanceReceiptVoucher,
  FaSrBranch,
  FaSrLedgerBookType,
} from "@/modules/fa-sr/types";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import {
  printAdvancePaymentVoucher,
  printAdvanceReceiptVoucher,
} from "@/modules/fa-sr/components/advance-payment-print";
import {
  formatMoney,
  parseAmountInput,
} from "@/modules/fa-sr/components/sales-invoice-model";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { TruncatedText } from "@/components/ui/truncated-text";
import {
  Banknote,
  History,
  Loader2,
  Pencil,
  Plus,
  Printer,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { StaffEditWindowNotice } from "@/modules/fa-sr/components/staff-edit-window-notice";

export type AdvancePaymentDrawerRequest = {
  /** null id = issue a new Advance Payment Vr */
  id: string | null;
  mode: "view" | "edit";
  /** view mode: open the settle (Advance Receipt Vr) flow from the drawer */
  settle?: boolean;
  /** view → settle handoff callback, wired by the workbench */
  onSettle?: (advance: FaSrAdvancePayment) => void;
};

interface Props {
  request: AdvancePaymentDrawerRequest | null;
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

/** Today as YYYY-MM-DD in Asia/Yangon. */
const todayYmdYangon = (): string =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Yangon",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());

/** Add calendar days to a YYYY-MM-DD string without UTC shift. */
const addCalendarDays = (ymd: string, days: number): string => {
  const [y, m, d] = ymd.split("-").map(Number);
  if (!y || !m || !d) return "";
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}-${String(dt.getDate()).padStart(2, "0")}`;
};

type FinePreviewState = "pending" | "overdue" | "settled" | "override";

const receiptMetaItems = (
  line: FaSrAdvanceReceiptLine,
  bookType: string | null | undefined,
): { label: string; value: string }[] => {
  const items: { label: string; value: string }[] = [];
  if (line.paid_type === "Bank") {
    if (line.bank_code?.trim()) items.push({ label: "Bank Code", value: line.bank_code });
    if (line.bank_name?.trim()) items.push({ label: "Bank Name", value: line.bank_name });
    if (line.holder_name?.trim()) items.push({ label: "Holder Name", value: line.holder_name });
    if (line.bank_account?.trim()) items.push({ label: "Bank Account", value: line.bank_account });
  }
  if (bookType?.trim()) items.push({ label: "Book Type", value: bookType });
  if (line.remark?.trim()) items.push({ label: "Remark", value: line.remark });
  return items;
};

/**
 * Live 2%-per-day fine preview. The daily fine is Math.round(target × 0.02);
 * while overdue it accrues — applied = round(target × 0.02 × overdue_days).
 * Applied (DB / table / KPI) is 0 until overdue — unless a manual override
 * is set. targetAmount = Advance Payment Amount on create, Balance on
 * open/edit rows.
 */
const computeFinePreview = (opts: {
  targetAmount: number;
  balance: number;
  dueDate: string | null | undefined;
  claimDate: string | null | undefined;
  fineOverride: number | null;
}): { previewFine: number; appliedFine: number; state: FinePreviewState; helper: string } => {
  const due = (opts.dueDate ?? "").trim();
  const today = todayYmdYangon();
  const dailyFine = Math.round(Math.max(0, opts.targetAmount) * 0.02);
  const overdueDays =
    due && today > due
      ? Math.max(
          1,
          Math.round(
            (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) /
              86400000,
          ),
        )
      : 0;

  if (opts.fineOverride != null && Number.isFinite(opts.fineOverride)) {
    const n = Math.round(opts.fineOverride);
    return {
      previewFine: n,
      appliedFine: n,
      state: "override",
      helper: "Manual override",
    };
  }

  if (opts.balance <= 0.005) {
    const claim = (opts.claimDate ?? "").trim();
    // Late settlement without override: no auto-applied fine (staff may set override).
    if (claim && due && claim > due) {
      return {
        previewFine: 0,
        appliedFine: 0,
        state: "settled",
        helper: "Settled",
      };
    }
    return { previewFine: 0, appliedFine: 0, state: "settled", helper: "Settled" };
  }

  if (due && today > due) {
    const fine = Math.round(Math.max(0, opts.targetAmount) * 0.02 * overdueDays);
    return {
      previewFine: fine,
      appliedFine: fine,
      state: "overdue",
      helper: `Overdue ${overdueDays}d — 2% × ${overdueDays} applied`,
    };
  }

  return {
    previewFine: dailyFine,
    appliedFine: 0,
    state: "pending",
    helper: due ? `Applies 2% per day if overdue after ${due}` : "",
  };
};

type LineDraft = Omit<FaSrAdvancePaymentLineInput, "amount"> & { amountText: string };

type Draft = {
  book_target: FaSrLedgerBookType;
  branch_id: string | null;
  advance_date: string;
  advance_vr: string;
  name: string;
  descriptions: string;
  due_date: string;
  remark: string;
  fine_override: string;
  cashier_name: string;
  account_by: string;
  approving_authority: string;
  lines: LineDraft[];
};

const emptyLine = (): LineDraft => ({
  descriptions: "",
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

const emptyDraft = (): Draft => {
  const advanceDate = todayYmdYangon();
  return {
    book_target: "cash_book",
    branch_id: null,
    advance_date: advanceDate,
    advance_vr: "",
    name: "",
    descriptions: "",
    due_date: addCalendarDays(advanceDate, 3),
    remark: "",
    fine_override: "",
    cashier_name: "",
    account_by: "",
    approving_authority: "",
    lines: [emptyLine()],
  };
};

const draftFromRow = (a: FaSrAdvancePayment): Draft => {
  const advanceDate = a.advance_date ?? todayYmdYangon();
  return {
    book_target: a.book_target,
    branch_id: a.branch_id,
    advance_date: advanceDate,
    advance_vr: a.advance_vr,
    name: a.name ?? "",
    descriptions: a.descriptions ?? "",
    // Existing rows with no due date default to voucher date + 3.
    due_date: a.due_date ?? addCalendarDays(advanceDate, 3),
    remark: a.remark ?? "",
    fine_override: a.fine_override != null ? String(a.fine_override) : "",
    cashier_name: a.cashier_name ?? "",
    account_by: a.account_by ?? "",
    approving_authority: a.approving_authority ?? "",
    lines: (a.lines ?? []).map((l) => ({
      descriptions: l.descriptions ?? "",
      amountText: l.amount > 0 ? String(l.amount) : "",
      coa_id: "1609",
      coa_name: "Advance Payment",
      paid_type: l.paid_type,
      bank_code: l.bank_code ?? "",
      bank_name: l.bank_name ?? "",
      holder_name: l.holder_name ?? "",
      bank_account: l.bank_account ?? "",
      remark: l.remark ?? "",
    })),
  };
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

export function AdvancePaymentDrawer({ request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmDeleteReceipt, setConfirmDeleteReceipt] =
    useState<FaSrAdvanceReceiptVoucher | null>(null);
  const [dirty, setDirty] = useState(false);
  const [ferrs, setFerrs] = useState<Record<string, string>>({});
  const [previewBusy, setPreviewBusy] = useState(false);
  /** When true, changing ရက်စွဲ will not overwrite Due Information. */
  const [dueDateManual, setDueDateManual] = useState(false);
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

  const advanceId = request?.id ?? null;
  const { data: row, loading: initialLoading, refetch: refetchRow } = useFaSrAdvancePayment(
    rendered ? advanceId : null,
  );
  const {
    createAdvance,
    updateAdvance,
    deleteReceiptVoucher,
    loading: saving,
  } = useFaSrAdvancePaymentMutations();
  const { data: branches } = useFaSrBranches();
  const { lockedBranchId, lockedBranchLabel, isBranchLocked } =
    useInventoryBranchScope();
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");

  const isNew = advanceId === null;
  const editable = mode === "edit";
  const { canEdit: staffCanEdit } = useStaffEditWindow(
    isNew ? null : row?.created_at,
  );

  useEffect(() => {
    if (!request) {
      setConfirmDeleteReceipt(null);
      return;
    }
    setMode(request.id === null ? "edit" : request.mode);
    setDueDateManual(false);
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
    if (!row || !advanceId) return;
    // Treat server-provided due_date as manual; auto-filled missing due is not.
    setDueDateManual(Boolean(row.due_date));
    setDraft(draftFromRow(row));
    setDirty(false);
  }, [row, advanceId]);

  useEffect(() => {
    if (!isBranchLocked || !lockedBranchId || !draft || !isNew) return;
    if (draft.branch_id === lockedBranchId) return;
    setDraft((d) => (d ? { ...d, branch_id: lockedBranchId } : d));
  }, [isBranchLocked, lockedBranchId, isNew, draft?.branch_id]);

  // Advance Payment Vr preview for new issues.
  useEffect(() => {
    if (!isNew || !draft || !visible) return;
    let cancelled = false;
    setPreviewBusy(true);
    fetchFaSrPaymentVrPreview({
      bookTarget: draft.book_target,
      branchId: draft.branch_id,
      advanceDate: draft.advance_date,
    })
      .then((vr) => {
        if (!cancelled) {
          setDraft((d) => (d ? { ...d, advance_vr: vr } : d));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPreviewBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isNew, visible, draft?.book_target, draft?.branch_id, draft?.advance_date]);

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

  const bankOptions = useMemo(
    () =>
      (bankRows ?? []).map((r) => ({
        value: r.bank_code!,
        label: `${r.bank_code} — ${r.bank_name ?? ""}`,
        searchKeywords: `${r.bank_code} ${r.bank_name ?? ""} ${r.holder_name ?? ""}`,
      })),
    [bankRows],
  );

  const grandTotal = useMemo(
    () =>
      (draft?.lines ?? []).reduce(
        (s, l) => s + (parseAmountInput(l.amountText) ?? 0),
        0,
      ),
    [draft?.lines],
  );

  const liveBalance = useMemo(() => {
    const receipt = Number(row?.receipt_amount ?? 0);
    return Math.round((grandTotal - receipt) * 100) / 100;
  }, [grandTotal, row?.receipt_amount]);

  // Create: 2% of Advance Payment Amount. Edit/open: 2% of outstanding Balance.
  const fineTargetAmount = isNew ? grandTotal : Math.max(0, liveBalance);

  const finePreview = useMemo(
    () =>
      computeFinePreview({
        targetAmount: fineTargetAmount,
        balance: liveBalance,
        dueDate: draft?.due_date,
        claimDate: row?.claim_date,
        fineOverride: parseAmountInput(draft?.fine_override ?? ""),
      }),
    [
      fineTargetAmount,
      liveBalance,
      draft?.due_date,
      draft?.fine_override,
      row?.claim_date,
    ],
  );

  const updateDraft = (patch: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
  };

  const setAdvanceDate = (date: string) => {
    if (dueDateManual) {
      updateDraft({ advance_date: date });
      return;
    }
    updateDraft({
      advance_date: date,
      due_date: date ? addCalendarDays(date, 3) : "",
    });
  };

  const resetDueDate = () => {
    setDueDateManual(false);
    updateDraft({
      due_date: draft?.advance_date
        ? addCalendarDays(draft.advance_date, 3)
        : "",
    });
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
    if (!draft.branch_id) errors.branch = "ဆိုင်အမှတ် is required.";
    if (!draft.advance_date) errors.date = "ရက်စွဲ is required.";
    if (!draft.name.trim()) errors.name = "ငွေထုတ်သူအမည် is required.";
    draft.lines.forEach((l, i) => {
      if ((parseAmountInput(l.amountText) ?? 0) <= 0)
        errors[`l${i}.amount`] = "Advance Payment Amount must be greater than zero.";
      // Account is fixed to 1609 — Advance Payment (per the Excel sheet).
      if (l.paid_type === "Bank") {
        const bankErr =
          "Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank.";
        if (!l.bank_code?.trim()) errors[`l${i}.bank_code`] = bankErr;
        if (!l.bank_name?.trim()) errors[`l${i}.bank_name`] = bankErr;
        if (!l.holder_name?.trim()) errors[`l${i}.holder`] = bankErr;
        if (!l.bank_account?.trim()) errors[`l${i}.bank_account`] = bankErr;
      }
    });
    if (Object.keys(errors).length) {
      setFerrs(errors);
      scrollToFirstError(errors);
      return;
    }
    setFerrs({});

    const input: FaSrAdvancePaymentInput = {
      book_target: draft.book_target,
      branch_id: draft.branch_id,
      advance_date: draft.advance_date,
      advance_vr: draft.advance_vr || null,
      name: draft.name,
      descriptions: draft.descriptions || null,
      remark: draft.remark || null,
      due_date: draft.due_date || null,
      fine_override: parseAmountInput(draft.fine_override),
      cashier_name: draft.cashier_name || null,
      account_by: draft.account_by || null,
      approving_authority: draft.approving_authority || null,
      lines: draft.lines.map((l) => ({
        descriptions: l.descriptions || null,
        amount: parseAmountInput(l.amountText) ?? 0,
        coa_id: "1609",
        coa_name: "Advance Payment",
        paid_type: l.paid_type,
        bank_code: l.paid_type === "Bank" ? l.bank_code || null : null,
        bank_name: l.paid_type === "Bank" ? l.bank_name || null : null,
        holder_name: l.paid_type === "Bank" ? l.holder_name || null : null,
        bank_account: l.paid_type === "Bank" ? l.bank_account || null : null,
        remark: l.remark || null,
      })),
    };

    const ok = advanceId
      ? await updateAdvance(advanceId, input)
      : await createAdvance(input);
    if (!ok) return;
    setDirty(false);
    if (advanceId) {
      setMode("view");
    } else {
      setVisible(false);
    }
    onSaved();
  };

  const loadingRow = !isNew && (initialLoading || !draft);
  const title = isNew
    ? "+ New Advance Payment"
    : `${editable ? "Edit" : "View"} — ${row?.advance_vr ?? ""}`;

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
          "fixed inset-y-0 right-0 flex h-dvh max-h-dvh w-full max-w-5xl flex-col overflow-hidden border-l border-border bg-background shadow-2xl transition-transform duration-200 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              Advance Payment Vr
            </p>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isNew && !editable && row ? (
              <>
                {row.balance > 0.005 && request?.onSettle ? (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="text-emerald-600 dark:text-emerald-400"
                    onClick={() => request.onSettle!(row)}
                  >
                    <Banknote className="mr-1.5 h-3.5 w-3.5" />
                    Settle / Receive Advance
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => printAdvancePaymentVoucher(row)}
                >
                  <Printer className="mr-1.5 h-3.5 w-3.5" />
                  Print Voucher
                </Button>
                {staffCanEdit ? (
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
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
          {loadingRow ? (
            <div className="flex h-40 items-center justify-center text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : !draft ? null : (
            <>
              {!isNew ? (
                <StaffEditWindowNotice createdAt={row?.created_at} />
              ) : null}
              {!editable ? (
            /* ------------------------- VIEW MODE ------------------------- */
            <>
              <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-border/70 p-4 text-sm sm:grid-cols-4">
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Book Type</p>
                  <p className="font-medium">{row?.book_type ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">ဆိုင်အမှတ်</p>
                  <p className="font-medium">{row?.branch_name ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">ပြေစာအမှတ်</p>
                  <p className="font-mono font-medium">{row?.advance_vr ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">ရက်စွဲ</p>
                  <p className="font-medium">{row?.advance_date ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">ငွေထုတ်သူအမည်</p>
                  <p className="font-medium">{row?.name ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Descriptions</p>
                  <p className="font-medium">{row?.descriptions ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Due Information</p>
                  <p className="font-medium">
                    {row?.due_date ?? "—"}
                    {(row?.overdue_days ?? 0) > 0 ? ` (+${row!.overdue_days}d)` : ""}
                  </p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">2% Fine</p>
                  <p className="font-medium">{(row?.fine_amount ?? 0) > 0 ? formatMoney(row!.fine_amount) : "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Advance Payment Amount</p>
                  <p className="font-medium">{formatMoney(row?.advance_amount)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Advance Receipt Amount</p>
                  <p className="font-medium text-emerald-600 dark:text-emerald-400">{formatMoney(row?.receipt_amount)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Advance Payment Balance</p>
                  <p className="font-semibold text-rose-600 dark:text-rose-400">{formatMoney(row?.balance)}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Status</p>
                  <Badge className="border-0 capitalize" variant="secondary">{row?.effective_status}</Badge>
                </div>
                {row?.remark ? (
                  <div className="col-span-2 sm:col-span-4">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Remark</p>
                    <p className="font-medium">{row.remark}</p>
                  </div>
                ) : null}
              </div>

              {/* Payment lines */}
              <div className="overflow-x-auto rounded-lg border border-border/70">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/70 bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2">No</th>
                      <th className="px-3 py-2">Descriptions</th>
                      <th className="px-3 py-2 text-right">Advance Payment Amount</th>
                      <th className="px-3 py-2">Account</th>
                      <th className="px-3 py-2">Paid Type</th>
                      <th className="px-3 py-2">Bank</th>
                      <th className="px-3 py-2">Remark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(row?.lines ?? []).map((l, i) => (
                      <tr key={l.id} className="border-b border-border/40 last:border-0">
                        <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                        <td className="px-3 py-2"><TruncatedText>{l.descriptions ?? "—"}</TruncatedText></td>
                        <td className="px-3 py-2 text-right font-medium">{formatMoney(l.amount)}</td>
                        <td className="px-3 py-2">{l.coa_id} — {l.coa_name}</td>
                        <td className="px-3 py-2">{l.paid_type}</td>
                        <td className="px-3 py-2">
                          {l.paid_type === "Bank"
                            ? [l.bank_code, l.bank_name, l.holder_name, l.bank_account].filter(Boolean).join(" · ")
                            : "—"}
                        </td>
                        <td className="px-3 py-2"><TruncatedText>{l.remark ?? "—"}</TruncatedText></td>
                      </tr>
                    ))}
                    <tr className="bg-muted/40 font-semibold">
                      <td className="px-3 py-2" colSpan={2}>Grand Total Amount</td>
                      <td className="px-3 py-2 text-right">{formatMoney(row?.advance_amount)}</td>
                      <td colSpan={4} />
                    </tr>
                  </tbody>
                </table>
              </div>

              {/* Receipt history — full-width two-tier rows, no horizontal scroll. */}
              <div className="rounded-lg border border-border/70 bg-card/40 p-4">
                <div className="mb-3 flex items-center gap-2 text-sm font-semibold">
                  <History className="h-4 w-4 text-violet-500" />
                  Advance Receipt History
                </div>
                {(row?.settlement_vouchers?.length ?? 0) > 0 ? (
                  <div className="space-y-2">
                    {row!.settlement_vouchers!.map((v, vi) => {
                      const lines = v.lines ?? [];
                      return (
                        <div
                          key={v.id}
                          className="overflow-hidden rounded-md border border-border/60"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/40 px-3 py-1.5">
                            <div className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                              <span className="font-semibold text-muted-foreground">#{vi + 1}</span>
                              <span className="rounded bg-slate-500/10 px-1.5 py-px font-mono text-slate-700 dark:text-slate-300">
                                {v.receipt_vr ?? "—"}
                              </span>
                              <span className="text-muted-foreground">{v.receipt_date ?? "—"}</span>
                            </div>
                            <div className="flex items-center gap-2">
                              <span className="text-sm font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                                {formatMoney(v.amount)} Ks
                              </span>
                              <button
                                type="button"
                                className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                                title="Print Advance Receipt Vr"
                                onClick={() => row && printAdvanceReceiptVoucher(row, v)}
                              >
                                <Printer className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                className="rounded p-1 text-muted-foreground transition-colors hover:bg-rose-500/10 hover:text-rose-500"
                                title="Delete Advance Receipt Voucher"
                                onClick={() => setConfirmDeleteReceipt(v)}
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>

                          <div className="hidden grid-cols-[2.25rem_minmax(0,1.4fr)_minmax(0,1.3fr)_minmax(0,1.1fr)_6.5rem_6.5rem] gap-x-3 border-b border-border/50 px-3 py-1.5 text-[11px] font-medium uppercase tracking-wide text-muted-foreground md:grid">
                            <span>No</span>
                            <span>Descriptions</span>
                            <span>Reference</span>
                            <span>Account</span>
                            <span>Paid Type</span>
                            <span className="text-right">Amount</span>
                          </div>

                          {lines.map((l, li) => {
                            const meta = receiptMetaItems(l, row?.book_type);
                            const account = [l.coa_id, l.coa_name].filter(Boolean).join(" · ") || "—";
                            return (
                              <div
                                key={l.id}
                                className="border-b border-border/40 last:border-b-0"
                              >
                                <div className="grid grid-cols-2 gap-x-3 gap-y-2 px-3 py-2.5 text-sm md:grid-cols-[2.25rem_minmax(0,1.4fr)_minmax(0,1.3fr)_minmax(0,1.1fr)_6.5rem_6.5rem] md:items-start">
                                  <div>
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground md:hidden">No</p>
                                    <p className="text-muted-foreground">{li + 1}</p>
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground md:hidden">Descriptions</p>
                                    <p className="whitespace-normal break-words">
                                      {l.descriptions?.trim() || "—"}
                                    </p>
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground md:hidden">Reference</p>
                                    <p className="whitespace-normal break-words font-mono text-xs">
                                      {l.reference || row?.advance_vr || "—"}
                                    </p>
                                  </div>
                                  <div className="min-w-0">
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground md:hidden">Account</p>
                                    <p className="whitespace-normal break-words">{account}</p>
                                  </div>
                                  <div>
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground md:hidden">Paid Type</p>
                                    <span className="inline-flex rounded-full bg-slate-500/10 px-2 py-0.5 text-xs font-medium text-slate-700 dark:text-slate-300">
                                      {l.paid_type === "Bank" ? "Bank Transfer" : l.paid_type}
                                    </span>
                                  </div>
                                  <div className="text-right">
                                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground md:hidden">Amount</p>
                                    <p className="font-medium tabular-nums text-emerald-600 dark:text-emerald-400">
                                      {formatMoney(l.amount)}
                                    </p>
                                  </div>
                                </div>
                                {meta.length > 0 ? (
                                  <div className="flex flex-wrap gap-x-4 gap-y-1 bg-muted/30 px-3 py-1.5 text-xs text-muted-foreground">
                                    {meta.map((item) => (
                                      <span key={item.label} className="min-w-0 break-words">
                                        <span className="font-medium text-foreground/70">{item.label}:</span>{" "}
                                        {item.value}
                                      </span>
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                            );
                          })}

                          {lines.length >= 2 ? (
                            <div className="flex items-center justify-between border-t border-border/60 bg-muted/40 px-3 py-2 text-sm font-semibold">
                              <span>Grand Total Amount</span>
                              <span className="tabular-nums text-emerald-600 dark:text-emerald-400">
                                {formatMoney(v.amount)}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">No Advance Receipt Vouchers yet</p>
                )}
              </div>
            </>
          ) : (
            /* ------------------------- EDIT MODE ------------------------- */
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <Field label="Book Type" className="col-span-2 sm:col-span-1">
                  <SegmentedPillToggle
                    variant="wide"
                    options={BOOK_OPTIONS}
                    value={draft.book_target}
                    onChange={(v) => updateDraft({ book_target: v as FaSrLedgerBookType })}
                  />
                </Field>
                <Field label="ဆိုင်အမှတ်" error={ferr("branch")}>
                  <div data-ferr="branch">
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
                        {branchOptions.find((b) => b.value === draft.branch_id)?.label ??
                          lockedBranchLabel ??
                          draft.branch_id ??
                          "—"}
                      </div>
                    )}
                  </div>
                </Field>
                <Field label="ပြေစာအမှတ်">
                  <div className="relative">
                    <Input
                      className={cn(inputCls, "pr-9 font-mono")}
                      value={draft.advance_vr}
                      onChange={(e) => updateDraft({ advance_vr: e.target.value })}
                      placeholder={isNew ? "auto" : ""}
                    />
                    {isNew ? (
                      <span className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground">
                        {previewBusy ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <RefreshCw className="h-3.5 w-3.5" />
                        )}
                      </span>
                    ) : null}
                  </div>
                </Field>
                <Field label="ရက်စွဲ" error={ferr("date")}>
                  <Input
                    data-ferr="date"
                    type="date"
                    className={cn(inputCls, ferr("date") && errCls)}
                    value={draft.advance_date}
                    onChange={(e) => setAdvanceDate(e.target.value)}
                  />
                </Field>
                <Field label="ငွေထုတ်သူအမည်" error={ferr("name")} className="col-span-2">
                  <Input
                    data-ferr="name"
                    className={cn(inputCls, ferr("name") && errCls)}
                    value={draft.name}
                    onChange={(e) => updateDraft({ name: e.target.value })}
                  />
                </Field>
                <Field label="Descriptions" className="col-span-2">
                  <Input
                    className={inputCls}
                    value={draft.descriptions}
                    onChange={(e) => updateDraft({ descriptions: e.target.value })}
                  />
                </Field>
                <Field label="Due Information (due date)">
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="date"
                      className={cn(inputCls, "flex-1")}
                      value={draft.due_date}
                      onChange={(e) => {
                        const v = e.target.value;
                        if (!v) {
                          resetDueDate();
                          return;
                        }
                        setDueDateManual(true);
                        updateDraft({ due_date: v });
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="icon"
                      className="h-9 w-9 shrink-0"
                      title="Reset to ရက်စွဲ + 3 days"
                      onClick={resetDueDate}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                  {!dueDateManual ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">
                      Auto: ရက်စွဲ + 3 days
                    </p>
                  ) : null}
                </Field>
                <Field label="2% Fine">
                  <div className="space-y-1.5">
                    <div
                      className={cn(
                        "flex h-9 items-center justify-between rounded-md border px-3 text-sm",
                        finePreview.state === "overdue"
                          ? "border-amber-500/40 bg-amber-500/5"
                          : "border-input bg-muted/20",
                      )}
                    >
                      <span className="text-[11px] uppercase tracking-wide text-muted-foreground">
                        Preview
                      </span>
                      <span
                        className={cn(
                          "tabular-nums",
                          finePreview.state === "pending" &&
                            "opacity-60 text-slate-400 dark:text-slate-500",
                          finePreview.state === "overdue" &&
                            "font-semibold text-amber-600 dark:text-amber-400",
                          finePreview.state === "settled" &&
                            "opacity-60 text-slate-400 dark:text-slate-500",
                          finePreview.state === "override" && "font-semibold",
                        )}
                      >
                        {fineTargetAmount <= 0 && finePreview.state === "pending"
                          ? "—"
                          : formatMoney(finePreview.previewFine)}
                      </span>
                    </div>
                    <Input
                      className={cn(inputCls, "text-right")}
                      inputMode="decimal"
                      placeholder="Manual override (optional)"
                      value={draft.fine_override}
                      onChange={(e) =>
                        updateDraft({ fine_override: e.target.value })
                      }
                    />
                    {finePreview.helper ? (
                      <p
                        className={cn(
                          "text-[11px]",
                          finePreview.state === "overdue"
                            ? "text-amber-600 dark:text-amber-400"
                            : "text-muted-foreground",
                        )}
                      >
                        {finePreview.helper}
                      </p>
                    ) : null}
                  </div>
                </Field>
                <Field label="Remark" className="col-span-2">
                  <Input
                    className={inputCls}
                    value={draft.remark}
                    onChange={(e) => updateDraft({ remark: e.target.value })}
                  />
                </Field>
              </div>

              {/* Voucher lines */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Advance Payment Vr Lines
                  </p>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs"
                    onClick={() =>
                      setDraft((d) => (d ? { ...d, lines: [...d.lines, emptyLine()] } : d))
                    }
                  >
                    <Plus className="mr-1 h-3.5 w-3.5" /> Add line
                  </Button>
                </div>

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
                      <Field label="Descriptions" className="col-span-8 sm:col-span-6">
                        <Input
                          className={inputCls}
                          value={l.descriptions ?? ""}
                          onChange={(e) => updateLine(i, { descriptions: e.target.value })}
                        />
                      </Field>
                      <Field label="Advance Payment Amount" error={ferr(`l${i}.amount`)} className="col-span-4 sm:col-span-3">
                        <Input
                          data-ferr={`l${i}.amount`}
                          className={cn(inputCls, "w-full text-right", ferr(`l${i}.amount`) && errCls)}
                          inputMode="decimal"
                          placeholder="0"
                          value={l.amountText}
                          onChange={(e) => updateLine(i, { amountText: e.target.value })}
                        />
                      </Field>
                      <Field label="Paid Type" className="col-span-6 sm:col-span-3">
                        <SegmentedPillToggle
                          variant="wide"
                          options={PAID_TYPE_OPTIONS}
                          value={l.paid_type}
                          onChange={(v) => updateLine(i, { paid_type: v as "Cash" | "Bank" })}
                        />
                      </Field>
                      <Field label="Account" className="col-span-6 sm:col-span-4">
                        <Input
                          className={cn(inputCls, "bg-muted/40")}
                          value="1609 — Advance Payment"
                          readOnly
                          disabled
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

                <div className="flex items-center justify-end gap-x-6 rounded-lg border border-border/70 bg-muted/30 px-4 py-2.5 text-sm">
                  <span className="text-muted-foreground">
                    Grand Total Amount:{" "}
                    <b className="text-foreground">{formatMoney(grandTotal)}</b>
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
            </>
          )}
        </div>

        {/* Sticky footer — pinned outside the scroll body (same shell as Sales Invoice) */}
        <div className="shrink-0 border-t border-border/80 bg-card/60 px-5 py-3.5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-muted-foreground">
              {editable ? "Lines post as Payments to the selected book" : null}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={requestClose}>
                {editable ? "Cancel" : "Close"}
              </Button>
              {editable && draft ? (
                <Button
                  type="button"
                  disabled={saving || grandTotal <= 0 || !staffCanEdit}
                  onClick={save}
                >
                  {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  {isNew ? "Issue Advance Payment" : "Save Changes"}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        description="Your unsaved voucher changes will be lost."
        confirmText="Discard"
        variant="destructive"
        onConfirm={() => {
          setConfirmDiscard(false);
          setVisible(false);
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
      <ConfirmDialog
        open={confirmDeleteReceipt !== null}
        title={`Delete ${confirmDeleteReceipt?.receipt_vr ?? "Advance Receipt Voucher"}?`}
        description="Its Cash Book / Director Office Book entry will be removed and the Advance Payment balance recalculated."
        confirmText="Delete"
        variant="destructive"
        onConfirm={async () => {
          const voucher = confirmDeleteReceipt;
          setConfirmDeleteReceipt(null);
          if (!voucher || !advanceId) return;
          const res = await deleteReceiptVoucher(advanceId, voucher.id);
          if (res !== null) {
            await refetchRow();
            onSaved();
          }
        }}
        onCancel={() => setConfirmDeleteReceipt(null)}
      />
    </div>,
    document.body,
  );
}
