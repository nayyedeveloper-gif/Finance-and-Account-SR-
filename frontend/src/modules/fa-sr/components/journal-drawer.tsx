"use client";

import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import {
  fetchFaSrJrNoPreview,
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrJournal,
  useFaSrJournalMutations,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrJournal,
  FaSrJournalInput,
  FaSrJournalLineInput,
  FaSrLedgerBookType,
} from "@/modules/fa-sr/types";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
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
  Loader2,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { toast } from "sonner";
import { useStaffEditWindow } from "@/modules/fa-sr/use-staff-edit-window";
import { StaffEditWindowNotice } from "@/modules/fa-sr/components/staff-edit-window-notice";

export type JournalDrawerRequest = {
  /** null id = create a new journal entry */
  id: string | null;
  mode: "view" | "edit";
};

interface Props {
  request: JournalDrawerRequest | null;
  onClose: () => void;
  onSaved: () => void;
}

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";
const numCls =
  "h-8 rounded-md border border-input bg-card px-2 text-right text-sm shadow-sm dark:bg-input/30";

const BOOK_OPTIONS: { value: FaSrLedgerBookType; label: string }[] = [
  { value: "cash_book", label: "Cash Book" },
  { value: "director_office_book", label: "Director Office Book" },
];

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

type LineDraft = FaSrJournalLineInput & {
  debitText: string;
  creditText: string;
};

type Draft = {
  book_target: FaSrLedgerBookType;
  branch_id: string | null;
  journal_date: string;
  jr_no: string;
  remark: string;
  lines: LineDraft[];
};

const emptyLine = (): LineDraft => ({
  product_code_ref: "",
  description: "",
  debitText: "",
  creditText: "",
  coa_id: "",
  coa_name: "",
  cf: false,
  remark: "",
});

const emptyDraft = (): Draft => ({
  book_target: "cash_book",
  branch_id: null,
  journal_date: new Date().toISOString().slice(0, 10),
  jr_no: "",
  remark: "",
  lines: [emptyLine(), emptyLine()],
});

const draftFromRow = (j: FaSrJournal): Draft => ({
  book_target: j.book_target,
  branch_id: j.branch_id,
  journal_date: j.journal_date ?? new Date().toISOString().slice(0, 10),
  jr_no: j.jr_no,
  remark: j.remark ?? "",
  lines: (j.lines ?? []).map((l) => ({
    product_code_ref: l.product_code_ref ?? "",
    description: l.description ?? "",
    debitText: l.debit > 0 ? String(l.debit) : "",
    creditText: l.credit > 0 ? String(l.credit) : "",
    coa_id: l.coa_id ?? "",
    coa_name: l.coa_name ?? "",
    cf: !!l.cf,
    remark: l.remark ?? "",
  })),
});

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

export function JournalDrawer({ request, onClose, onSaved }: Props) {
  const rendered = request !== null;
  const [visible, setVisible] = useState(false);
  const [mode, setMode] = useState<"view" | "edit">("view");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [ferrs, setFerrs] = useState<Record<string, string>>({});
  const [previewBusy, setPreviewBusy] = useState(false);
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

  const journalId = request?.id ?? null;
  const { data: row, loading: initialLoading } = useFaSrJournal(
    rendered ? journalId : null,
  );
  const { createJournal, updateJournal, loading: saving } =
    useFaSrJournalMutations();
  const { data: branches } = useFaSrBranches();
  const { lockedBranchId, lockedBranchLabel, isBranchLocked } =
    useInventoryBranchScope();
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");

  const isNew = journalId === null;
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
    if (!row || !journalId) return;
    setDraft(draftFromRow(row));
    setDirty(false);
  }, [row, journalId]);

  useEffect(() => {
    if (!isBranchLocked || !lockedBranchId || !draft || !isNew) return;
    if (draft.branch_id === lockedBranchId) return;
    setDraft((d) => (d ? { ...d, branch_id: lockedBranchId } : d));
  }, [isBranchLocked, lockedBranchId, isNew, draft?.branch_id]);

  // JR No preview for new entries — regenerate on book/branch/date change.
  useEffect(() => {
    if (!isNew || !draft || !visible) return;
    let cancelled = false;
    setPreviewBusy(true);
    fetchFaSrJrNoPreview({
      bookTarget: draft.book_target,
      branchId: draft.branch_id,
      journalDate: draft.journal_date,
    })
      .then((jr) => {
        if (!cancelled) {
          setDraft((d) => (d ? { ...d, jr_no: jr } : d));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setPreviewBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isNew, visible, draft?.book_target, draft?.branch_id, draft?.journal_date]);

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

  const totals = useMemo(() => {
    const debit = (draft?.lines ?? []).reduce(
      (s, l) => s + (parseAmountInput(l.debitText) ?? 0),
      0,
    );
    const credit = (draft?.lines ?? []).reduce(
      (s, l) => s + (parseAmountInput(l.creditText) ?? 0),
      0,
    );
    return { debit, credit, diff: Math.round((debit - credit) * 100) / 100 };
  }, [draft?.lines]);

  const updateDraft = (patch: Partial<Draft>) => {
    setDraft((d) => (d ? { ...d, ...patch } : d));
    setDirty(true);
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
    if (!draft.journal_date) errors.date = "Date is required.";
    if (draft.lines.length < 2)
      errors.lines = "A journal entry requires at least 2 lines.";
    draft.lines.forEach((l, i) => {
      const debit = parseAmountInput(l.debitText) ?? 0;
      const credit = parseAmountInput(l.creditText) ?? 0;
      if (!l.coa_id?.trim()) errors[`l${i}.coa`] = "COA ID is required.";
      if (debit > 0 && credit > 0)
        errors[`l${i}.debit`] = "Either Debit or Credit — never both.";
      else if (debit <= 0 && credit <= 0)
        errors[`l${i}.debit`] = "Debit or Credit must be greater than zero.";
    });
    if (Math.abs(totals.diff) > 0.004)
      errors.lines = `Total Debit (${formatMoney(totals.debit)}) must equal Total Credit (${formatMoney(totals.credit)}).`;
    if (Object.keys(errors).length) {
      setFerrs(errors);
      scrollToFirstError(errors);
      return;
    }
    setFerrs({});

    const input: FaSrJournalInput = {
      book_target: draft.book_target,
      branch_id: draft.branch_id,
      journal_date: draft.journal_date,
      jr_no: draft.jr_no || null,
      remark: draft.remark || null,
      lines: draft.lines.map((l) => ({
        product_code_ref: l.product_code_ref || null,
        description: l.description || null,
        debit: parseAmountInput(l.debitText) ?? 0,
        credit: parseAmountInput(l.creditText) ?? 0,
        coa_id: l.coa_id || "",
        coa_name: l.coa_name || null,
        cf: !!l.cf,
        remark: l.remark || null,
      })),
    };

    const ok = journalId
      ? await updateJournal(journalId, input)
      : await createJournal(input);
    if (!ok) return;
    setDirty(false);
    if (journalId) {
      setMode("view");
    } else {
      setVisible(false);
    }
    onSaved();
  };

  const loadingRow = !isNew && (initialLoading || !draft);
  const title = isNew
    ? "+ New Journal Entry"
    : `${editable ? "Edit" : "View"} — ${row?.jr_no ?? ""}`;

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
              Journal
            </p>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {!isNew && !editable && row && staffCanEdit ? (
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
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Branch</p>
                  <p className="font-medium">{row?.branch_name ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Date</p>
                  <p className="font-medium">{row?.journal_date ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Book Type</p>
                  <p className="font-medium">{row?.book_type ?? "—"}</p>
                </div>
                <div>
                  <p className="text-[11px] uppercase tracking-wide text-muted-foreground">JR No</p>
                  <p className="font-mono font-medium">{row?.jr_no ?? "—"}</p>
                </div>
                {row?.remark ? (
                  <div className="col-span-2 sm:col-span-4">
                    <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Remark</p>
                    <p className="font-medium">{row.remark}</p>
                  </div>
                ) : null}
              </div>

              <div className="overflow-x-auto rounded-lg border border-border/70">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border/70 bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                      <th className="px-3 py-2">No</th>
                      <th className="px-3 py-2">Product Code/ Reference</th>
                      <th className="px-3 py-2">Description</th>
                      <th className="px-3 py-2 text-right">Debit</th>
                      <th className="px-3 py-2 text-right">Credit</th>
                      <th className="px-3 py-2">COA ID</th>
                      <th className="px-3 py-2">COA Name</th>
                      <th className="px-3 py-2 text-center">CF</th>
                      <th className="px-3 py-2">Remark</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(row?.lines ?? []).map((l, i) => (
                      <tr key={l.id} className="border-b border-border/40 last:border-0">
                        <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                        <td className="px-3 py-2">{l.product_code_ref ?? "—"}</td>
                        <td className="px-3 py-2"><TruncatedText>{l.description ?? "—"}</TruncatedText></td>
                        <td className="px-3 py-2 text-right font-medium text-emerald-600 dark:text-emerald-400">
                          {l.debit > 0 ? formatMoney(l.debit) : "—"}
                        </td>
                        <td className="px-3 py-2 text-right font-medium text-rose-600 dark:text-rose-400">
                          {l.credit > 0 ? formatMoney(l.credit) : "—"}
                        </td>
                        <td className="px-3 py-2">{l.coa_id ?? "—"}</td>
                        <td className="px-3 py-2"><TruncatedText>{l.coa_name ?? "—"}</TruncatedText></td>
                        <td className="px-3 py-2 text-center">{l.cf ? "✓" : "—"}</td>
                        <td className="px-3 py-2"><TruncatedText>{l.remark ?? "—"}</TruncatedText></td>
                      </tr>
                    ))}
                    <tr className="bg-muted/40 font-semibold">
                      <td className="px-3 py-2" colSpan={3}>Total</td>
                      <td className="px-3 py-2 text-right text-emerald-600 dark:text-emerald-400">
                        {formatMoney(row?.total_debit ?? 0)}
                      </td>
                      <td className="px-3 py-2 text-right text-rose-600 dark:text-rose-400">
                        {formatMoney(row?.total_credit ?? 0)}
                      </td>
                      <td colSpan={4} />
                    </tr>
                  </tbody>
                </table>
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
                <Field label="Branch" error={ferr("branch")}>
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
                <Field label="Date" error={ferr("date")}>
                  <Input
                    data-ferr="date"
                    type="date"
                    className={cn(inputCls, ferr("date") && errCls)}
                    value={draft.journal_date}
                    onChange={(e) => updateDraft({ journal_date: e.target.value })}
                  />
                </Field>
                <Field label="JR No">
                  <div className="relative">
                    <Input
                      className={cn(inputCls, "pr-9 font-mono")}
                      value={draft.jr_no}
                      onChange={(e) => updateDraft({ jr_no: e.target.value })}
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
              </div>

              <Field label="Remark">
                <Input
                  className={inputCls}
                  value={draft.remark}
                  onChange={(e) => updateDraft({ remark: e.target.value })}
                  placeholder="Optional"
                />
              </Field>

              {/* Journal lines */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Journal Lines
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
                {ferr("lines") ? (
                  <p className="text-[11px] text-rose-500">{ferr("lines")}</p>
                ) : null}

                {draft.lines.map((l, i) => (
                  <div
                    key={i}
                    className="relative rounded-lg border border-border/70 p-3"
                  >
                    <div className="absolute -left-px top-3 rounded-r bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                      {i + 1}
                    </div>
                    <button
                      type="button"
                      className="absolute right-2 top-2 rounded p-1 text-muted-foreground/60 transition-colors hover:bg-rose-500/10 hover:text-rose-500 disabled:opacity-30"
                      disabled={draft.lines.length <= 2}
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
                      <Field label="Product Code/ Reference" className="col-span-6 sm:col-span-3">
                        <Input
                          className={inputCls}
                          value={l.product_code_ref ?? ""}
                          onChange={(e) => updateLine(i, { product_code_ref: e.target.value })}
                        />
                      </Field>
                      <Field label="Description" className="col-span-6 sm:col-span-5">
                        <Input
                          className={inputCls}
                          value={l.description ?? ""}
                          onChange={(e) => updateLine(i, { description: e.target.value })}
                        />
                      </Field>
                      <Field label="COA" error={ferr(`l${i}.coa`)} className="col-span-12 sm:col-span-4">
                        <div data-ferr={`l${i}.coa`}>
                          <SearchableSelect
                            value={l.coa_id ?? ""}
                            onChange={(v) => {
                              const acc = (coaRows ?? []).find((r) => r.account_id === v);
                              updateLine(i, {
                                coa_id: v,
                                coa_name: acc?.account_name ?? "",
                              });
                            }}
                            options={coaOptions}
                            placeholder="Account ID"
                            searchThreshold={6}
                          />
                        </div>
                      </Field>
                      <Field label="Debit" error={ferr(`l${i}.debit`)} className="col-span-4 sm:col-span-3">
                        <Input
                          data-ferr={`l${i}.debit`}
                          className={cn(numCls, "w-full", ferr(`l${i}.debit`) && errCls)}
                          value={l.debitText}
                          inputMode="decimal"
                          placeholder="0"
                          onChange={(e) =>
                            updateLine(i, {
                              debitText: e.target.value,
                              // Debit ↔ Credit are mutually exclusive.
                              creditText:
                                (parseAmountInput(e.target.value) ?? 0) > 0 ? "" : l.creditText,
                            })
                          }
                        />
                      </Field>
                      <Field label="Credit" className="col-span-4 sm:col-span-3">
                        <Input
                          className={cn(numCls, "w-full")}
                          value={l.creditText}
                          inputMode="decimal"
                          placeholder="0"
                          onChange={(e) =>
                            updateLine(i, {
                              creditText: e.target.value,
                              debitText:
                                (parseAmountInput(e.target.value) ?? 0) > 0 ? "" : l.debitText,
                            })
                          }
                        />
                      </Field>
                      <Field label="CF" className="col-span-2 sm:col-span-1">
                        <div className="flex h-9 items-center">
                          <input
                            type="checkbox"
                            className="h-4 w-4 cursor-pointer accent-slate-600"
                            checked={!!l.cf}
                            title="For Cash Flow"
                            onChange={(e) => updateLine(i, { cf: e.target.checked })}
                          />
                        </div>
                      </Field>
                      <Field label="Remark" className="col-span-6 sm:col-span-5">
                        <Input
                          className={inputCls}
                          value={l.remark ?? ""}
                          onChange={(e) => updateLine(i, { remark: e.target.value })}
                        />
                      </Field>
                    </div>
                  </div>
                ))}

                {/* Live totals footer */}
                <div
                  className={cn(
                    "flex flex-wrap items-center justify-end gap-x-6 gap-y-1 rounded-lg border px-4 py-2.5 text-sm",
                    Math.abs(totals.diff) <= 0.004 && totals.debit > 0
                      ? "border-emerald-500/40 bg-emerald-500/5"
                      : "border-rose-500/40 bg-rose-500/5",
                  )}
                >
                  <span className="text-muted-foreground">
                    Total Debit:{" "}
                    <b className="text-emerald-600 dark:text-emerald-400">
                      {formatMoney(totals.debit)}
                    </b>
                  </span>
                  <span className="text-muted-foreground">
                    Total Credit:{" "}
                    <b className="text-rose-600 dark:text-rose-400">
                      {formatMoney(totals.credit)}
                    </b>
                  </span>
                  <span className="text-muted-foreground">
                    Difference:{" "}
                    <b
                      className={cn(
                        Math.abs(totals.diff) <= 0.004
                          ? "text-emerald-600 dark:text-emerald-400"
                          : "text-rose-600 dark:text-rose-400",
                      )}
                    >
                      {formatMoney(totals.diff)}
                    </b>
                  </span>
                </div>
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
              {editable
                ? "SUM(Debit) must equal SUM(Credit) · at least 2 lines"
                : null}
            </p>
            <div className="flex items-center gap-2">
              <Button type="button" variant="outline" onClick={requestClose}>
                {editable ? "Cancel" : "Close"}
              </Button>
              {editable && draft ? (
                <Button
                  type="button"
                  disabled={
                    saving || Math.abs(totals.diff) > 0.004 || !staffCanEdit
                  }
                  onClick={save}
                >
                  {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
                  {isNew ? "Create Journal" : "Save Changes"}
                </Button>
              ) : null}
            </div>
          </div>
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDiscard}
        title="Discard changes?"
        description="Your unsaved journal changes will be lost."
        confirmText="Discard"
        variant="destructive"
        onConfirm={() => {
          setConfirmDiscard(false);
          setVisible(false);
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </div>,
    document.body,
  );
}
