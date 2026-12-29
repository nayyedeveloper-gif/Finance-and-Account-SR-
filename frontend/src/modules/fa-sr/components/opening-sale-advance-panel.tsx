"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrBranches,
  useFaSrOpeningSaleAdvanceMutations,
  useFaSrOpeningSaleAdvances,
} from "@/modules/fa-sr/hooks";
import type { FaSrOpeningSaleAdvance } from "@/modules/fa-sr/types";
import {
  OpeningSaleAdvanceDialog,
  emptySaleDraft,
  saleDraftFromRow,
  type OpeningSaleDraft,
} from "@/modules/fa-sr/components/opening-entry-dialogs";
import { saleAdvanceJewelleryLabel } from "@/modules/fa-sr/jewellery-type-config";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import {
  OpeningRowActions,
  OpeningTh,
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

export function OpeningSaleAdvancePanel({
  onAddReady,
}: {
  onAddReady: (open: () => void) => void;
}) {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState(lockedBranchId ?? "");
  const [draft, setDraft] = useState<OpeningSaleDraft | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  useLockedBranchSelection(setBranchId);
  useEffect(() => {
    onAddReady(() => setDraft(emptySaleDraft(branchId || lockedBranchId || "")));
  }, [branchId, lockedBranchId, onAddReady]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchText.trim()), 300);
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrOpeningSaleAdvances({
    search: search || undefined,
    branchId: branchId || undefined,
  });
  const { data: branches } = useFaSrBranches();
  const { createRow, updateRow, deleteRow, loading: saving } = useFaSrOpeningSaleAdvanceMutations();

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
      coa_id: draft.coa_id,
      jewellery_type: draft.jewellery_type,
      entry_date: draft.entry_date,
      branch_id: draft.branch_id,
      customer_name: draft.customer_name.trim(),
      phone: draft.phone.trim() || null,
      amount: draft.amount,
      remark: draft.remark.trim() || null,
    };
    const res = draft.id ? await updateRow(draft.id, payload) : await createRow(payload);
    if (res !== null) {
      setDraft(null);
      refetch();
    }
  };

  const onDelete = async (row: FaSrOpeningSaleAdvance) => {
    if (
      !(await confirm({
        title: "Delete opening sale advance?",
        description: `${row.voucher_no} · ${row.customer_name ?? ""} · ${formatMoney(row.total_receipt_amount)} Ks`,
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
            placeholder="Customer / voucher / phone"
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
          label="UNUSED BALANCE"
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
              <OpeningTh label="Customer" />
              <OpeningTh label="Jewellery" />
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
                  No opening sale advances yet — add unused customer deposits here
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id} className="group">
                  <TableCell className="whitespace-nowrap text-sm">{row.voucher_no}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{row.entry_date}</TableCell>
                  <TableCell className="max-w-[180px]">
                    <TruncatedText className="text-sm">{row.customer_name ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {saleAdvanceJewelleryLabel(row.jewellery_type)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{row.branch_name ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm">
                    {formatMoney(row.total_receipt_amount)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium">
                    {formatMoney(row.balance_amount)}
                  </TableCell>
                  <TableCell className="sticky right-0 bg-background">
                    <OpeningRowActions
                      onEdit={() => setDraft(saleDraftFromRow(row))}
                      onDelete={() => onDelete(row)}
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <OpeningSaleAdvanceDialog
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
