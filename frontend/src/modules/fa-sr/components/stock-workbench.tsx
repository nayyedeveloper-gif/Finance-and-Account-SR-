"use client";

import { useEffect, useRef, useState } from "react";
import {
  useStockImportExport,
  useStockItemMutations,
  useStockItems,
} from "@/modules/fa-sr/hooks";
import type { StockItem, StockItemInput } from "@/modules/fa-sr/types";
import {
  emptyStockItemForm,
  serializeStockForm,
  StockItemFormFields,
  stockItemHeaderPills,
  stockItemToForm,
  withDiamondLedger,
  withSoldClosingBalance,
} from "@/modules/fa-sr/components/stock-item-form-fields";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { formatDate } from "@/lib/format";
import { getStockColumns, type StockColumn } from "@/modules/fa-sr/stock-columns";
import { cn } from "@/lib/utils";
import { NativeSelect } from "@/components/ui/native-select";

function formatMoney(value: number | null | undefined): string {
  if (value == null || Number.isNaN(Number(value))) return "—";
  return Number(value).toLocaleString("en-US");
}

function formatNum(value: number | null | undefined): string {
  if (value == null || Number.isNaN(Number(value))) return "—";
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 4 });
}

function formatCell(row: StockItem, col: StockColumn): string {
  // Inventory Out = 1 → Closing Qty / Gram / Amount always display as zero balance
  const sold = Number(row.inventory_out) === 1;
  const closingKeys = new Set(["closing_qty", "closing_gram", "closing_amount"]);
  const value =
    sold && closingKeys.has(String(col.key)) ? 0 : row[col.key];
  if (col.type === "date") {
    return value ? formatDate(String(value)) : "—";
  }
  if (col.type === "money") {
    return formatMoney(typeof value === "number" ? value : value == null ? null : Number(value));
  }
  if (col.type === "number") {
    return formatNum(typeof value === "number" ? value : value == null ? null : Number(value));
  }
  if (value == null || value === "") return "—";
  return String(value);
}

function exampleFormatFile(stockKey: string): { href: string; filename: string } {
  const filename = (() => {
    switch (stockKey) {
      case "gold":
        return "Example Gold Stock Inventory.xlsx";
      case "gold_shan_shan":
        return "Example Gold (Shan Shan) Stock Inventory.xlsx";
      case "platinum":
        return "Example Platinum Stock Inventory.xlsx";
      case "ac":
        return "Example AC Stock Inventory.xlsx";
      default:
        return "Example Diamond Stock Inventory.xlsx";
    }
  })();

  return {
    filename,
    href: `/fa-sr/${encodeURIComponent(filename)}`,
  };
}

export function StockWorkbench({
  stockKey,
  stockLabel,
  available,
  branchFilter = "",
  onBranchesLoaded,
}: {
  stockKey: string;
  stockLabel: string;
  available: boolean;
  branchFilter?: string;
  onBranchesLoaded?: (branches: string[]) => void;
}) {
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<StockItem | null>(null);
  const [form, setForm] = useState<StockItemInput>(emptyStockItemForm());
  const [formBaseline, setFormBaseline] = useState(() => serializeStockForm(emptyStockItemForm()));
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [exportFormat, setExportFormat] = useState<"xlsx" | "csv">("xlsx");
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSearch("");
    setDraftSearch("");
    setPage(1);
    setDialogOpen(false);
    setEditing(null);
    setDeleteId(null);
    setImportOpen(false);
    setImportFile(null);
    const empty = emptyStockItemForm();
    setForm(empty);
    setFormBaseline(serializeStockForm(empty));
  }, [stockKey]);

  // Type-to-search: debounce draft → applied search query (keep input mounted).
  useEffect(() => {
    const next = draftSearch.trim();
    const timer = window.setTimeout(() => setSearch(next), 350);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);

  useEffect(() => {
    setPage(1);
  }, [search, branchFilter]);

  const { data, loading, initialLoading, refetch } = useStockItems(
    available ? stockKey : null,
    { search, branch: branchFilter || undefined, page, perPage: 25 },
  );

  useEffect(() => {
    if (!onBranchesLoaded) return;
    onBranchesLoaded(data?.available_branches ?? []);
  }, [data?.available_branches, onBranchesLoaded]);
  const { createItem, updateItem, deleteItem, loading: mutating } = useStockItemMutations(stockKey);
  const { exportStock, importStock, busy: ioBusy } = useStockImportExport(stockKey);

  const columns = getStockColumns(stockKey);
  const rows = data?.data ?? [];
  const isDirty = serializeStockForm(form) !== formBaseline;
  const headerPills = stockItemHeaderPills(form);
  const exampleFormat = exampleFormatFile(stockKey);

  const prepareForm = (next: StockItemInput) => {
    if (stockKey === "diamond") return withDiamondLedger(next);
    if (stockKey === "ac") return next;
    return withSoldClosingBalance(next);
  };

  const openCreate = () => {
    const next = prepareForm(emptyStockItemForm());
    setEditing(null);
    setForm(next);
    setFormBaseline(serializeStockForm(next));
    setDialogOpen(true);
  };

  const openEdit = (item: StockItem) => {
    const next = prepareForm(stockItemToForm(item));
    setEditing(item);
    setForm(next);
    setFormBaseline(serializeStockForm(next));
    setDialogOpen(true);
  };

  const handleSubmit = async () => {
    if (!form.item_code?.trim()) return;
    const payload = prepareForm({ ...form, item_code: form.item_code.trim() });
    const result = editing
      ? await updateItem(editing.id, payload)
      : await createItem(payload);
    if (result) {
      setDialogOpen(false);
      refetch();
    }
  };

  const handleDelete = async () => {
    if (!deleteId) return;
    const result = await deleteItem(deleteId);
    if (result !== null) {
      setDeleteId(null);
      refetch();
    }
  };

  const handleImport = async () => {
    if (!importFile) return;
    const result = await importStock(importFile);
    if (result) {
      setImportOpen(false);
      setImportFile(null);
      setPage(1);
      refetch();
    }
  };

  if (!available) {
    return (
      <div className="rounded-lg border border-dashed px-6 py-16 text-center">
        <p className="text-base font-medium text-foreground">{stockLabel}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          This stock type is not set up yet.
        </p>
      </div>
    );
  }

  if (initialLoading) {
    return (
      <div className="flex items-center justify-center py-20">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const summary = data?.summary;
  const totalItems = summary?.total_items ?? data?.total ?? 0;
  const openingQty = summary?.opening_qty ?? 0;
  const closingQty = summary?.closing_qty ?? 0;

  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs text-muted-foreground">Total Items</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
            {totalItems.toLocaleString("en-US")}
          </p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs text-muted-foreground">Opening Qty</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
            {formatNum(openingQty)}
          </p>
        </div>
        <div className="rounded-lg border bg-card px-4 py-3">
          <p className="text-xs text-muted-foreground">Closing Qty</p>
          <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">
            {formatNum(closingQty)}
          </p>
        </div>
      </div>

      <Card>
        <CardHeader className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <CardTitle>{stockLabel}</CardTitle>
              <p className="text-sm text-muted-foreground">
                {totalItems.toLocaleString("en-US")} items
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input
                placeholder="Search code, name, customer…"
                value={draftSearch}
                onChange={(e) => setDraftSearch(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    const next = draftSearch.trim();
                    setPage(1);
                    setSearch(next);
                  }
                }}
                className="sm:w-56"
              />
              <NativeSelect
                className="h-9 w-[5.5rem] bg-card"
                value={exportFormat}
                onChange={(e) => setExportFormat(e.target.value as "xlsx" | "csv")}
                disabled={ioBusy}
                aria-label="Export format"
              >
                <option value="xlsx">Excel</option>
                <option value="csv">CSV</option>
              </NativeSelect>
              <Button
                variant="outline"
                onClick={() => exportStock(exportFormat)}
                disabled={ioBusy || mutating}
              >
                {ioBusy ? (
                  <Loader2 className="mr-1 h-4 w-4 animate-spin" />
                ) : (
                  <Download className="mr-1 h-4 w-4" />
                )}
                Export
              </Button>
              <Button
                variant="outline"
                onClick={() => setImportOpen(true)}
                disabled={ioBusy || mutating}
              >
                <Upload className="mr-1 h-4 w-4" />
                Import
              </Button>
              <Button onClick={openCreate} disabled={ioBusy}>
                <Plus className="mr-1 h-4 w-4" />
                Add
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="overflow-x-auto">
          {loading && (
            <div className="mb-3 flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Updating…
            </div>
          )}
          <Table>
            <TableHeader>
              <TableRow>
                {columns.map((col) => (
                  <TableHead
                    key={col.key}
                    className={
                      col.type === "number" || col.type === "money"
                        ? "whitespace-nowrap text-right"
                        : "whitespace-nowrap"
                    }
                  >
                    {col.label}
                  </TableHead>
                ))}
                <TableHead className="sticky right-0 bg-card text-right whitespace-nowrap">
                  Actions
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  {columns.map((col) => {
                    const text = formatCell(row, col);
                    return (
                      <TableCell
                        key={col.key}
                        className={
                          col.type === "number" || col.type === "money"
                            ? "whitespace-nowrap text-right"
                            : col.key === "item_code"
                              ? "whitespace-nowrap font-medium"
                              : "max-w-[220px] truncate whitespace-nowrap"
                        }
                        title={text !== "—" ? text : undefined}
                      >
                        {text}
                      </TableCell>
                    );
                  })}
                  <TableCell className="sticky right-0 bg-card text-right">
                    <div className="flex justify-end gap-1">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => openEdit(row)}
                        disabled={mutating}
                        aria-label="Edit"
                      >
                        <Pencil className="h-4 w-4" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={() => setDeleteId(row.id)}
                        disabled={mutating}
                        aria-label="Delete"
                      >
                        <Trash2 className="h-4 w-4 text-red-500" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
              {rows.length === 0 && (
                <TableRow>
                  <TableCell
                    colSpan={columns.length + 1}
                    className="py-10 text-center text-muted-foreground"
                  >
                    No stock items yet
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>

          <div className="mt-4 flex items-center justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Page {data?.current_page ?? 1} of {data?.last_page ?? 1}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                disabled={(data?.current_page ?? 1) <= 1 || loading}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                <ChevronLeft className="h-4 w-4" />
                Prev
              </Button>
              <Button
                variant="outline"
                size="sm"
                disabled={(data?.current_page ?? 1) >= (data?.last_page ?? 1) || loading}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          showCloseButton
          className={cn(
            "flex max-h-[92vh] w-full flex-col gap-0 overflow-hidden p-0 sm:max-w-5xl",
          )}
        >
          <DialogHeader className="sticky top-0 z-10 shrink-0 space-y-3 border-b bg-popover px-5 py-4 pr-12 text-left">
            <div className="space-y-1">
              <DialogTitle className="text-base sm:text-lg">
                {editing ? "Edit Stock Item" : "Add Stock Item"}
                {form.item_code?.trim() ? (
                  <span className="font-normal text-muted-foreground">
                    {" "}
                    · {form.item_code.trim()}
                    {form.item_name ? ` (${form.item_name})` : ""}
                  </span>
                ) : null}
              </DialogTitle>
              <DialogDescription className="sr-only">
                Stock item form for {stockLabel}
              </DialogDescription>
            </div>
            {headerPills.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {headerPills.map((pill) => (
                  <span
                    key={pill}
                    className="rounded-full border bg-muted/40 px-2.5 py-0.5 text-[11px] text-muted-foreground"
                  >
                    {pill}
                  </span>
                ))}
              </div>
            )}
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
            <StockItemFormFields
              stockKey={stockKey}
              form={form}
              setForm={setForm}
              isEditing={!!editing}
            />
          </div>

          <DialogFooter
            className={cn(
              "sticky bottom-0 z-10 m-0 shrink-0 rounded-none border-t bg-popover px-5 py-3 sm:justify-between",
            )}
          >
            <p className="text-xs text-muted-foreground sm:self-center">
              {isDirty ? "Unsaved changes" : editing ? "All changes saved" : "Ready to create"}
            </p>
            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <Button variant="outline" onClick={() => setDialogOpen(false)}>
                Cancel
              </Button>
              <Button onClick={handleSubmit} disabled={mutating || !form.item_code?.trim()}>
                {mutating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {editing ? "Update" : "Create"}
              </Button>
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Delete stock item</DialogTitle>
          </DialogHeader>
          <p className="text-sm text-muted-foreground">
            Are you sure you want to delete this item? This action cannot be undone.
          </p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteId(null)}>
              Cancel
            </Button>
            <Button variant="destructive" onClick={handleDelete} disabled={mutating}>
              {mutating && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Delete
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={importOpen}
        onOpenChange={(open) => {
          setImportOpen(open);
          if (!open) setImportFile(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Import {stockLabel}</DialogTitle>
            <DialogDescription>
              Upload an Excel file to add rows to the current {stockLabel} table.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg border bg-muted/30 px-3 py-3">
              <p className="text-sm text-foreground">
                Please use the {stockLabel} Excel format when importing your data.
                Each stock type has its own columns.
              </p>
              <a
                href={exampleFormat.href}
                download={exampleFormat.filename}
                className="mt-2 inline-flex items-center gap-1.5 text-sm font-medium text-primary underline-offset-4 hover:underline"
              >
                <Download className="h-3.5 w-3.5" />
                Download {exampleFormat.filename}
              </a>
            </div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
              className="hidden"
              onChange={(e) => setImportFile(e.target.files?.[0] ?? null)}
            />
            <Button
              type="button"
              variant="outline"
              className="w-full justify-start"
              onClick={() => fileInputRef.current?.click()}
              disabled={ioBusy}
            >
              <Upload className="mr-2 h-4 w-4" />
              {importFile ? importFile.name : "Choose Excel file…"}
            </Button>
            <p className="text-xs text-muted-foreground">
              New item codes are added. If an item code already exists, that row is
              updated — other existing rows stay in the table.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setImportOpen(false)} disabled={ioBusy}>
              Cancel
            </Button>
            <Button onClick={handleImport} disabled={ioBusy || !importFile}>
              {ioBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Import
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
