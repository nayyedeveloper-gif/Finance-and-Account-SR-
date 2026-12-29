"use client";

import { useEffect, useMemo, useState } from "react";
import { Loader2, Plus, Printer } from "lucide-react";
import {
  fetchAccessoryDocNo,
  useFaSrAccessoryBalance,
  useFaSrAccessoryDocuments,
  useFaSrAccessoryItems,
  useFaSrAccessoryMutations,
  useFaSrAccessoryStockFileIo,
  useFaSrBranches,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrAccessoryBalanceRow,
  FaSrAccessoryDocument,
  FaSrAccessoryDocumentLine,
  FaSrBranch,
} from "@/modules/fa-sr/types";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";
import { FaSrSideDrawer } from "@/modules/fa-sr/components/fa-sr-side-drawer";
import { DatePresetChips } from "@/modules/fa-sr/components/date-preset-chips";
import {
  rangeForPreset,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";
import {
  useInventoryBranchScope,
  useLockedBranchSelection,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { useAuthStore } from "@/lib/auth-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { KpiCard, KpiGrid } from "@/components/layout/kpi-grid";
import { PageHeader } from "@/components/layout/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TruncatedText } from "@/components/ui/truncated-text";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ALL_BRANCHES = "__all__";
const INNER_TABS = [
  { key: "balance", label: "Stock Balance" },
  { key: "grn", label: "Goods Received Note" },
  { key: "damage", label: "Damage" },
] as const;

type InnerTab = (typeof INNER_TABS)[number]["key"];

const fmtQty = (n: number | null | undefined) =>
  n == null ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 4 });
const fmtMoney = (n: number | null | undefined) =>
  n == null ? "—" : Number(n).toLocaleString("en-US", { maximumFractionDigits: 2 });
const branchLabel = (b: FaSrBranch): string => b.mtl_shop_no?.trim() || b.name;

const emptyLine = (): FaSrAccessoryDocumentLine => ({
  item_code: "",
  item_name: "",
  unit: "pcs",
  quantity: 1,
  unit_price: 0,
  amount: 0,
  remarks: "",
});

export function AccessoriesStockWorkbench() {
  const t = tStatic;
  const { lockedBranchId } = useInventoryBranchScope();
  const authUser = useAuthStore((s) => s.user);
  const canCreate =
    !!authUser?.is_super_admin ||
    (authUser?.permissions ?? []).includes("fa_sr.accessories_stock.create");
  const canUpdate =
    !!authUser?.is_super_admin ||
    (authUser?.permissions ?? []).includes("fa_sr.accessories_stock.update");

  const [inner, setInner] = useState<InnerTab>("balance");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState(lockedBranchId ?? "");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);
  const [docDialog, setDocDialog] = useState<{
    mode: "view" | "edit";
    row: FaSrAccessoryDocument | null;
  } | null>(null);
  const [printDoc, setPrintDoc] = useState<FaSrAccessoryDocument | null>(null);
  const [openingRow, setOpeningRow] = useState<FaSrAccessoryBalanceRow | null>(null);
  const [transferOpen, setTransferOpen] = useState(false);

  useLockedBranchSelection(setBranchId);
  const { data: branches } = useFaSrBranches();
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

  const dateRangeError =
    dateFrom && dateTo && dateTo < dateFrom
      ? "To date cannot be earlier than From date."
      : null;

  const filters = {
    search: search.trim() || undefined,
    branchId: branchId || undefined,
    dateFrom: dateRangeError ? undefined : dateFrom || undefined,
    dateTo: dateRangeError ? undefined : dateTo || undefined,
  };

  const balance = useFaSrAccessoryBalance(inner === "balance" ? filters : {});
  const documents = useFaSrAccessoryDocuments(
    inner === "balance" ? { docType: "__none__" } : { ...filters, docType: inner },
  );
  const items = useFaSrAccessoryItems({ branchId: branchId || undefined });
  const mutations = useFaSrAccessoryMutations();
  const io = useFaSrAccessoryStockFileIo();

  const rows = balance.data ?? [];
  const docs = inner === "balance" ? [] : documents.data ?? [];

  const applyPreset = (key: ReportDatePresetKey) => {
    const range = rangeForPreset(key);
    setDatePreset(key);
    setDateFrom(range.from);
    setDateTo(range.to);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        {INNER_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setInner(tab.key)}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              inner === tab.key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border/70 text-muted-foreground hover:bg-muted/50",
            )}
          >
            {tab.label}
          </button>
        ))}
      </div>

      <PageHeader
        title={trField("Accessories Stock")}
        subtitle={trField("Quantity stock for accessories and promotion gifts. Closing = Opening + Receipt − Issue − Damage.")}
        actions={
          <>
            {inner === "balance" ? (
              <ImportExportButtons
                busy={io.busy}
                onDownloadTemplate={() => io.downloadTemplate()}
                onImportFile={async (file) => {
                  const extra: Record<string, string> = {};
                  if (branchId) extra.branch_id = branchId;
                  const result = await io.importFile(file, extra);
                  if (result) await balance.refetch();
                }}
                onExport={() =>
                  io.exportFile("xlsx", {
                    ...(filters.search ? { search: filters.search } : {}),
                    ...(filters.branchId ? { branch_id: filters.branchId } : {}),
                    ...(filters.dateFrom ? { date_from: filters.dateFrom } : {}),
                    ...(filters.dateTo ? { date_to: filters.dateTo } : {}),
                  })
                }
              />
            ) : null}
            {inner === "balance" && canUpdate ? (
              <Button variant="outline" onClick={() => setTransferOpen(true)}>
                {trField("Transfer")}
              </Button>
            ) : null}
            {inner !== "balance" && canCreate ? (
              <Button onClick={() => setDocDialog({ mode: "edit", row: null })}>
                <Plus className="mr-1 h-4 w-4" />
                {inner === "grn" ? trField("New GRN") : trField("New Damage")}
              </Button>
            ) : null}
          </>
        }
      />

      <FilterBar>
        <FilterField label={t("common.search")} className="sm:col-span-2">
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={trField("Item code / name / document no")}
          />
        </FilterField>
        <FilterField label={trField("Warehouse")}>
          <Select
            value={branchId || ALL_BRANCHES}
            onValueChange={(v) => setBranchId(v === ALL_BRANCHES ? "" : v)}
            disabled={!!lockedBranchId}
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {!lockedBranchId ? <SelectItem value={ALL_BRANCHES}>{trField("All warehouses")}</SelectItem> : null}
              {branchOptions.map((b) => (
                <SelectItem key={b.value} value={b.value}>
                  {b.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label={trField("From")}>
          <Input
            type="date"
            value={dateFrom}
            onChange={(e) => {
              setDatePreset(null);
              setDateFrom(e.target.value);
            }}
          />
        </FilterField>
        <FilterField label={trField("To")}>
          <Input
            type="date"
            value={dateTo}
            onChange={(e) => {
              setDatePreset(null);
              setDateTo(e.target.value);
            }}
          />
        </FilterField>
        <div className="sm:col-span-2 md:col-span-3 lg:col-span-12">
          <DatePresetChips datePreset={datePreset} onPreset={applyPreset} />
          {dateRangeError ? <p className="mt-2 text-xs text-destructive">{dateRangeError}</p> : null}
        </div>
      </FilterBar>

      {inner === "balance" ? (
        <>
          <KpiGrid>
            <KpiCard label={trField("Closing Balance")} value={fmtQty(rows.reduce((s, r) => s + r.closing_balance, 0))} />
            <KpiCard label={trField("Closing Amount")} value={fmtMoney(rows.reduce((s, r) => s + r.closing_amount, 0))} unit="Ks" />
            <KpiCard label={trField("Receipt")} value={fmtQty(rows.reduce((s, r) => s + r.receipt, 0))} />
            <KpiCard label={trField("Issue")} value={fmtQty(rows.reduce((s, r) => s + r.issue, 0))} />
          </KpiGrid>
          <div className="overflow-x-auto rounded-xl border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item Code</TableHead>
                  <TableHead>Item Category</TableHead>
                  <TableHead className="text-right">Opening Balance</TableHead>
                  <TableHead className="text-right">Receipt</TableHead>
                  <TableHead className="text-right">Issue</TableHead>
                  <TableHead className="text-right">Damage</TableHead>
                  <TableHead className="text-right">Closing Balance</TableHead>
                  <TableHead className="text-right">Price</TableHead>
                  <TableHead className="text-right">Closing Amount</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {balance.initialLoading ? (
                  <TableRow>
                    <TableCell colSpan={10} className="py-12 text-center text-muted-foreground">
                      <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                      {t("common.loading")}
                    </TableCell>
                  </TableRow>
                ) : rows.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={10} className="py-12 text-center text-muted-foreground">
                      {trField("No accessory items")}
                    </TableCell>
                  </TableRow>
                ) : (
                  rows.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="font-medium">{row.item_code}</TableCell>
                      <TableCell className="max-w-[16rem]">
                        <TruncatedText>{row.item_name}</TruncatedText>
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{fmtQty(row.opening_balance)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtQty(row.receipt)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtQty(row.issue)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtQty(row.damage)}</TableCell>
                      <TableCell className="text-right tabular-nums font-medium">{fmtQty(row.closing_balance)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtMoney(row.price)}</TableCell>
                      <TableCell className="text-right tabular-nums">{fmtMoney(row.closing_amount)}</TableCell>
                      <TableCell>
                        {canUpdate ? (
                          <Button variant="ghost" size="sm" onClick={() => setOpeningRow(row)}>
                            {trField("Opening")}
                          </Button>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>
        </>
      ) : (
        <div className="overflow-x-auto rounded-xl border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Date</TableHead>
                <TableHead>Doc No</TableHead>
                <TableHead>Warehouse</TableHead>
                <TableHead>Items</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {documents.initialLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    {t("common.loading")}
                  </TableCell>
                </TableRow>
              ) : docs.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                    {trField("No documents")}
                  </TableCell>
                </TableRow>
              ) : (
                docs.map((doc) => (
                  <TableRow key={doc.id}>
                    <TableCell>{doc.doc_date?.slice(0, 10)}</TableCell>
                    <TableCell className="font-medium">{doc.doc_no}</TableCell>
                    <TableCell>{doc.branch_name || "—"}</TableCell>
                    <TableCell className="max-w-[16rem]">
                      <TruncatedText>
                        {doc.lines.map((line) => `${line.item_code} × ${line.quantity}`).join(", ")}
                      </TruncatedText>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtQty(doc.lines.reduce((s, line) => s + Number(line.quantity), 0))}
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {fmtMoney(doc.lines.reduce((s, line) => s + Number(line.amount), 0))}
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <CrudRowActions
                          disabled={mutations.loading}
                          onView={() => setDocDialog({ mode: "view", row: doc })}
                          onEdit={() => setDocDialog({ mode: "edit", row: doc })}
                          onDelete={async () => {
                            const ok = await mutations.deleteDocument(doc.id);
                            if (ok) {
                              await documents.refetch();
                              await balance.refetch();
                            }
                          }}
                        />
                        <Button variant="ghost" size="icon-sm" onClick={() => setPrintDoc(doc)} aria-label="Print">
                          <Printer className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
      )}

      <OpeningDialog
        row={openingRow}
        branchId={branchId}
        busy={mutations.loading}
        onClose={() => setOpeningRow(null)}
        onSave={async (payload) => {
          const ok = await mutations.saveOpening(payload);
          if (ok) {
            setOpeningRow(null);
            await balance.refetch();
          }
        }}
      />

      <DocumentDialog
        open={!!docDialog}
        mode={docDialog?.mode ?? "edit"}
        docType={inner === "damage" ? "damage" : "grn"}
        row={docDialog?.row ?? null}
        branches={branches ?? []}
        items={items.data ?? []}
        defaultBranchId={branchId}
        busy={mutations.loading}
        onClose={() => setDocDialog(null)}
        onSave={async (payload, id) => {
          const saved = id
            ? await mutations.updateDocument(id, payload)
            : await mutations.createDocument(payload);
          if (saved) {
            setDocDialog(null);
            await documents.refetch();
            await balance.refetch();
          }
        }}
      />

      <TransferDialog
        open={transferOpen}
        branches={branches ?? []}
        items={items.data ?? []}
        defaultFrom={branchId}
        busy={mutations.loading}
        onClose={() => setTransferOpen(false)}
        onSave={async (payload) => {
          const saved = await mutations.createTransfer(payload);
          if (saved) {
            setTransferOpen(false);
            await balance.refetch();
          }
        }}
      />

      <PrintDialog doc={printDoc} onClose={() => setPrintDoc(null)} />
    </div>
  );
}

function OpeningDialog({
  row,
  branchId,
  busy,
  onClose,
  onSave,
}: {
  row: FaSrAccessoryBalanceRow | null;
  branchId: string;
  busy: boolean;
  onClose: () => void;
  onSave: (payload: {
    item_code: string;
    branch_id: string;
    opening_balance: number;
    price?: number | null;
  }) => Promise<void>;
}) {
  const [qty, setQty] = useState("0");
  const [price, setPrice] = useState("0");
  useEffect(() => {
    if (!row) return;
    setQty(String(row.opening_balance ?? 0));
    setPrice(String(row.price ?? 0));
  }, [row]);

  return (
    <FaSrSideDrawer
      open={!!row}
      onClose={onClose}
      kicker={trField("Accessories Stock")}
      title={trField("Opening quantity")}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {trField("Cancel")}
          </Button>
          <Button
            disabled={busy || !row || !branchId}
            onClick={() =>
              row &&
              onSave({
                item_code: row.item_code,
                branch_id: branchId,
                opening_balance: Number(qty) || 0,
                price: Number(price) || 0,
              })
            }
          >
            {trField("Save")}
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-muted-foreground">
          {row?.item_code} · {row?.item_name}
        </p>
        {!branchId ? (
          <p className="text-sm text-destructive">{trField("Select a warehouse before saving an opening quantity.")}</p>
        ) : null}
        <FilterField label={trField("Opening Balance")}>
          <Input value={qty} onChange={(e) => setQty(e.target.value)} />
        </FilterField>
        <FilterField label={trField("Price")}>
          <Input value={price} onChange={(e) => setPrice(e.target.value)} />
        </FilterField>
      </div>
    </FaSrSideDrawer>
  );
}

function DocumentDialog({
  open,
  mode,
  docType,
  row,
  branches,
  items,
  defaultBranchId,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  mode: "view" | "edit";
  docType: "grn" | "damage";
  row: FaSrAccessoryDocument | null;
  branches: FaSrBranch[];
  items: Array<{ item_code: string; item_name: string; unit: string; price: number }>;
  defaultBranchId: string;
  busy: boolean;
  onClose: () => void;
  onSave: (payload: {
    doc_type: "grn" | "damage";
    doc_no: string;
    doc_date: string;
    branch_id: string;
    from_branch_id?: string | null;
    to_branch_id?: string | null;
    descriptions?: string | null;
    remarks?: string | null;
    lines: FaSrAccessoryDocumentLine[];
  }, id?: string) => Promise<void>;
}) {
  const readOnly = mode === "view";
  const [docNo, setDocNo] = useState("");
  const [docDate, setDocDate] = useState("");
  const [branchId, setBranchId] = useState("");
  const [fromBranchId, setFromBranchId] = useState("");
  const [descriptions, setDescriptions] = useState("");
  const [remarks, setRemarks] = useState("");
  const [lines, setLines] = useState<FaSrAccessoryDocumentLine[]>([emptyLine()]);

  useEffect(() => {
    if (!open) return;
    const today = new Date().toISOString().slice(0, 10);
    if (row) {
      setDocNo(row.doc_no);
      setDocDate(row.doc_date?.slice(0, 10) ?? today);
      setBranchId(row.branch_id ?? defaultBranchId);
      setFromBranchId(row.from_branch_id ?? "");
      setDescriptions(row.descriptions ?? "");
      setRemarks(row.remarks ?? "");
      setLines(row.lines.length ? row.lines : [emptyLine()]);
      return;
    }
    setDocDate(today);
    setBranchId(defaultBranchId);
    setFromBranchId("");
    setDescriptions("");
    setRemarks("");
    setLines([emptyLine()]);
    void fetchAccessoryDocNo(docType, today).then((no) => setDocNo(no ?? ""));
  }, [open, row, docType, defaultBranchId]);

  const updateLine = (index: number, patch: Partial<FaSrAccessoryDocumentLine>) => {
    setLines((cur) =>
      cur.map((line, i) => {
        if (i !== index) return line;
        const next = { ...line, ...patch };
        if (patch.item_code) {
          const item = items.find((it) => it.item_code === patch.item_code);
          if (item) {
            next.item_name = item.item_name;
            next.unit = item.unit;
            if (!patch.unit_price) next.unit_price = item.price;
          }
        }
        next.amount = Number(next.quantity || 0) * Number(next.unit_price || 0);
        return next;
      }),
    );
  };

  const docTitle = docType === "grn" ? trField("Goods Received Note") : trField("Damage");
  const title = row
    ? `${readOnly ? trField("View") : trField("Edit")} — ${docNo || row.doc_no}`
    : `+ ${docType === "grn" ? trField("New GRN") : trField("New Damage")}`;

  return (
    <FaSrSideDrawer
      open={open}
      onClose={onClose}
      kicker={docTitle}
      title={title}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {readOnly ? trField("Close") : trField("Cancel")}
          </Button>
          {!readOnly ? (
            <Button
              disabled={busy}
              onClick={() => {
                if (!branchId || !docNo || !docDate) {
                  toast.error(trField("Date, document number, and warehouse are required."));
                  return;
                }
                void onSave(
                  {
                    doc_type: docType,
                    doc_no: docNo,
                    doc_date: docDate,
                    branch_id: branchId,
                    from_branch_id: docType === "grn" ? fromBranchId || null : null,
                    to_branch_id: docType === "grn" ? branchId : null,
                    descriptions,
                    remarks,
                    lines,
                  },
                  row?.id,
                );
              }}
            >
              {trField("Save")}
            </Button>
          ) : null}
        </>
      }
    >
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <FilterField label={trField("Date")}>
            <Input type="date" value={docDate} disabled={readOnly} onChange={(e) => setDocDate(e.target.value)} />
          </FilterField>
          <FilterField label={trField("Doc No")}>
            <Input value={docNo} disabled={readOnly} onChange={(e) => setDocNo(e.target.value)} />
          </FilterField>
          {docType === "grn" ? (
            <FilterField label={trField("From Warehouse")}>
              <Select value={fromBranchId || "__none__"} onValueChange={(v) => setFromBranchId(v === "__none__" ? "" : v)} disabled={readOnly}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{trField("External receipt")}</SelectItem>
                  {branches.map((b) => (
                    <SelectItem key={b.id} value={b.id}>
                      {branchLabel(b)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </FilterField>
          ) : null}
          <FilterField label={docType === "grn" ? trField("To Warehouse") : trField("Warehouse")}>
            <Select value={branchId} onValueChange={setBranchId} disabled={readOnly}>
              <SelectTrigger>
                <SelectValue placeholder={trField("Select warehouse")} />
              </SelectTrigger>
              <SelectContent>
                {branches.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {branchLabel(b)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
          <FilterField label={trField("Descriptions")} className="sm:col-span-2">
            <Input value={descriptions} disabled={readOnly} onChange={(e) => setDescriptions(e.target.value)} />
          </FilterField>
          <FilterField label={trField("Remarks")} className="sm:col-span-2">
            <Input value={remarks} disabled={readOnly} onChange={(e) => setRemarks(e.target.value)} />
          </FilterField>
        </div>
        <div className="space-y-2">
          {lines.map((line, index) => (
            <div key={index} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-6">
              <Select
                value={line.item_code || "__none__"}
                onValueChange={(v) => updateLine(index, { item_code: v === "__none__" ? "" : v })}
                disabled={readOnly}
              >
                <SelectTrigger className="sm:col-span-2">
                  <SelectValue placeholder={trField("Item")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">{trField("Select item")}</SelectItem>
                  {items.map((item) => (
                    <SelectItem key={item.item_code} value={item.item_code}>
                      {item.item_code} · {item.item_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Input
                type="number"
                value={line.quantity}
                disabled={readOnly}
                onChange={(e) => updateLine(index, { quantity: Number(e.target.value) })}
              />
              <Input
                type="number"
                value={line.unit_price}
                disabled={readOnly}
                onChange={(e) => updateLine(index, { unit_price: Number(e.target.value) })}
              />
              <Input value={line.unit ?? ""} disabled={readOnly} onChange={(e) => updateLine(index, { unit: e.target.value })} />
              <div className="flex items-center justify-between text-sm tabular-nums">
                {fmtMoney(line.amount)}
                {!readOnly && lines.length > 1 ? (
                  <Button variant="ghost" size="sm" onClick={() => setLines((cur) => cur.filter((_, i) => i !== index))}>
                    {trField("Remove")}
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
          {!readOnly ? (
            <Button variant="outline" size="sm" onClick={() => setLines((cur) => [...cur, emptyLine()])}>
              {trField("Add line")}
            </Button>
          ) : null}
        </div>
      </div>
    </FaSrSideDrawer>
  );
}

function TransferDialog({
  open,
  branches,
  items,
  defaultFrom,
  busy,
  onClose,
  onSave,
}: {
  open: boolean;
  branches: FaSrBranch[];
  items: Array<{ item_code: string; item_name: string }>;
  defaultFrom: string;
  busy: boolean;
  onClose: () => void;
  onSave: (payload: {
    doc_date: string;
    from_branch_id: string;
    to_branch_id: string;
    remarks?: string | null;
    lines: Array<{ item_code: string; quantity: number }>;
  }) => Promise<void>;
}) {
  const [docDate, setDocDate] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [itemCode, setItemCode] = useState("");
  const [qty, setQty] = useState("1");
  const [remarks, setRemarks] = useState("");

  useEffect(() => {
    if (!open) return;
    setDocDate(new Date().toISOString().slice(0, 10));
    setFromId(defaultFrom);
    setToId("");
    setItemCode("");
    setQty("1");
    setRemarks("");
  }, [open, defaultFrom]);

  return (
    <FaSrSideDrawer
      open={open}
      onClose={onClose}
      kicker={trField("Accessories Stock")}
      title={trField("Transfer accessories")}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {trField("Cancel")}
          </Button>
          <Button
            disabled={busy}
            onClick={() =>
              onSave({
                doc_date: docDate,
                from_branch_id: fromId,
                to_branch_id: toId,
                remarks,
                lines: [{ item_code: itemCode, quantity: Number(qty) || 0 }],
              })
            }
          >
            {trField("Save")}
          </Button>
        </>
      }
    >
      <div className="grid gap-3">
        <FilterField label={trField("Date")}>
          <Input type="date" value={docDate} onChange={(e) => setDocDate(e.target.value)} />
        </FilterField>
        <FilterField label={trField("From Warehouse")}>
          <Select value={fromId} onValueChange={setFromId}>
            <SelectTrigger>
              <SelectValue placeholder={trField("From")} />
            </SelectTrigger>
            <SelectContent>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {branchLabel(b)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label={trField("To Warehouse")}>
          <Select value={toId} onValueChange={setToId}>
            <SelectTrigger>
              <SelectValue placeholder={trField("To")} />
            </SelectTrigger>
            <SelectContent>
              {branches.map((b) => (
                <SelectItem key={b.id} value={b.id}>
                  {branchLabel(b)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label={trField("Item")}>
          <Select value={itemCode} onValueChange={setItemCode}>
            <SelectTrigger>
              <SelectValue placeholder={trField("Select item")} />
            </SelectTrigger>
            <SelectContent>
              {items.map((item) => (
                <SelectItem key={item.item_code} value={item.item_code}>
                  {item.item_code} · {item.item_name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </FilterField>
        <FilterField label={trField("Quantity")}>
          <Input value={qty} onChange={(e) => setQty(e.target.value)} />
        </FilterField>
        <FilterField label={trField("Remarks")}>
          <Input value={remarks} onChange={(e) => setRemarks(e.target.value)} />
        </FilterField>
      </div>
    </FaSrSideDrawer>
  );
}

function PrintDialog({ doc, onClose }: { doc: FaSrAccessoryDocument | null; onClose: () => void }) {
  if (!doc) return null;
  const title = doc.doc_type === "damage" ? "DAMAGE" : "GOODS RECEIVED NOTE";
  return (
    <FaSrSideDrawer
      open={!!doc}
      onClose={onClose}
      kicker={trField("Accessories Stock")}
      title={title}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            {trField("Close")}
          </Button>
          <Button
            onClick={() => {
              const node = document.getElementById("accessory-print-note");
              if (!node) return;
              const win = window.open("", "_blank", "width=900,height=700");
              if (!win) return;
              win.document.write(`<html><head><title>${title}</title></head><body>${node.innerHTML}</body></html>`);
              win.document.close();
              win.focus();
              win.print();
            }}
          >
            <Printer className="mr-1 h-4 w-4" />
            {trField("Print")}
          </Button>
        </>
      }
    >
      <div id="accessory-print-note" className="space-y-3 text-sm">
          <div className="flex justify-between">
            <div>
              {doc.doc_type === "damage" ? "DM No" : "GRN No"} {doc.doc_no}
            </div>
            <div>Date {doc.doc_date?.slice(0, 10)}</div>
          </div>
          <div className="flex justify-between">
            <div>From Warehouse {doc.from_branch_name || "—"}</div>
            <div>
              {doc.doc_type === "damage" ? "Warehouse" : "To Warehouse"} {doc.to_branch_name || doc.branch_name || "—"}
            </div>
          </div>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>No</TableHead>
                <TableHead>Description</TableHead>
                <TableHead>Item code</TableHead>
                <TableHead>Item Category</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Unit price</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                <TableHead>Remarks</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {doc.lines.map((line, i) => (
                <TableRow key={line.id ?? i}>
                  <TableCell>{i + 1}</TableCell>
                  <TableCell>{doc.descriptions || line.item_name}</TableCell>
                  <TableCell>{line.item_code}</TableCell>
                  <TableCell>{line.item_name}</TableCell>
                  <TableCell>{line.unit}</TableCell>
                  <TableCell className="text-right">{fmtQty(line.quantity)}</TableCell>
                  <TableCell className="text-right">{fmtMoney(line.unit_price)}</TableCell>
                  <TableCell className="text-right">{fmtMoney(line.amount)}</TableCell>
                  <TableCell>{line.remarks || doc.remarks || "—"}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
      </div>
    </FaSrSideDrawer>
  );
}
