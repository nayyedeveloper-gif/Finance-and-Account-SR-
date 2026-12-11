"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrBranches,
  useFaSrSaleAdvanceMutations,
  useFaSrSaleAdvanceVouchers,
  type SaleAdvanceFilters,
} from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrSaleAdvanceVoucher } from "@/modules/fa-sr/types";
import {
  SaleAdvanceVoucherDrawer,
  type SaleAdvanceDrawerRequest,
} from "@/modules/fa-sr/components/sale-advance-voucher-drawer";
import { SaleAdvanceRefundDrawer } from "@/modules/fa-sr/components/sale-advance-refund-drawer";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { TruncatedText } from "@/components/ui/truncated-text";
import { useConfirm } from "@/components/ui/confirm-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Eye,
  Loader2,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
} from "lucide-react";
import { trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const STATUS_BADGE: Record<string, string> = {
  Pending: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  Partial: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  Used: "bg-slate-500/15 text-slate-600 dark:text-slate-400",
  Refunded: "bg-rose-500/15 text-rose-600 dark:text-rose-400",
};

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

function kpiCard(label: string, value: string, tone?: string, money = true) {
  return (
    <div className="min-w-0 overflow-hidden rounded-lg border border-border/70 bg-card/50 px-4 py-3">
      <div className="truncate text-xs font-medium uppercase tracking-wider text-slate-400">
        {label}
      </div>
      <div className={cn("mt-1 whitespace-nowrap text-lg font-bold tabular-nums tracking-tight xl:text-xl", tone)}>
        {value}
        {money ? (
          <span className="ml-1 text-xs font-normal text-slate-400">Ks</span>
        ) : null}
      </div>
    </div>
  );
}

/** Two-line bilingual header cell — Myanmar label + muted English tag. */
function Th({
  mm,
  en,
  right,
  center,
  sticky,
}: {
  mm: string;
  en: string;
  right?: boolean;
  center?: boolean;
  sticky?: boolean;
}) {
  return (
    <TableHead
      className={cn(
        "whitespace-nowrap text-xs leading-tight",
        right && "text-right",
        center && "text-center",
        sticky && "sticky right-0 bg-background",
      )}
    >
      <div className="font-medium">{mm}</div>
      <div className="text-[9px] font-normal uppercase tracking-wide text-muted-foreground">
        ({en})
      </div>
    </TableHead>
  );
}

export function SaleAdvanceWorkbench() {
  const [filters, setFilters] = useState<SaleAdvanceFilters>({});
  const [searchText, setSearchText] = useState("");
  const [drawerReq, setDrawerReq] = useState<SaleAdvanceDrawerRequest | null>(null);
  const [refundTarget, setRefundTarget] = useState<FaSrSaleAdvanceVoucher | null>(null);
  const { confirm, confirmDialog } = useConfirm();

  // Type-to-search: debounce the free-text field; selects/dates apply instantly.
  useEffect(() => {
    const t = setTimeout(
      () => setFilters((f) => ({ ...f, search: searchText.trim() || undefined })),
      300,
    );
    return () => clearTimeout(t);
  }, [searchText]);

  const { data, loading, refetch } = useFaSrSaleAdvanceVouchers(filters);
  const { data: branches } = useFaSrBranches();
  const { deleteVoucher } = useFaSrSaleAdvanceMutations();

  const branchOptions = useMemo(
    () =>
      (branches ?? []).map((b) => ({
        value: b.id,
        label: branchLabel(b),
        searchKeywords: `${b.name} ${b.code ?? ""}`,
      })),
    [branches],
  );

  const rows = data ?? [];
  const hasFilters = !!(
    searchText ||
    filters.branchId ||
    filters.coaId ||
    filters.status ||
    filters.dateFrom ||
    filters.dateTo
  );
  const summary = useMemo(
    () => ({
      total_vouchers: rows.length,
      total_receipt: rows.reduce((s, v) => s + v.total_receipt_amount, 0),
      total_used: rows.reduce((s, v) => s + v.used_amount, 0),
      total_refund: rows.reduce((s, v) => s + v.refund_amount, 0),
      total_balance: rows.reduce((s, v) => s + v.balance_amount, 0),
    }),
    [rows],
  );

  const onDelete = async (v: FaSrSaleAdvanceVoucher) => {
    if (!(await confirm({
      title: `Void ${v.voucher_no}?`,
      description: "Its ledger entries will be removed.",
      confirmText: trField("Void"),
      cancelText: trField("Cancel"),
      variant: "destructive",
    }))) return;
    const res = await deleteVoucher(v.id);
    if (res !== null) {
      refetch();
    }
  };

  return (
    <div className="space-y-4 p-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-semibold">Sale Advance Voucher</h1>
          <p className="text-sm text-muted-foreground">
            Customer deposits held on account — redeemable against Sales Invoices.
          </p>
        </div>
        <Button onClick={() => setDrawerReq({ id: null, mode: "edit" })}>
          <Plus className="mr-1.5 h-4 w-4" />
          {trField("New Advance")}
        </Button>
      </div>

      {/* Filters — applied live; Reset only appears once something is set */}
      <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/70 bg-card/40 p-3 sm:grid-cols-3 lg:grid-cols-6">
        <div className="col-span-2 space-y-1 sm:col-span-1">
          <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {trField("Search")}
          </Label>
          <Input
            className={inputCls}
            placeholder="Voucher / customer / phone / NRC"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {trField("Branch")}
          </Label>
          <SearchableSelect
            value={filters.branchId ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, branchId: v || undefined }))}
            options={branchOptions}
            placeholder={trField("All")}
            searchThreshold={6}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">COA</Label>
          <SearchableSelect
            value={filters.coaId ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, coaId: v || undefined }))}
            options={[
              { value: "2003", label: "2003 - Cash Book" },
              { value: "2037", label: "2037 - Director Office Book" },
            ]}
            placeholder={trField("All")}
            searchThreshold={99}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {trField("Status")}
          </Label>
          <SearchableSelect
            value={filters.status ?? ""}
            onChange={(v) => setFilters((d) => ({ ...d, status: v || undefined }))}
            options={["Pending", "Partial", "Used", "Refunded"].map((s) => ({
              value: s,
              label: s,
            }))}
            placeholder={trField("All")}
            searchThreshold={99}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">
            {trField("From")}
          </Label>
          <Input
            type="date"
            className={inputCls}
            value={filters.dateFrom ?? ""}
            onChange={(e) => setFilters((d) => ({ ...d, dateFrom: e.target.value }))}
          />
        </div>
        <div className="flex items-end gap-2">
          <div className="flex-1 space-y-1">
            <Label className="text-[10px] uppercase tracking-wide text-muted-foreground">
              {trField("To")}
            </Label>
            <Input
              type="date"
              className={inputCls}
              value={filters.dateTo ?? ""}
              onChange={(e) => setFilters((d) => ({ ...d, dateTo: e.target.value }))}
            />
          </div>
          {hasFilters ? (
            <Button
              size="sm"
              variant="outline"
              onClick={() => {
                setSearchText("");
                setFilters({});
              }}
            >
              <RotateCcw className="mr-1.5 h-3.5 w-3.5" />
              {trField("Reset")}
            </Button>
          ) : null}
        </div>
      </div>

      {/* KPI strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {kpiCard(trField("Vouchers"), String(summary?.total_vouchers ?? 0), undefined, false)}
        {kpiCard(trField("Total Receipt"), formatMoney(summary?.total_receipt ?? 0), "text-emerald-600 dark:text-emerald-400")}
        {kpiCard(trField("Used"), formatMoney(summary?.total_used ?? 0))}
        {kpiCard(trField("Refunded"), formatMoney(summary?.total_refund ?? 0), "text-rose-600 dark:text-rose-400")}
        {kpiCard(trField("Open Balance"), formatMoney(summary?.total_balance ?? 0), "text-primary")}
      </div>

      {/* Sale Advance Detail table */}
      <div className="overflow-x-auto rounded-lg border border-border/70">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <Th mm="ရက်စွဲ" en="Date" />
              <Th mm="ပြေစာအမှတ်" en="Voucher No" />
              <Th mm="ဆိုင်ခွဲအမှတ်" en="Branch" />
              <Th mm="ဝယ်ယူသူအမည်" en="Customer" />
              <Th mm="နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်" en="NRC / ID" />
              <Th mm="ကြိုပေးငွေ" en="Advance" right />
              <Th mm="အသုံးပြုပြီး" en="Used" right />
              <Th mm="ပြန်ပေးပြီး" en="Refund" right />
              <Th mm="ကျန်ရှိငွေ" en="Balance" right />
              <Th mm="အခြေအနေ" en="Status" />
              <Th mm="လုပ်ဆောင်ချက်" en="Actions" center sticky />
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={11} className="py-10 text-center text-muted-foreground">
                  <Loader2 className="mx-auto h-5 w-5 animate-spin" />
                </TableCell>
              </TableRow>
            ) : !rows.length ? (
              <TableRow>
                <TableCell colSpan={11} className="py-10 text-center text-muted-foreground">
                  {trField("No sale advance vouchers found")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((v) => (
                <TableRow key={v.id}>
                  <TableCell className="whitespace-nowrap text-sm">{v.entry_date}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    <button
                      type="button"
                      className="rounded-full bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary transition-colors hover:bg-primary/20"
                      onClick={() => setDrawerReq({ id: v.id, mode: "view" })}
                    >
                      {v.voucher_no}
                    </button>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{v.branch_name ?? "—"}</TableCell>
                  <TableCell className="max-w-[11rem] text-sm">
                    <TruncatedText>{v.customer_name ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="max-w-[10rem] text-sm">
                    <TruncatedText>{v.nrc_no ?? "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">
                    {formatMoney(v.total_receipt_amount)}
                    <span className="ml-1 text-[10px] text-muted-foreground">Ks</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm tabular-nums">
                    {v.used_amount ? (
                      <>
                        {formatMoney(v.used_amount)}
                        <span className="ml-1 text-[10px] text-muted-foreground">Ks</span>
                      </>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm tabular-nums text-rose-600 dark:text-rose-400">
                    {v.refund_amount ? (
                      <>
                        {formatMoney(v.refund_amount)}
                        <span className="ml-1 text-[10px] text-muted-foreground">Ks</span>
                      </>
                    ) : "—"}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right text-sm font-medium tabular-nums">
                    {formatMoney(v.balance_amount)}
                    <span className="ml-1 text-[10px] font-normal text-muted-foreground">Ks</span>
                  </TableCell>
                  <TableCell>
                    <Badge className={cn("rounded-full px-2 py-0 text-[10px] font-medium", STATUS_BADGE[v.status] ?? "bg-muted text-muted-foreground")}>
                      {v.status}
                    </Badge>
                  </TableCell>
                  <TableCell className="sticky right-0 bg-background text-center">
                    <div className="flex items-center justify-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={trField("View")}
                        onClick={() => setDrawerReq({ id: v.id, mode: "view" })}
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                      {v.balance_amount > 0 ? (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-amber-600"
                          title={trField("Refund Balance")}
                          onClick={() => setRefundTarget(v)}
                        >
                          <Undo2 className="h-3.5 w-3.5" />
                        </Button>
                      ) : null}
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7"
                        title={trField("Edit")}
                        onClick={() => setDrawerReq({ id: v.id, mode: "edit" })}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        title={trField("Void")}
                        onClick={() => onDelete(v)}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <SaleAdvanceVoucherDrawer
        request={drawerReq}
        onClose={() => setDrawerReq(null)}
        onSaved={() => refetch()}
      />
      <SaleAdvanceRefundDrawer
        voucher={refundTarget}
        onClose={() => setRefundTarget(null)}
        onSaved={() => refetch()}
      />
      {confirmDialog}
    </div>
  );
}
