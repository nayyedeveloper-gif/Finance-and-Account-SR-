"use client";

import { Fragment, useEffect, useMemo, useState } from "react";
import {
  BookOpen,
  ChevronDown,
  Eye,
  FileSpreadsheet,
  Loader2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { KpiCard, KpiGrid } from "@/components/layout/kpi-grid";
import { PageHeader } from "@/components/layout/page-header";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TruncatedText } from "@/components/ui/truncated-text";
import {
  exportFaSrLedgerEntries,
  useFaSrAccountingMasters,
  useFaSrBranches,
  useFaSrLedgerEntries,
  type LedgerFilters,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrLedgerBookType,
  FaSrLedgerEntry,
} from "@/modules/fa-sr/types";
import {
  SalesInvoiceDrawer,
  type SalesInvoiceDrawerRequest,
} from "@/modules/fa-sr/components/sales-invoice-drawer";
import {
  SaleAdvanceVoucherDrawer,
  type SaleAdvanceDrawerRequest,
} from "@/modules/fa-sr/components/sale-advance-voucher-drawer";
import {
  AccountReceivableDrawer,
  type AccountReceivableDrawerRequest,
} from "@/modules/fa-sr/components/account-receivable-drawer";
import {
  VoucherDrawer,
  type VoucherDrawerRequest,
} from "@/modules/fa-sr/components/voucher-drawer";
import { trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import {
  useInventoryBranchScope,
  useLockedBranchFilters,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { DatePresetChips } from "@/modules/fa-sr/components/date-preset-chips";
import {
  rangeForPreset,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const ALL = "__all__";

const EXPORT_COLUMNS = [
  { key: "branch_name", label: "Branch" },
  { key: "entry_date", label: "Date" },
  { key: "voucher_no", label: "Voucher No" },
  { key: "product_code_ref", label: "Product Code/ Reference" },
  { key: "customer_name", label: "Customer Name" },
  { key: "descriptions", label: "Descriptions" },
  { key: "coa_id", label: "COA ID" },
  { key: "coa_name", label: "COA Name" },
  { key: "method", label: "Method" },
  { key: "bank_code", label: "Bank Code" },
  { key: "bank_name", label: "Bank Name" },
  { key: "holder_name", label: "Holder Name" },
  { key: "bank_account", label: "Bank Account" },
  { key: "receipt_amount", label: "Receipt" },
  { key: "payment_amount", label: "Payment" },
  { key: "remark", label: "Remark" },
  { key: "for_cash_flow", label: "For Cash Flow" },
  { key: "transaction_type", label: "Transaction Type" },
  { key: "daily_opening", label: "Opening Balance" },
  { key: "balance", label: "Balance" },
] as const;

const DEFAULT_COLUMNS = EXPORT_COLUMNS.slice(0, 17).map((c) => c.key);

const PAYMENT_TABS = [
  { key: "all", label: "All Transactions" },
  { key: "cash", label: "Cash" },
  { key: "bank", label: "Bank" },
  { key: "sale_advance", label: "Sale Advance" },
  { key: "account_receivable", label: "Account Receivable" },
] as const;


const fmtMoney = (n: number | null | undefined) =>
  n == null
    ? "—"
    : Number(n).toLocaleString("en-US", {
        minimumFractionDigits: 0,
        maximumFractionDigits: 2,
      });

const METHOD_BADGE: Record<string, string> = {
  Cash: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  Bank: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
  Currency: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
};

interface Props {
  bookType: FaSrLedgerBookType;
  title: string;
  description?: string;
}

export function LedgerBookView({ bookType, title, description }: Props) {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const { data: branches } = useFaSrBranches();
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");

  // Filter drafts (inputs) vs applied filters (query) — applied live with a
  // short debounce so typing/selecting re-queries automatically.
  const [draft, setDraft] = useState<LedgerFilters>({});
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(null);

  useLockedBranchFilters(setDraft);
  const [applied, setApplied] = useState<LedgerFilters>({});

  useEffect(() => {
    const timer = window.setTimeout(() => setApplied({ ...draft }), 300);
    return () => window.clearTimeout(timer);
  }, [draft]);
  const [paymentTab, setPaymentTab] = useState<string>("all");

  const filters = useMemo(
    () => ({ ...applied, paymentTab }),
    [applied, paymentTab],
  );
  const { data, loading, refetch } = useFaSrLedgerEntries(bookType, filters);

  const [invoiceReq, setInvoiceReq] = useState<SalesInvoiceDrawerRequest | null>(null);
  const [advanceReq, setAdvanceReq] = useState<SaleAdvanceDrawerRequest | null>(null);
  const [arReq, setArReq] = useState<AccountReceivableDrawerRequest | null>(null);
  const [voucherReq, setVoucherReq] = useState<
    (VoucherDrawerRequest & { kind: "receipt" | "payment" }) | null
  >(null);

  const [exportOpen, setExportOpen] = useState(false);
  const [columns, setColumns] = useState<string[]>([...DEFAULT_COLUMNS]);
  const [exporting, setExporting] = useState(false);

  const branchLabel = (b: FaSrBranch): string => b.mtl_shop_no?.trim() || b.name;

  const branchById = useMemo(
    () => new Map((branches ?? []).map((b) => [b.id, b])),
    [branches],
  );

  const branchOptions = useScopedBranchOptions(
    useMemo(
      () => (branches ?? []).map((b) => ({ value: b.id, label: branchLabel(b) })),
      // eslint-disable-next-line react-hooks/exhaustive-deps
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
        })),
    [coaRows],
  );

  const hasFilters =
    !!applied.search ||
    !!applied.branchId ||

    !!applied.coaId ||
    !!applied.dateFrom ||
    !!applied.dateTo;

  const resetFilters = () => {
    const base = lockedBranchId ? { branchId: lockedBranchId } : {};
    setDraft(base);
    setApplied(base);
    setPaymentTab("all");
    setDatePreset(null);
  };

  const applyDatePreset = (key: ReportDatePresetKey) => {
    const range = rangeForPreset(key);
    setDatePreset(key);
    setDraft((d) => ({ ...d, dateFrom: range.from, dateTo: range.to }));
  };

  const toggleColumn = (key: string) =>
    setColumns((cols) =>
      cols.includes(key) ? cols.filter((c) => c !== key) : [...cols, key],
    );

  const exportExcel = async () => {
    if (!columns.length) return;
    setExporting(true);
    try {
      await exportFaSrLedgerEntries(bookType, filters, columns);
    } finally {
      setExporting(false);
    }
  };

  const openVoucher = (entry: FaSrLedgerEntry) => {
    if (entry.source_type === "sale_invoice" && entry.source_id) {
      setInvoiceReq({ id: entry.source_id, mode: "view" });
    } else if (entry.source_type === "sale_advance" && entry.source_id) {
      setAdvanceReq({ id: entry.source_id, mode: "view" });
    } else if (entry.source_type === "account_receivable" && entry.source_id) {
      setArReq({ id: entry.source_id, mode: "view" });
    } else if (entry.source_type === "receipt_voucher" && entry.source_id) {
      setVoucherReq({ kind: "receipt", id: entry.source_id, mode: "view" });
    } else if (entry.source_type === "payment_voucher" && entry.source_id) {
      setVoucherReq({ kind: "payment", id: entry.source_id, mode: "view" });
    }
  };

  const hasVoucher = (entry: FaSrLedgerEntry) =>
    (entry.source_type === "sale_invoice" ||
      entry.source_type === "sale_advance" ||
      entry.source_type === "account_receivable" ||
      entry.source_type === "receipt_voucher" ||
      entry.source_type === "payment_voucher") &&
    !!entry.source_id;

  const kpiCard = (label: string, value: string, tone?: "emerald" | "rose" | "blue") => (
    <KpiCard label={label} value={value} unit="Ks" tone={tone} />
  );

  const groups = data?.groups ?? [];
  const summary = data?.summary;

  return (
    <div className="space-y-5">
      {/* Header */}
      <PageHeader
        title={
          <>
            <BookOpen className="h-6 w-6 shrink-0 text-primary" />
            {trField(title)}
          </>
        }
        subtitle={description ? trField(description) : undefined}
      />

      {/* Excel export column selector */}
      <div className="rounded-xl border border-border/80 bg-card/40">
        <button
          type="button"
          onClick={() => setExportOpen((o) => !o)}
          className="flex w-full items-center justify-between px-4 py-3 text-left"
        >
          <span className="flex items-center gap-2 text-sm font-semibold">
            <FileSpreadsheet className="h-4 w-4 text-primary" />
            {trField("Excel Export Columns")}
          </span>
          <ChevronDown
            className={cn(
              "h-4 w-4 text-muted-foreground transition-transform",
              exportOpen && "rotate-180",
            )}
          />
        </button>
        {exportOpen ? (
          <div className="space-y-3 border-t border-border/60 px-4 py-3">
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setColumns(EXPORT_COLUMNS.map((c) => c.key))}
              >
                {trField("Select all")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setColumns([])}
              >
                {trField("Clear all")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setColumns([...DEFAULT_COLUMNS])}
              >
                {trField("Default columns")}
              </Button>
              <div className="flex-1" />
              <Button
                type="button"
                size="sm"
                onClick={exportExcel}
                disabled={exporting || !columns.length}
              >
                {exporting ? (
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FileSpreadsheet className="mr-1.5 h-3.5 w-3.5" />
                )}
                {trField("Export Excel")}
              </Button>
            </div>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 sm:grid-cols-4">
              {EXPORT_COLUMNS.map((col) => (
                <label
                  key={col.key}
                  className="flex cursor-pointer items-center gap-2 text-sm"
                >
                  <input
                    type="checkbox"
                    className="h-3.5 w-3.5 accent-primary"
                    checked={columns.includes(col.key)}
                    onChange={() => toggleColumn(col.key)}
                  />
                  {trField(col.label)}
                </label>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Filter bar */}
      <FilterBar className="relative z-30">
        <FilterField label={trField("Search")} className="lg:col-span-2">
          <Input
            placeholder={trField("ပြေစာအမှတ် / Item code / Customer / Remark")}
            value={draft.search ?? ""}
            onChange={(e) => setDraft((d) => ({ ...d, search: e.target.value }))}
          />
        </FilterField>
        <FilterField label={trField("ဆိုင်ခွဲအမှတ်")}>
          <SearchableSelect
            value={draft.branchId ?? ""}
            onChange={(v) =>
              setDraft((d) => ({ ...d, branchId: v || undefined }))
            }
            options={[
              ...(isBranchLocked ? [] : [{ value: "", label: trField("All Branches") }]),
              ...branchOptions,
            ]}
            disabled={isBranchLocked}
          />
        </FilterField>
        <FilterField label={trField("COA Account")}>
          <SearchableSelect
            value={draft.coaId ?? ""}
            onChange={(v) =>
              setDraft((d) => ({ ...d, coaId: v || undefined }))
            }
            options={[{ value: "", label: trField("All") }, ...coaOptions]}
            searchThreshold={4}
          />
        </FilterField>
        <FilterField label={trField("From")}>
          <Input
            type="date"
            className={inputCls}
            value={draft.dateFrom ?? ""}
            onChange={(e) => {
              setDatePreset(null);
              setDraft((d) => ({ ...d, dateFrom: e.target.value }));
            }}
          />
        </FilterField>
        <FilterField label={trField("To")}>
          <Input
            type="date"
            className={inputCls}
            value={draft.dateTo ?? ""}
            onChange={(e) => {
              setDatePreset(null);
              setDraft((d) => ({ ...d, dateTo: e.target.value }));
            }}
          />
        </FilterField>
        <div className="sm:col-span-2 md:col-span-3 lg:col-span-12">
          <DatePresetChips datePreset={datePreset} onPreset={applyDatePreset} />
        </div>
        <div className="flex items-center justify-between gap-2 sm:col-span-2 md:col-span-3 lg:col-span-12">
          <p className="text-xs text-muted-foreground">
            {data?.count ?? 0} {trField("entries found")}
          </p>
          {hasFilters ? (
            <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
              {trField("Reset")}
            </Button>
          ) : null}
        </div>
      </FilterBar>

      {/* Payment method tabs */}
      <div className="flex flex-wrap items-center gap-2">
        {PAYMENT_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setPaymentTab(tab.key)}
            className={cn(
              "rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
              paymentTab === tab.key
                ? "border-primary bg-primary/10 text-primary"
                : "border-border/70 text-muted-foreground hover:bg-muted/50",
            )}
          >
            {trField(tab.label)}
          </button>
        ))}
      </div>

      {/* KPI strip */}
      <KpiGrid columns={4}>
        {kpiCard(trField("OPENING BALANCE"), fmtMoney(summary?.opening_balance ?? 0))}
        {kpiCard(
          trField("RECEIPT"),
          fmtMoney(summary?.total_receipt ?? 0),
          "emerald",
        )}
        {kpiCard(
          trField("PAYMENT"),
          fmtMoney(summary?.total_payment ?? 0),
          "rose",
        )}
        {kpiCard(
          trField("BALANCE"),
          fmtMoney(summary?.closing_balance ?? 0),
          (summary?.closing_balance ?? 0) < 0 ? "rose" : "blue",
        )}
      </KpiGrid>

      {/* Date-grouped ledger table */}
      <div className="overflow-x-auto rounded-xl border border-border/80">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wide">{trField("Branch")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Date")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Voucher No")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Product Code/ Reference")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Customer Name")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Descriptions")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("COA ID")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("COA Name")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Method")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Bank Code")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Bank Name")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Holder Name")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Bank Account")}</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">{trField("Receipt")}</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">{trField("Payment")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("Remark")}</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">{trField("For Cash Flow")}</TableHead>
              <TableHead className="w-14 text-center text-xs uppercase tracking-wide">{trField("Actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && !groups.length ? (
              <TableRow>
                <TableCell colSpan={18} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : !groups.length ? (
              <TableRow>
                <TableCell colSpan={18} className="py-10 text-center text-muted-foreground">
                  {trField("No ledger entries found")}
                </TableCell>
              </TableRow>
            ) : (
              groups.map((group) => (
                <Fragment key={group.date}>
                  <TableRow
                    className="bg-muted/40 hover:bg-muted/40"
                  >
                    <TableCell
                      colSpan={18}
                      className="py-1.5 text-xs font-medium text-muted-foreground"
                    >
                      {group.date} — {trField("Daily Opening Balance")}:{" "}
                      <span className="font-semibold tabular-nums text-foreground">
                        {fmtMoney(group.daily_opening)}
                      </span>
                    </TableCell>
                  </TableRow>
                  {group.entries.map((entry) => (
                    <TableRow key={entry.id}>
                      <TableCell className="text-sm">
                        {(entry.branch_id && branchById.get(entry.branch_id)
                          ? branchLabel(branchById.get(entry.branch_id)!)
                          : entry.branch_name) ?? "—"}
                      </TableCell>
                      <TableCell className="whitespace-nowrap text-sm">
                        {entry.entry_date}
                      </TableCell>
                      <TableCell className="text-sm">
                        {hasVoucher(entry) ? (
                          <button
                            type="button"
                            onClick={() => openVoucher(entry)}
                            className="font-medium text-primary underline-offset-2 hover:underline"
                          >
                            {entry.voucher_no ?? "—"}
                          </button>
                        ) : (
                          (entry.voucher_no ?? "—")
                        )}
                      </TableCell>
                      <TableCell className="max-w-[10rem] text-sm">
                        <TruncatedText>{entry.product_code_ref ?? "—"}</TruncatedText>
                      </TableCell>
                      <TableCell className="max-w-[12rem] text-sm">
                        <TruncatedText>{entry.customer_name ?? "—"}</TruncatedText>
                      </TableCell>
                      <TableCell className="max-w-[14rem] text-sm">
                        <TruncatedText>{entry.descriptions ?? "—"}</TruncatedText>
                      </TableCell>
                      <TableCell className="text-sm">{entry.coa_id ?? "—"}</TableCell>
                      <TableCell className="max-w-[12rem] text-sm">
                        <TruncatedText>{entry.coa_name ?? "—"}</TruncatedText>
                      </TableCell>
                      <TableCell className="text-sm">
                        {entry.method ? (
                          <Badge
                            className={cn(
                              "rounded-full px-2 py-0 text-[10px] font-medium",
                              METHOD_BADGE[entry.method] ?? "bg-muted text-muted-foreground",
                            )}
                          >
                            {entry.method}
                          </Badge>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                      <TableCell className="text-sm">{entry.bank_code ?? "—"}</TableCell>
                      <TableCell className="max-w-[10rem] text-sm"><TruncatedText>{entry.bank_name ?? "—"}</TruncatedText></TableCell>
                      <TableCell className="max-w-[10rem] text-sm"><TruncatedText>{entry.holder_name ?? "—"}</TruncatedText></TableCell>
                      <TableCell className="max-w-[9rem] text-sm"><TruncatedText>{entry.bank_account ?? "—"}</TruncatedText></TableCell>
                      <TableCell className="text-right text-sm tabular-nums text-emerald-600 dark:text-emerald-400">
                        {entry.receipt_amount ? fmtMoney(entry.receipt_amount) : "—"}
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums text-destructive">
                        {entry.payment_amount ? fmtMoney(entry.payment_amount) : "—"}
                      </TableCell>
                      <TableCell className="max-w-[10rem] text-sm">
                        <TruncatedText>{entry.remark ?? "—"}</TruncatedText>
                      </TableCell>
                      <TableCell className="text-sm">
                        {entry.for_cash_flow ? trField("Yes") : "—"}
                      </TableCell>
                      <TableCell className="text-center">
                        {hasVoucher(entry) ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-7 w-7"
                            onClick={() => openVoucher(entry)}
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </Button>
                        ) : (
                          "—"
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                  <TableRow className="bg-muted/40 hover:bg-muted/40">
                    <TableCell
                      colSpan={18}
                      className="border-t border-border/70 py-1.5 text-xs font-medium text-muted-foreground"
                    >
                      <div className="flex items-center justify-between gap-4">
                        <span>
                          {group.date} — {trField("Daily Closing Balance")}:{" "}
                          <span className="font-semibold tabular-nums text-foreground">
                            {fmtMoney(group.daily_closing)}
                          </span>
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {trField("Receipt")}:{" "}
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {fmtMoney(
                              group.entries.reduce(
                                (s, e) => s + (e.receipt_amount ?? 0),
                                0,
                              ),
                            )}
                          </span>
                          {" · "}
                          {trField("Payment")}:{" "}
                          <span className="font-semibold text-destructive">
                            {fmtMoney(
                              group.entries.reduce(
                                (s, e) => s + (e.payment_amount ?? 0),
                                0,
                              ),
                            )}
                          </span>
                        </span>
                      </div>
                    </TableCell>
                  </TableRow>
                </Fragment>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <SalesInvoiceDrawer
        request={invoiceReq}
        onClose={() => setInvoiceReq(null)}
        onSaved={() => refetch()}
      />
      <SaleAdvanceVoucherDrawer
        request={advanceReq}
        onClose={() => setAdvanceReq(null)}
        onSaved={() => refetch()}
      />
      <AccountReceivableDrawer
        request={arReq}
        onClose={() => setArReq(null)}
        onSaved={() => refetch()}
      />
      <VoucherDrawer
        kind={voucherReq?.kind ?? "receipt"}
        request={voucherReq}
        onClose={() => setVoucherReq(null)}
        onSaved={() => refetch()}
      />
    </div>
  );
}
