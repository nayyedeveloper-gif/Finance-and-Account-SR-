"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrBranches,
  useFaSrOpeningAdvanceMutations,
  useFaSrOpeningAdvances,
} from "@/modules/fa-sr/hooks";
import type { FaSrOpeningAdvance } from "@/modules/fa-sr/types";
import {
  OpeningAdvanceDialog,
  advanceDraftFromRow,
  emptyAdvanceDraft,
  type OpeningAdvanceDraft,
} from "@/modules/fa-sr/components/opening-entry-dialogs";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import {
  OpeningRowActions,
  OpeningTh,
  openingBookLabel,
  openingBranchLabel,
  openingInputCls,
} from "@/modules/fa-sr/components/opening-setup-shared";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { KpiCard, KpiGrid } from "@/components/layout/kpi-grid";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TruncatedText } from "@/components/ui/truncated-text";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Loader2, RotateCcw } from "lucide-react";
import {
  useInventoryBranchScope,
  useLockedBranchSelection,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";

export function OpeningAdvancePanel({
  onAddReady,
}: {
  onAddReady: (open: () => void) => void;
}) {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState(lockedBranchId ?? "");
  const [draft, setDraft] = useState<OpeningAdvanceDraft | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  useLockedBranchSelection(setBranchId);
  useEffect(() => {
    onAddReady(() => setDraft(emptyAdvanceDraft(branchId || lockedBranchId || "")));
  }, [branchId, lockedBranchId, onAddReady]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchText.trim()), 300);
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrOpeningAdvances({
    search: search || undefined,
    branchId: branchId || undefined,
  });
  const { data: branches } = useFaSrBranches();
  const { createRow, updateRow, deleteRow, loading: saving } = useFaSrOpeningAdvanceMutations();

  const branchOptions = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? []).map((b) => ({
          value: b.id,
          label: openingBranchLabel(b),
          searchKeywords: `${b.name} ${b.code ?? ""}`,
        })),
      [branches],
    ),
  );

  const rows = data?.rows ?? [];
  const hasFilters = !!(searchText || (!isBranchLocked && branchId));

  const onSave = async () => {
    if (!draft || draft.amount == null) return;
    const payload = {
      book_target: draft.book_target,
      branch_id: draft.branch_id,
      advance_date: draft.advance_date,
      name: draft.name.trim(),
      amount: draft.amount,
      due_date: draft.due_date || null,
      remark: draft.remark.trim() || null,
    };
    const res = draft.id ? await updateRow(draft.id, payload) : await createRow(payload);
    if (res !== null) {
      setDraft(null);
      refetch();
    }
  };

  const onDelete = async (row: FaSrOpeningAdvance) => {
    if (
      !(await confirm({
        title: "Delete opening advance?",
        description: `${row.advance_vr} · ${row.name} · ${formatMoney(row.advance_amount)} Ks`,
        confirmText: "Delete",
        cancelText: "Cancel",
        variant: "destructive",
      }))
    )
      return;
    const res = await deleteRow(row.id);
    if (res !== null) refetch();
  };

  return (
    <div className="space-y-4">
      <FilterBar>
        <FilterField label="Search">
          <Input
            className={openingInputCls}
            placeholder="Name / voucher / remark"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </FilterField>
        <FilterField label="Branch">
          <SearchableSelect
            value={branchId}
            onChange={setBranchId}
            options={branchOptions}
            placeholder="All"
            searchThreshold={6}
            disabled={isBranchLocked}
          />
        </FilterField>
        {hasFilters ? (
          <div className="flex justify-end">
            <Button
              size="sm"
              variant="outline"
              className="h-9 shrink-0"
              onClick={() => {
                setSearchText("");
                if (!isBranchLocked) setBranchId("");
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              Reset
            </Button>
          </div>
        ) : null}
      </FilterBar>

      <KpiGrid columns={4}>
        <KpiCard
          label="OUTSTANDING"
          value={formatMoney(data?.summary.total_balance ?? 0)}
          unit="Ks"
          tone="blue"
        />
      </KpiGrid>

      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <OpeningTh label="Voucher" />
              <OpeningTh label="Date" />
              <OpeningTh label="Name" />
              <OpeningTh label="Book" />
              <OpeningTh label="Branch" />
              <OpeningTh label="Amount" right />
              <OpeningTh label="Balance" right />
              <OpeningTh label="Actions" center sticky />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : !rows.length ? (
              <TableRow>
                <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                  No opening advances yet — add outstanding staff advances here
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id} className="group">
                  <TableCell className="whitespace-nowrap text-sm">{row.advance_vr}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{row.advance_date ?? "—"}</TableCell>
                  <TableCell className="max-w-[180px]">
                    <TruncatedText className="text-sm">{row.name}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {openingBookLabel(row.book_target)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{row.branch_name ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm">
                    {formatMoney(row.advance_amount)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium">
                    {formatMoney(row.balance)}
                  </TableCell>
                  <TableCell className="sticky right-0 bg-background">
                    <OpeningRowActions
                      onEdit={() => setDraft(advanceDraftFromRow(row))}
                      onDelete={() => onDelete(row)}
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <OpeningAdvanceDialog
        draft={draft}
        branchOptions={branchOptions}
        isBranchLocked={isBranchLocked}
        saving={saving}
        onChange={setDraft}
        onClose={() => setDraft(null)}
        onSave={onSave}
      />
      {confirmDialog}
    </div>
  );
}
