"use client";

import { useEffect, useMemo, useState } from "react";
import {
  useFaSrBranches,
  useFaSrDiamondReport,
  useFaSrExport,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrDiamondReportPayload,
  FaSrReportBalanceData,
  FaSrReportMovementData,
  FaSrReportMovementRow,
  FaSrReportPriceRangeData,
} from "@/modules/fa-sr/types";
import { printDiamondReport } from "@/modules/fa-sr/components/reports-print";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import { useAuthStore } from "@/lib/auth-store";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { KpiCard, KpiGrid } from "@/components/layout/kpi-grid";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BarChart3, Download, Loader2, Printer } from "lucide-react";
import { cn } from "@/lib/utils";

/* ---------------------------------------------------------------- */
/*  Static Excel labels (no EN/MM switching)                          */
/* ---------------------------------------------------------------- */

const METAL_TABS = ["Diamond", "Platinum", "Gold"] as const;
type MetalTab = (typeof METAL_TABS)[number];

const REPORT_TABS: Array<{ no: 1 | 2 | 3; label: string }> = [
  { no: 1, label: "Report-1" },
  { no: 2, label: "Report-2" },
  { no: 3, label: "Report-3" },
];

const REPORT_TITLES: Record<1 | 2 | 3, string> = {
  1: "Stock Quantity & Value Range Analysis Report",
  2: "Daily Diamond Stock Quantity Movement & Balance Report",
  3: "Daily Stock Balance Report",
};

const SIGS: Record<1 | 2 | 3, string[]> = {
  1: ["Prepared By", "Checked By", "Reviewed By", "Approved By"],
  2: ["Prepared By", "Checked By", "Reviewed By"],
  3: ["Prepared By", "Checked By", "Reviewed By"],
};

const inputCls =
  "h-9 rounded-md border border-input bg-card px-3 text-sm shadow-sm dark:bg-input/30";

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const fmtQty = (n: number) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const fmtAmt = (n: number) => formatMoney(Number(n || 0));
const cell = (n: number, amount = false) =>
  Number(n || 0) === 0 ? "" : amount ? fmtAmt(n) : fmtQty(n);

/* ---------------------------------------------------------------- */

function SignatureFooter({ labels }: { labels: string[] }) {
  return (
    <div className="mt-14 flex items-end justify-between px-6 pb-4">
      {labels.map((s) => (
        <div key={s} className="w-40 border-t border-dashed border-border pt-2 text-center text-xs text-muted-foreground">
          {s}
        </div>
      ))}
    </div>
  );
}

/** Top pill tab row — same shell as Sales Invoices / Purchase Vouchers. */
function PillTabs<T extends string | number>({
  tabs,
  active,
  onChange,
  disabled,
}: {
  tabs: ReadonlyArray<{ key: T; label: string }>;
  active: T;
  onChange: (k: T) => void;
  disabled?: (k: T) => boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {tabs.map((t) => (
        <button
          key={String(t.key)}
          type="button"
          disabled={disabled?.(t.key)}
          onClick={() => onChange(t.key)}
          className={cn(
            "flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45",
            active === t.key
              ? "border-primary bg-primary/10 text-primary"
              : "border-border/70 text-muted-foreground hover:bg-muted/50",
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/* ---------------------------------------------------------------- */
/*  Report-1 — Stock Quantity & Value Range Analysis                  */
/* ---------------------------------------------------------------- */

function PriceRangeTable({ d }: { d: FaSrReportPriceRangeData }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead rowSpan={2} className="sticky left-0 z-10 bg-muted/60 align-middle text-xs font-medium uppercase tracking-wide">
              Item Category
            </TableHead>
            {d.tiers.map((t) => (
              <TableHead key={t} colSpan={2} className="border-l border-border/60 text-center text-xs font-medium uppercase tracking-wide">
                {t}
              </TableHead>
            ))}
            <TableHead colSpan={2} className="border-l border-border/60 text-center text-xs font-medium uppercase tracking-wide">
              Total
            </TableHead>
          </TableRow>
          <TableRow className="hover:bg-transparent">
            {d.tiers.map((t) => (
              <SubTh key={t} first />
            ))}
            <SubTh last />
          </TableRow>
        </TableHeader>
        <TableBody>
          {d.rows.map((r) => (
            <TableRow key={r.category}>
              <TableCell className="sticky left-0 z-10 bg-background text-sm font-medium">{r.category}</TableCell>
              {r.buckets.map((b, i) => (
                <GroupCells key={i} qty={b.qty} amount={b.amount} />
              ))}
              <TableCell className="border-l border-border/60 text-right text-sm font-semibold">{cell(r.total_qty)}</TableCell>
              <TableCell className="text-right text-sm font-semibold">{cell(r.total_amount, true)}</TableCell>
            </TableRow>
          ))}
          <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
            <TableCell className="sticky left-0 z-10 bg-muted/40 text-sm">Grand Total</TableCell>
            {d.grand_total.buckets.map((b, i) => (
              <GroupCells key={i} qty={b.qty} amount={b.amount} bold />
            ))}
            <TableCell className="border-l border-border/60 text-right text-sm">{cell(d.grand_total.total_qty)}</TableCell>
            <TableCell className="text-right text-sm">{cell(d.grand_total.total_amount, true)}</TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

function SubTh({ first, last }: { first?: boolean; last?: boolean }) {
  return (
    <>
      <TableHead className={cn("w-[60px] text-center text-[11px]", (first || last) && "border-l border-border/60")}>Qty</TableHead>
      <TableHead className="w-[90px] text-center text-[11px]">Amount</TableHead>
    </>
  );
}

function GroupCells({ qty, amount, bold }: { qty: number; amount: number; bold?: boolean }) {
  return (
    <>
      <TableCell className={cn("border-l border-border/40 text-right text-sm", bold && "font-semibold")}>{cell(qty)}</TableCell>
      <TableCell className={cn("text-right text-sm", bold && "font-semibold")}>{cell(amount, true)}</TableCell>
    </>
  );
}

/* ---------------------------------------------------------------- */
/*  Report-2 — Daily Movement & Balance (Qty + Amount tables)         */
/* ---------------------------------------------------------------- */

function MovementTable({
  d,
  rows,
  grand,
  openLabel,
  closeLabel,
}: {
  d: FaSrReportMovementData;
  rows: FaSrReportMovementRow[];
  grand: Omit<FaSrReportMovementRow, "category">;
  openLabel: string;
  closeLabel: string;
}) {
  const p = d.purchase_columns;
  const s = d.sale_columns;
  const th = (label: string, extra?: string) => (
    <TableHead className={cn("whitespace-nowrap text-center text-xs font-medium uppercase tracking-wide", extra)}>
      {label}
    </TableHead>
  );

  const renderCells = (r: Omit<FaSrReportMovementRow, "category">, amount: boolean, bold = false) => (
    <>
      <TableCell className={cn("text-right text-sm", bold && "font-semibold")}>{cell(r.opening, amount)}</TableCell>
      {p.map((c) => (
        <TableCell key={`p-${c}`} className={cn("text-right text-sm", bold && "font-semibold")}>{cell(r.purchase[c] ?? 0, amount)}</TableCell>
      ))}
      <TableCell className={cn("border-l border-border/50 text-right text-sm", bold && "font-semibold")}>{cell(r.total_purchase, amount)}</TableCell>
      {s.map((c) => (
        <TableCell key={`s-${c}`} className={cn("text-right text-sm", bold && "font-semibold")}>{cell(r.sale[c] ?? 0, amount)}</TableCell>
      ))}
      <TableCell className={cn("border-l border-border/50 text-right text-sm", bold && "font-semibold")}>{cell(r.total_sale, amount)}</TableCell>
      <TableCell className={cn("border-l border-border/50 text-right text-sm", bold && "font-semibold")}>{cell(r.melting, amount)}</TableCell>
      <TableCell className={cn("text-right text-sm", bold && "font-semibold")}>{cell(r.recreation, amount)}</TableCell>
      <TableCell className={cn("text-right text-sm", bold && "font-semibold")}>{cell(r.sold, amount)}</TableCell>
      <TableCell className={cn("border-l border-border/50 text-right text-sm", bold && "font-semibold")}>{cell(r.closing, amount)}</TableCell>
    </>
  );

  const isAmount = openLabel.includes("Amount");

  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead rowSpan={2} className="sticky left-0 z-10 bg-muted/60 align-middle text-xs font-medium uppercase tracking-wide">
              Item Category
            </TableHead>
            <TableHead rowSpan={2} className="align-middle text-center text-xs font-medium uppercase tracking-wide">{openLabel}</TableHead>
            <TableHead colSpan={p.length + 1} className="border-l border-border/60 text-center text-xs font-medium uppercase tracking-wide">
              Internal Purchase
            </TableHead>
            <TableHead colSpan={s.length + 1} className="border-l border-border/60 text-center text-xs font-medium uppercase tracking-wide">
              Internal Sale
            </TableHead>
            <TableHead rowSpan={2} className="border-l border-border/60 align-middle text-center text-xs font-medium uppercase tracking-wide">Melting</TableHead>
            <TableHead rowSpan={2} className="align-middle text-center text-xs font-medium uppercase tracking-wide">Recreation</TableHead>
            <TableHead rowSpan={2} className="align-middle text-center text-xs font-medium uppercase tracking-wide">Sold</TableHead>
            <TableHead rowSpan={2} className="border-l border-border/60 align-middle text-center text-xs font-medium uppercase tracking-wide">{closeLabel}</TableHead>
          </TableRow>
          <TableRow className="hover:bg-transparent">
            {p.map((c) => th(c, "border-l border-border/40"))}
            {th("Total Inter Purchase", "border-l border-border/50")}
            {s.map((c, i) => th(c, i === 0 ? "border-l border-border/60" : "border-l border-border/40"))}
            {th("Total Inter Sale", "border-l border-border/50")}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((r) => (
            <TableRow key={r.category}>
              <TableCell className="sticky left-0 z-10 bg-background text-sm font-medium">{r.category}</TableCell>
              {renderCells(r, isAmount)}
            </TableRow>
          ))}
          <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
            <TableCell className="sticky left-0 z-10 bg-muted/40 text-sm">Grand Total</TableCell>
            {renderCells(grand, isAmount, true)}
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/*  Report-3 — Daily Stock Balance                                    */
/* ---------------------------------------------------------------- */

function BalanceTable({ d }: { d: FaSrReportBalanceData }) {
  const cells = (v: { qty: number; amount: number }, bold = false) => (
    <>
      <TableCell className={cn("text-right text-sm", bold && "font-semibold")}>{cell(v.qty)}</TableCell>
      <TableCell className={cn("text-right text-sm", bold && "font-semibold")}>{cell(v.amount, true)}</TableCell>
    </>
  );
  return (
    <div className="overflow-x-auto rounded-lg border border-border/70">
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead rowSpan={2} className="sticky left-0 z-10 bg-muted/60 align-middle text-xs font-medium uppercase tracking-wide">
              Item Category
            </TableHead>
            {["Diamond", "Diamond (GIA)", "Gem", "Total"].map((g) => (
              <TableHead key={g} colSpan={2} className="border-l border-border/60 text-center text-xs font-medium uppercase tracking-wide">
                {g}
              </TableHead>
            ))}
          </TableRow>
          <TableRow className="hover:bg-transparent">
            {[0, 1, 2, 3].map((i) => (
              <SubTh key={i} first />
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {d.rows.map((r) => (
            <TableRow key={r.category}>
              <TableCell className="sticky left-0 z-10 bg-background text-sm font-medium">{r.category}</TableCell>
              {cells(r.diamond)}
              {cells(r.gia)}
              {cells(r.gem)}
              {cells(r.total)}
            </TableRow>
          ))}
          <TableRow className="bg-muted/40 font-semibold hover:bg-muted/40">
            <TableCell className="sticky left-0 z-10 bg-muted/40 text-sm">Grand Total</TableCell>
            {cells(d.grand_total.diamond, true)}
            {cells(d.grand_total.gia, true)}
            {cells(d.grand_total.gem, true)}
            {cells(d.grand_total.total, true)}
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}

/* ---------------------------------------------------------------- */
/*  Workbench                                                         */
/* ---------------------------------------------------------------- */

export function ReportsWorkbench() {
  const user = useAuthStore((s) => s.user);
  const lockedBranchId = !user?.is_super_admin && user?.branch_id ? user.branch_id : null;

  const [metal, setMetal] = useState<MetalTab>("Diamond");
  const [report, setReport] = useState<1 | 2 | 3>(1);
  const [branchId, setBranchId] = useState<string>(lockedBranchId ?? "");
  const [date, setDate] = useState(today());

  useEffect(() => {
    if (lockedBranchId) setBranchId(lockedBranchId);
  }, [lockedBranchId]);

  const { data: branches } = useFaSrBranches();
  const { data: payload, loading } = useFaSrDiamondReport(report, {
    branchId: branchId || "all",
    date,
  });
  const { exportFile, busy: exportBusy } = useFaSrExport();

  const branchOptions = useMemo(
    () => [
      { value: "all", label: "All Branches" },
      ...(branches ?? [])
        .filter((b) => (b.status ?? "active") !== "inactive")
        .map((b) => ({ value: b.id, label: branchLabel(b), searchKeywords: `${b.name} ${b.code ?? ""} ${b.mtl_shop_no ?? ""}` })),
    ],
    [branches],
  );

  const meta = payload?.meta;
  const data = payload?.data;
  const kpis = payload?.kpis;

  const onExport = () =>
    void exportFile(
      `/fa-sr/reports/diamond/${report}/export`,
      `Diamond_Report-${report}_${date}`,
      { branch_id: branchId || "all", date },
    );

  const onPrint = () => {
    if (payload) printDiamondReport(report, payload);
  };

  return (
    <div className="space-y-4 p-6">
      {/* Primary metal pill tabs */}
      <PillTabs
        tabs={METAL_TABS.map((m) => ({ key: m as MetalTab, label: m }))}
        active={metal}
        onChange={setMetal}
      />

      {/* Secondary report pill tabs */}
      <PillTabs
        tabs={REPORT_TABS.map((t) => ({ key: t.no as 1 | 2 | 3, label: t.label }))}
        active={report}
        onChange={setReport}
        disabled={() => metal !== "Diamond"}
      />

      <PageHeader
        title={
          <>
            <BarChart3 className="h-6 w-6 shrink-0 text-primary" />
            <span className="flex flex-col">
              <span className="text-sm font-semibold">
                {meta ? `${meta.company} ၊ ${meta.branch_label}` : "29 စိန်ရွှေ ရတနာဆိုင်"}
              </span>
              <span className="text-xs font-normal text-muted-foreground">{REPORT_TITLES[report]}</span>
            </span>
          </>
        }
        subtitle={meta?.date_label}
        actions={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={exportBusy || loading || !payload} onClick={onExport}>
              <Download className="mr-1.5 h-3.5 w-3.5" />
              Export Excel
            </Button>
            <Button type="button" variant="outline" size="sm" disabled={loading || !payload} onClick={onPrint}>
              <Printer className="mr-1.5 h-3.5 w-3.5" />
              Print Report
            </Button>
          </div>
        }
      />

      <FilterBar>
        <FilterField label="ဆိုင်အမှတ်" className="lg:col-span-3">
          <SearchableSelect
            value={branchId || "all"}
            onChange={(v) => setBranchId(v === "all" ? "" : v)}
            options={branchOptions}
            placeholder="All Branches"
            searchThreshold={6}
            disabled={!!lockedBranchId}
          />
        </FilterField>
        <FilterField label="Date" className="lg:col-span-2">
          <Input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value || today())} />
        </FilterField>
      </FilterBar>

      <KpiGrid columns={4}>
        <KpiCard label="TOTAL CLOSING QTY" value={fmtQty(kpis?.closing_qty ?? 0)} />
        <KpiCard label="TOTAL CLOSING AMOUNT" value={fmtAmt(kpis?.closing_amount ?? 0)} unit="Ks" tone="emerald" />
        <KpiCard label="DIAMOND (GIA) AMOUNT" value={fmtAmt(kpis?.gia_amount ?? 0)} unit="Ks" tone="blue" />
        <KpiCard label="DAILY SOLD QTY" value={fmtQty(kpis?.daily_sold_qty ?? 0)} tone="amber" />
      </KpiGrid>

      {metal !== "Diamond" ? (
        <div className="flex h-40 items-center justify-center rounded-lg border border-dashed border-border/70 text-sm text-muted-foreground">
          {metal} reports — coming soon
        </div>
      ) : loading ? (
        <div className="flex h-40 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : !data ? null : (
        <>
          {report === 1 ? <PriceRangeTable d={data as FaSrReportPriceRangeData} /> : null}
          {report === 2 ? (
            <MovementView d={data as FaSrReportMovementData} />
          ) : null}
          {report === 3 ? <BalanceTable d={data as FaSrReportBalanceData} /> : null}
          <SignatureFooter labels={SIGS[report]} />
        </>
      )}
    </div>
  );
}

function MovementView({ d }: { d: FaSrReportMovementData }) {
  return (
    <div className="space-y-6">
      <div>
        <h3 className="mb-2 text-sm font-semibold">{d.qty_title}</h3>
        <MovementTable d={d} rows={d.qty_rows} grand={d.qty_grand_total} openLabel="Opening Qty" closeLabel="Closing Qty" />
      </div>
      <div>
        <p className="mb-1 text-xs italic text-muted-foreground">
          အထက်ဖော်ပြပါ Report အတိုင်း Amount (Value) Report ပါလုပ်ဆောင်ရန်
        </p>
        <h3 className="mb-2 text-sm font-semibold">{d.amount_title}</h3>
        <MovementTable d={d} rows={d.amount_rows} grand={d.amount_grand_total} openLabel="Opening Amount" closeLabel="Closing Amount" />
      </div>
    </div>
  );
}
