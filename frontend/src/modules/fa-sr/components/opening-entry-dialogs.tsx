"use client";

import { useEffect, useState, type ReactNode } from "react";
import type {
  FaSrJewelleryType,
  FaSrLedgerBookType,
  FaSrOpeningAdvance,
  FaSrOpeningSaleAdvance,
  FaSrOpeningStockMetal,
  FaSrOpeningStockRow,
} from "@/modules/fa-sr/types";
import { SALE_ADVANCE_JEWELLERY_TYPES } from "@/modules/fa-sr/jewellery-type-config";
import { DecimalInput } from "@/modules/fa-sr/components/decimal-input";
import {
  OPENING_BOOKS,
  OPENING_METALS,
  OpeningField,
  openingErrCls,
  openingInputCls,
  openingToday,
} from "@/modules/fa-sr/components/opening-setup-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

type BranchOption = { value: string; label: string; searchKeywords?: string };

function OpeningDialogShell({
  open,
  title,
  saving,
  submitLabel,
  onClose,
  onSave,
  children,
}: {
  open: boolean;
  title: string;
  saving: boolean;
  submitLabel: string;
  onClose: () => void;
  onSave: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(next) => !next && onClose()}>
      <DialogContent className="bg-background sm:max-w-md" showCloseButton>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="grid gap-3 py-1">{children}</div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onSave} disabled={saving}>
            {saving ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : null}
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type OpeningStockDraft = {
  id: string | null;
  item_code: string;
  item_name: string;
  branch_id: string;
  opening_qty: number | null;
  weight: number | null;
  opening_date: string;
};

export function emptyStockDraft(branchId: string): OpeningStockDraft {
  return {
    id: null,
    item_code: "",
    item_name: "",
    branch_id: branchId,
    opening_qty: null,
    weight: null,
    opening_date: openingToday(),
  };
}

export function stockDraftFromRow(
  row: FaSrOpeningStockRow,
  branchId: string,
): OpeningStockDraft {
  return {
    id: row.id,
    item_code: row.item_code ?? "",
    item_name: row.item_name ?? "",
    branch_id: row.branch_id || branchId,
    opening_qty: row.opening_qty,
    weight: row.weight,
    opening_date: openingToday(),
  };
}

export function OpeningStockDialog({
  draft,
  metal,
  branchOptions,
  isBranchLocked,
  saving,
  onChange,
  onClose,
  onSave,
}: {
  draft: OpeningStockDraft | null;
  metal: FaSrOpeningStockMetal;
  branchOptions: BranchOption[];
  isBranchLocked: boolean;
  saving: boolean;
  onChange: (draft: OpeningStockDraft) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});
  const accessories = metal === "accessories";
  const metalLabel = OPENING_METALS.find((item) => item.value === metal)?.label ?? metal;

  useEffect(() => {
    if (draft) setErrors({});
  }, [draft?.id, draft === null]);

  const validate = () => {
    if (!draft) return false;
    const next: Record<string, string> = {};
    if (!draft.branch_id) next.branch = "Branch is required.";
    if (draft.opening_qty == null || draft.opening_qty <= 0) {
      next.qty = "Opening quantity must be greater than 0.";
    }
    if ((accessories || metal !== "gold-ac") && !draft.id && !draft.item_code.trim()) {
      next.code = "Item code is required.";
    }
    if (accessories && !draft.item_code.trim()) next.code = "Item code is required.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  return (
    <OpeningDialogShell
      open={!!draft}
      title={draft?.id ? "Edit Stock Opening" : "Add Stock Opening"}
      saving={saving}
      submitLabel={draft?.id ? "Save Changes" : "Add Stock Opening"}
      onClose={onClose}
      onSave={() => {
        if (validate()) onSave();
      }}
    >
      {draft ? (
        <>
          <OpeningField label="Metal">
            <Input className={openingInputCls} value={metalLabel} disabled />
          </OpeningField>
          <OpeningField label="Item Code" error={errors.code}>
            <Input
              className={cn(openingInputCls, errors.code && openingErrCls)}
              value={draft.item_code}
              disabled={!!draft.id}
              placeholder={metal === "gold-ac" ? "Optional" : "Item code"}
              onChange={(e) => onChange({ ...draft, item_code: e.target.value })}
            />
          </OpeningField>
          {!accessories ? (
            <OpeningField label="Item Name">
              <Input
                className={openingInputCls}
                value={draft.item_name}
                onChange={(e) => onChange({ ...draft, item_name: e.target.value })}
              />
            </OpeningField>
          ) : null}
          <OpeningField label="Branch" error={errors.branch}>
            <SearchableSelect
              value={draft.branch_id}
              onChange={(v) => onChange({ ...draft, branch_id: v })}
              options={branchOptions}
              placeholder="Branch"
              searchThreshold={6}
              disabled={isBranchLocked}
              triggerClassName={errors.branch ? openingErrCls : undefined}
            />
          </OpeningField>
          <div className="grid grid-cols-2 gap-3">
            <OpeningField label="Opening Qty" error={errors.qty}>
              <DecimalInput
                className={cn(openingInputCls, errors.qty && openingErrCls)}
                exact
                value={draft.opening_qty}
                onValue={(v) => onChange({ ...draft, opening_qty: v })}
                placeholder="0"
              />
            </OpeningField>
            {accessories ? (
              <OpeningField label="Opening Date">
                <Input
                  type="date"
                  className={openingInputCls}
                  value={draft.opening_date}
                  onChange={(e) => onChange({ ...draft, opening_date: e.target.value })}
                />
              </OpeningField>
            ) : (
              <OpeningField label="Weight (g)">
                <DecimalInput
                  className={openingInputCls}
                  exact
                  value={draft.weight}
                  onValue={(v) => onChange({ ...draft, weight: v })}
                  placeholder="0"
                />
              </OpeningField>
            )}
          </div>
        </>
      ) : null}
    </OpeningDialogShell>
  );
}

export type OpeningAdvanceDraft = {
  id: string | null;
  book_target: FaSrLedgerBookType;
  branch_id: string;
  advance_date: string;
  name: string;
  amount: number | null;
  due_date: string;
  remark: string;
};

export function emptyAdvanceDraft(branchId: string): OpeningAdvanceDraft {
  return {
    id: null,
    book_target: "cash_book",
    branch_id: branchId,
    advance_date: openingToday(),
    name: "",
    amount: null,
    due_date: "",
    remark: "",
  };
}

export function advanceDraftFromRow(row: FaSrOpeningAdvance): OpeningAdvanceDraft {
  return {
    id: row.id,
    book_target: row.book_target,
    branch_id: row.branch_id ?? "",
    advance_date: row.advance_date ?? openingToday(),
    name: row.name,
    amount: row.advance_amount,
    due_date: row.due_date ?? "",
    remark: row.remark ?? "",
  };
}

export function OpeningAdvanceDialog({
  draft,
  branchOptions,
  isBranchLocked,
  saving,
  onChange,
  onClose,
  onSave,
}: {
  draft: OpeningAdvanceDraft | null;
  branchOptions: BranchOption[];
  isBranchLocked: boolean;
  saving: boolean;
  onChange: (draft: OpeningAdvanceDraft) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (draft) setErrors({});
  }, [draft?.id, draft === null]);

  const validate = () => {
    if (!draft) return false;
    const next: Record<string, string> = {};
    if (!draft.branch_id) next.branch = "Branch is required.";
    if (!draft.name.trim()) next.name = "Name is required.";
    if (draft.amount == null || draft.amount <= 0) next.amount = "Amount must be greater than 0.";
    if (!draft.advance_date) next.date = "Date is required.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  return (
    <OpeningDialogShell
      open={!!draft}
      title={draft?.id ? "Edit Advance Opening" : "Add Advance Opening"}
      saving={saving}
      submitLabel={draft?.id ? "Save Changes" : "Add Advance Opening"}
      onClose={onClose}
      onSave={() => {
        if (validate()) onSave();
      }}
    >
      {draft ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <OpeningField label="Book">
              <NativeSelect
                className="h-9"
                value={draft.book_target}
                onChange={(e) =>
                  onChange({ ...draft, book_target: e.target.value as FaSrLedgerBookType })
                }
              >
                {OPENING_BOOKS.map((book) => (
                  <option key={book.value} value={book.value}>
                    {book.label}
                  </option>
                ))}
              </NativeSelect>
            </OpeningField>
            <OpeningField label="Date" error={errors.date}>
              <Input
                type="date"
                className={cn(openingInputCls, errors.date && openingErrCls)}
                value={draft.advance_date}
                onChange={(e) => onChange({ ...draft, advance_date: e.target.value })}
              />
            </OpeningField>
          </div>
          <OpeningField label="Name" error={errors.name}>
            <Input
              className={cn(openingInputCls, errors.name && openingErrCls)}
              value={draft.name}
              onChange={(e) => onChange({ ...draft, name: e.target.value })}
            />
          </OpeningField>
          <OpeningField label="Outstanding Amount" error={errors.amount}>
            <DecimalInput
              className={cn(openingInputCls, errors.amount && openingErrCls)}
              value={draft.amount}
              onValue={(v) => onChange({ ...draft, amount: v })}
              placeholder="0.00"
            />
          </OpeningField>
          <div className="grid grid-cols-2 gap-3">
            <OpeningField label="Branch" error={errors.branch}>
              <SearchableSelect
                value={draft.branch_id}
                onChange={(v) => onChange({ ...draft, branch_id: v })}
                options={branchOptions}
                placeholder="Branch"
                searchThreshold={6}
                disabled={isBranchLocked}
                triggerClassName={errors.branch ? openingErrCls : undefined}
              />
            </OpeningField>
            <OpeningField label="Due Date">
              <Input
                type="date"
                className={openingInputCls}
                value={draft.due_date}
                onChange={(e) => onChange({ ...draft, due_date: e.target.value })}
              />
            </OpeningField>
          </div>
          <OpeningField label="Remark">
            <Input
              className={openingInputCls}
              value={draft.remark}
              onChange={(e) => onChange({ ...draft, remark: e.target.value })}
            />
          </OpeningField>
        </>
      ) : null}
    </OpeningDialogShell>
  );
}

export type OpeningSaleDraft = {
  id: string | null;
  coa_id: "2003" | "2037";
  jewellery_type: FaSrJewelleryType;
  branch_id: string;
  entry_date: string;
  customer_name: string;
  phone: string;
  amount: number | null;
  remark: string;
};

export function emptySaleDraft(branchId: string): OpeningSaleDraft {
  return {
    id: null,
    coa_id: "2003",
    jewellery_type: "diamond",
    branch_id: branchId,
    entry_date: openingToday(),
    customer_name: "",
    phone: "",
    amount: null,
    remark: "",
  };
}

export function saleDraftFromRow(row: FaSrOpeningSaleAdvance): OpeningSaleDraft {
  return {
    id: row.id,
    coa_id: row.coa_id,
    jewellery_type: row.jewellery_type,
    branch_id: row.branch_id ?? "",
    entry_date: row.entry_date,
    customer_name: row.customer_name ?? "",
    phone: row.phone ?? "",
    amount: row.total_receipt_amount,
    remark: row.remark ?? "",
  };
}

export function OpeningSaleAdvanceDialog({
  draft,
  branchOptions,
  isBranchLocked,
  saving,
  onChange,
  onClose,
  onSave,
}: {
  draft: OpeningSaleDraft | null;
  branchOptions: BranchOption[];
  isBranchLocked: boolean;
  saving: boolean;
  onChange: (draft: OpeningSaleDraft) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (draft) setErrors({});
  }, [draft?.id, draft === null]);

  const validate = () => {
    if (!draft) return false;
    const next: Record<string, string> = {};
    if (!draft.branch_id) next.branch = "Branch is required.";
    if (!draft.customer_name.trim()) next.customer = "Customer is required.";
    if (draft.amount == null || draft.amount <= 0) next.amount = "Amount must be greater than 0.";
    if (!draft.entry_date) next.date = "Date is required.";
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  return (
    <OpeningDialogShell
      open={!!draft}
      title={draft?.id ? "Edit Sale Advance Opening" : "Add Sale Advance Opening"}
      saving={saving}
      submitLabel={draft?.id ? "Save Changes" : "Add Sale Advance Opening"}
      onClose={onClose}
      onSave={() => {
        if (validate()) onSave();
      }}
    >
      {draft ? (
        <>
          <div className="grid grid-cols-2 gap-3">
            <OpeningField label="Book">
              <NativeSelect
                className="h-9"
                value={draft.coa_id}
                onChange={(e) =>
                  onChange({ ...draft, coa_id: e.target.value as "2003" | "2037" })
                }
              >
                <option value="2003">Cash Book</option>
                <option value="2037">Director Office Book</option>
              </NativeSelect>
            </OpeningField>
            <OpeningField label="Jewellery">
              <NativeSelect
                className="h-9"
                value={draft.jewellery_type}
                onChange={(e) =>
                  onChange({ ...draft, jewellery_type: e.target.value as FaSrJewelleryType })
                }
              >
                {SALE_ADVANCE_JEWELLERY_TYPES.map((item) => (
                  <option key={item.key} value={item.key}>
                    {item.label}
                  </option>
                ))}
              </NativeSelect>
            </OpeningField>
          </div>
          <OpeningField label="Customer" error={errors.customer}>
            <Input
              className={cn(openingInputCls, errors.customer && openingErrCls)}
              value={draft.customer_name}
              onChange={(e) => onChange({ ...draft, customer_name: e.target.value })}
            />
          </OpeningField>
          <div className="grid grid-cols-2 gap-3">
            <OpeningField label="Date" error={errors.date}>
              <Input
                type="date"
                className={cn(openingInputCls, errors.date && openingErrCls)}
                value={draft.entry_date}
                onChange={(e) => onChange({ ...draft, entry_date: e.target.value })}
              />
            </OpeningField>
            <OpeningField label="Phone">
              <Input
                className={openingInputCls}
                value={draft.phone}
                onChange={(e) => onChange({ ...draft, phone: e.target.value })}
              />
            </OpeningField>
          </div>
          <OpeningField label="Unused Amount" error={errors.amount}>
            <DecimalInput
              className={cn(openingInputCls, errors.amount && openingErrCls)}
              value={draft.amount}
              onValue={(v) => onChange({ ...draft, amount: v })}
              placeholder="0.00"
            />
          </OpeningField>
          <OpeningField label="Branch" error={errors.branch}>
            <SearchableSelect
              value={draft.branch_id}
              onChange={(v) => onChange({ ...draft, branch_id: v })}
              options={branchOptions}
              placeholder="Branch"
              searchThreshold={6}
              disabled={isBranchLocked}
              triggerClassName={errors.branch ? openingErrCls : undefined}
            />
          </OpeningField>
          <OpeningField label="Remark">
            <Input
              className={openingInputCls}
              value={draft.remark}
              onChange={(e) => onChange({ ...draft, remark: e.target.value })}
            />
          </OpeningField>
        </>
      ) : null}
    </OpeningDialogShell>
  );
}
