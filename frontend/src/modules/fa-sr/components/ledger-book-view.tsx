"use client";

import { Fragment, useMemo, useState } from "react";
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
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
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
import { trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const ALL = "__all__";

const EXPORT_COLUMNS = [
  { key: "entry_date", label: "Date" },
  { key: "branch_name", label: "Branch" },
  { key: "voucher_no", label: "Voucher No" },
  { key: "product_code_ref", label: "Product Code/Reference" },
  { key: "customer_name", label: "Customer Name" },
  { key: "account_id", label: "COA ID" },
  { key: "account_name", label: "COA Name" },
  { key: "payment_method", label: "Payment Method" },
  { key: "bank_code", label: "Bank Code" },
  { key: "bank_name", label: "Bank Name" },
  { key: "holder_name", label: "Holder Name" },
  { key: "bank_account", label: "Bank Account" },
  { key: "income_amount", label: "Income" },
  { key: "expense_amount", label: "Expense" },
  { key: "transaction_type", label: "Transaction Type" },
  { key: "for_cash_flow", label: "For Cash Flow" },
  { key: "daily_opening", label: "Opening Balance" },
  { key: "balance", label: "Balance" },
  { key: "remark", label: "Remark" },
] as const;

const DEFAULT_COLUMNS = [
  "entry_date",
  "voucher_no",
  "product_code_ref",
  "customer_name",
  "account_name",
  "payment_method",
  "income_amount",
  "expense_amount",
  "balance",
];

const PAYMENT_TABS = [
  { key: "all", label: "All Transactions" },
  { key: "cash", label: "Cash" },
  { key: "bank", label: "Bank" },
  { key: "currency", label: "Currency" },
] as const;

const TRANSACTION_TYPES = [
  { value: "အရောင်း", label: "အရောင်း" },
  { value: "အဝယ်", label: "အဝယ်" },
];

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
  const { data: branches } = useFaSrBranches();
  const { data: coaRows } = useFaSrAccountingMasters("chart-of-accounts");

  // Filter drafts (inputs) vs applied filters (query) — applied on Search click.
  const [draft, setDraft] = useState<LedgerFilters>({});
  const [applied, setApplied] = useState<LedgerFilters>({});
  const [paymentTab, setPaymentTab] = useState<string>("all");

  const filters = useMemo(
    () => ({ ...applied, paymentTab }),
    [applied, paymentTab],
  );
  const { data, loading, refetch } = useFaSrLedgerEntries(bookType, filters);

  const [invoiceReq, setInvoiceReq] = useState<SalesInvoiceDrawerRequest | null>(null);

  const [exportOpen, setExportOpen] = useState(false);
  const [columns, setColumns] = useState<string[]>([...DEFAULT_COLUMNS]);
  const [exporting, setExporting] = useState(false);

  const duplicateBranchNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of branches ?? []) {
      counts.set(b.name.trim(), (counts.get(b.name.trim()) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([n]) => n));
  }, [branches]);

  const branchLabel = (b: FaSrBranch): string =>
    duplicateBranchNames.has(b.name.trim()) && b.township?.trim()
      ? `${b.name} (${b.township})`
      : b.name;

  const branchOptions = useMemo(
    () => (branches ?? []).map((b) => ({ value: b.id, label: branchLabel(b) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [branches],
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
    !!applied.transactionType ||
    !!applied.accountId ||
    !!applied.dateFrom ||
    !!applied.dateTo;

  const applyFilters = () => setApplied({ ...draft });
  const resetFilters = () => {
    setDraft({});
    setApplied({});
    setPaymentTab("all");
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
    }
  };

  const kpiCard = (label: string, value: string, accent?: string) => (
    <div className="rounded-xl border border-border/80 bg-card/50 px-4 py-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={cn("mt-0.5 text-xl font-semibold tabular-nums", accent)}>{value}</p>
    </div>
  );

  const groups = data?.groups ?? [];
  const summary = data?.summary;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
            <BookOpen className="h-6 w-6 text-primary" />
            {title}
          </h1>
          {description ? (
            <p className="text-sm text-muted-foreground">{description}</p>
          ) : null}
        </div>
      </div>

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
                  {col.label}
                </label>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      {/* Filter bar */}
      <div className="relative z-30 rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="grid gap-4 sm:grid-cols-12">
          <div className="space-y-1.5 sm:col-span-4">
            <Label>{trField("Search")}</Label>
            <Input
              placeholder={trField("ပြေစာအမှတ် / Item code / Customer / Remark")}
              value={draft.search ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, search: e.target.value }))}
              onKeyDown={(e) => e.key === "Enter" && applyFilters()}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{trField("ဆိုင်ခွဲအမှတ်")}</Label>
            <SearchableSelect
              value={draft.branchId ?? ""}
              onChange={(v) =>
                setDraft((d) => ({ ...d, branchId: v || undefined }))
              }
              options={[{ value: "", label: trField("All Branches") }, ...branchOptions]}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{trField("Transaction Type")}</Label>
            <SearchableSelect
              value={draft.transactionType ?? ""}
              onChange={(v) =>
                setDraft((d) => ({ ...d, transactionType: v || undefined }))
              }
              options={[{ value: "", label: trField("All") }, ...TRANSACTION_TYPES]}
              searchThreshold={99}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label>{trField("COA Account")}</Label>
            <SearchableSelect
              value={draft.accountId ?? ""}
              onChange={(v) =>
                setDraft((d) => ({ ...d, accountId: v || undefined }))
              }
              options={[{ value: "", label: trField("All") }, ...coaOptions]}
              searchThreshold={4}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-1">
            <Label>{trField("From")}</Label>
            <Input
              type="date"
              className={inputCls}
              value={draft.dateFrom ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, dateFrom: e.target.value }))}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-1">
            <Label>{trField("To")}</Label>
            <Input
              type="date"
              className={inputCls}
              value={draft.dateTo ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, dateTo: e.target.value }))}
            />
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3">
          <p className="text-xs text-muted-foreground">
            {data?.count ?? 0} {trField("entries found")}
          </p>
          <div className="flex gap-2">
            {hasFilters ? (
              <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
                {trField("Reset")}
              </Button>
            ) : null}
            <Button type="button" size="sm" onClick={applyFilters}>
              {trField("Search")}
            </Button>
          </div>
        </div>
      </div>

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
            {tab.label}
          </button>
        ))}
      </div>

      {/* KPI strip */}
      <div className="grid gap-3 sm:grid-cols-4">
        {kpiCard(trField("Opening Balance"), fmtMoney(summary?.opening_balance ?? 0))}
        {kpiCard(
          trField("Total Income"),
          fmtMoney(summary?.total_income ?? 0),
          "text-emerald-600 dark:text-emerald-400",
        )}
        {kpiCard(
          trField("Total Expense"),
          fmtMoney(summary?.total_expense ?? 0),
          "text-destructive",
        )}
        {kpiCard(
          trField("Balance"),
          fmtMoney(summary?.closing_balance ?? 0),
          (summary?.closing_balance ?? 0) < 0 ? "text-destructive" : "text-primary",
        )}
      </div>

      {/* Date-grouped ledger table */}
      <div className="overflow-x-auto rounded-xl border border-border/80">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-xs uppercase tracking-wide">DATE</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">BRANCH</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">VOUCHER</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">CODE / DESCRIPTION</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">NAME</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">ACCOUNT ID</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">ACCOUNT NAME</TableHead>
              <TableHead className="text-xs uppercase tracking-wide">METHOD / BANK</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">INCOME</TableHead>
              <TableHead className="text-right text-xs uppercase tracking-wide">EXPENSE</TableHead>
              <TableHead className="w-14 text-center text-xs uppercase tracking-wide">ACTIONS</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading && !groups.length ? (
              <TableRow>
                <TableCell colSpan={11} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : !groups.length ? (
              <TableRow>
                <TableCell colSpan={11} className="py-10 text-center text-muted-foreground">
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
                      colSpan={11}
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
                      <TableCell className="whitespace-nowrap text-sm">
                        {entry.entry_date}
                      </TableCell>
                      <TableCell className="text-sm">
                        {entry.branch_name ?? "—"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {entry.source_type === "sale_invoice" ? (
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
                      <TableCell className="text-sm">
                        {entry.product_code_ref ?? "—"}
                      </TableCell>
                      <TableCell className="text-sm">
                        {entry.customer_name ?? "—"}
                      </TableCell>
                      <TableCell className="text-sm">{entry.account_id ?? "—"}</TableCell>
                      <TableCell className="text-sm">
                        {entry.account_name ?? "—"}
                      </TableCell>
                      <TableCell className="text-sm">
                        <div className="flex items-center gap-1.5">
                          {entry.payment_method ? (
                            <Badge
                              className={cn(
                                "rounded-full px-2 py-0 text-[10px] font-medium",
                                METHOD_BADGE[entry.payment_method] ?? "bg-muted text-muted-foreground",
                              )}
                            >
                              {entry.payment_method}
                            </Badge>
                          ) : (
                            "—"
                          )}
                          {entry.bank_code ? (
                            <span className="text-xs text-muted-foreground">
                              {entry.bank_code}
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums text-emerald-600 dark:text-emerald-400">
                        {entry.income_amount ? fmtMoney(entry.income_amount) : "—"}
                      </TableCell>
                      <TableCell className="text-right text-sm tabular-nums text-destructive">
                        {entry.expense_amount ? fmtMoney(entry.expense_amount) : "—"}
                      </TableCell>
                      <TableCell className="text-center">
                        {entry.source_type === "sale_invoice" ? (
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
                      colSpan={11}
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
                          {trField("Income")}:{" "}
                          <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                            {fmtMoney(
                              group.entries.reduce(
                                (s, e) => s + (e.income_amount ?? 0),
                                0,
                              ),
                            )}
                          </span>
                          {" · "}
                          {trField("Expense")}:{" "}
                          <span className="font-semibold text-destructive">
                            {fmtMoney(
                              group.entries.reduce(
                                (s, e) => s + (e.expense_amount ?? 0),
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
    </div>
  );
}
