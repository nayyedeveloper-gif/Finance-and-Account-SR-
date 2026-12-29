"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrBranches,
  useFaSrOpeningStock,
  useFaSrOpeningStockMutations,
} from "@/modules/fa-sr/hooks";
import type { FaSrOpeningStockMetal, FaSrOpeningStockRow } from "@/modules/fa-sr/types";
import {
  OpeningStockDialog,
  emptyStockDraft,
  stockDraftFromRow,
  type OpeningStockDraft,
} from "@/modules/fa-sr/components/opening-entry-dialogs";
import {
  OPENING_METALS,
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

export function OpeningStockPanel({
  onAddReady,
}: {
  onAddReady: (open: () => void) => void;
}) {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [metal, setMetal] = useState<FaSrOpeningStockMetal>("diamond");
  const [searchText, setSearchText] = useState("");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState(lockedBranchId ?? "");
  const [draft, setDraft] = useState<OpeningStockDraft | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  useLockedBranchSelection(setBranchId);
  useEffect(() => {
    onAddReady(() => setDraft(emptyStockDraft(branchId || lockedBranchId || "")));
  }, [branchId, lockedBranchId, onAddReady]);

  useEffect(() => {
    const t = setTimeout(() => setSearch(searchText.trim()), 300);
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrOpeningStock({
    metal,
    search: search || undefined,
    branchId: branchId || undefined,
  });
  const { data: branches } = useFaSrBranches();
  const { createRow, updateRow, deleteRow, loading: saving } = useFaSrOpeningStockMutations();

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
  const accessories = metal === "accessories";
  const hasFilters = !!(searchText || metal !== "diamond" || (!isBranchLocked && branchId));
  const cols = accessories ? 5 : 6;

  const onSave = async () => {
    if (!draft || draft.opening_qty == null) return;
    const payload = {
      metal,
      item_code: draft.item_code.trim() || null,
      item_name: draft.item_name.trim() || null,
      branch_id: draft.branch_id,
      opening_qty: draft.opening_qty,
      weight: draft.weight,
      opening_date: accessories ? draft.opening_date || null : null,
    };
    const res = draft.id ? await updateRow(draft.id, payload) : await createRow(payload);
    if (res !== null) {
      setDraft(null);
      refetch();
    }
  };

  const onDelete = async (row: FaSrOpeningStockRow) => {
    if (
      !(await confirm({
        title: "Remove stock opening?",
        description: `${row.item_code ?? ""} · opening ${row.opening_qty}`,
        confirmText: "Remove",
        cancelText: "Cancel",
        variant: "destructive",
      }))
    )
      return;
    const res = await deleteRow(row.id, metal, row.branch_id || branchId || undefined);
    if (res !== null) refetch();
  };

  return (
    <div className="space-y-4">
      <FilterBar>
        <FilterField label="Search">
          <Input
            className={openingInputCls}
            placeholder="Item code / name"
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
        <FilterField label="Metal">
          <SearchableSelect
            value={metal}
            onChange={(v) => {
              setMetal((v || "diamond") as FaSrOpeningStockMetal);
              setDraft(null);
            }}
            options={OPENING_METALS.map((item) => ({ value: item.value, label: item.label }))}
            searchThreshold={99}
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
                setMetal("diamond");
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
          label="OPENING QTY"
          value={String(data?.summary.opening_qty ?? 0)}
          tone="blue"
        />
      </KpiGrid>

      {data?.branch_required ? (
        <p className="text-sm text-muted-foreground">Select a branch to view accessory openings.</p>
      ) : null}

      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <OpeningTh label="Item Code" />
              <OpeningTh label="Item Name" />
              <OpeningTh label="Branch" />
              <OpeningTh label="Opening Qty" right />
              {!accessories ? <OpeningTh label="Weight (g)" right /> : null}
              <OpeningTh label="Actions" center sticky />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={cols} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : !rows.length ? (
              <TableRow>
                <TableCell colSpan={cols} className="py-10 text-center text-muted-foreground">
                  No stock openings yet — add go-live quantities here
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id} className="group">
                  <TableCell className="whitespace-nowrap text-sm">{row.item_code ?? "—"}</TableCell>
                  <TableCell className="max-w-[220px]">
                    <TruncatedText className="text-sm">{row.item_name ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{row.branch_name ?? "—"}</TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium">
                    {row.opening_qty}
                  </TableCell>
                  {!accessories ? (
                    <TableCell className="whitespace-nowrap text-right text-sm">
                      {row.weight ?? "—"}
                    </TableCell>
                  ) : null}
                  <TableCell className="sticky right-0 bg-background">
                    <OpeningRowActions
                      onEdit={() =>
                        setDraft(stockDraftFromRow(row, branchId || lockedBranchId || ""))
                      }
                      onDelete={() => onDelete(row)}
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <OpeningStockDialog
        draft={draft}
        metal={metal}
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
