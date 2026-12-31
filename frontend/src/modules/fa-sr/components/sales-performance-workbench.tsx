"use client";

import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  useFaSrBranches,
  useFaSrExport,
  useFaSrSalesPerformance,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrSalesPerformanceMetal,
  FaSrSalesPerformancePayload,
  FaSrSalesPerformanceReport,
  FaSrSalesPerformanceSection,
  FaSrSalesPerformanceUnit,
} from "@/modules/fa-sr/types";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { printSalesPerformanceReport } from "@/modules/fa-sr/components/reports-print";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import {
  useInventoryBranchScope,
  useLockedBranchSelection,
  useScopedBranchOptions,
} from "@/modules/fa-sr/use-inventory-branch-scope";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/layout/page-header";
import { ReportFilterBar } from "@/modules/fa-sr/components/report-filter-bar";
import {
  isDatePresetKey,
  isValidIsoDate,
  rangeForPreset,
  yangonIsoDate,
  type ReportDatePresetKey,
} from "@/modules/fa-sr/components/report-filters";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
} from "@/components/ui/table";
import { Download, Loader2, Printer } from "lucide-react";
import { cn } from "@/lib/utils";

const ALL_BRANCHES_TAB = "All Branches";

const METALS: Array<{ tab: string; key: FaSrSalesPerformanceMetal }> = [
  { tab: ALL_BRANCHES_TAB, key: "all" },
  { tab: "Diamond", key: "diamond" },
  { tab: "Platinum", key: "platinum" },
  { tab: "Gold", key: "gold" },
  { tab: "AC Gold", key: "gold-ac" },
  { tab: "Shan Shan NK", key: "gold-nk" },
];

const REPORT_TABS: Array<{ key: FaSrSalesPerformanceReport; label: string }> = [
  { key: "all-net", label: "All Net Sales" },
  { key: "ns-density", label: "NS (Density)" },
  { key: "sale", label: "Sale report" },
  { key: "key-account", label: "Key Account Sale Report" },
];

const OPERATION_GROUPS = [
  { value: "all", label: "All" },
  { value: "Operation Sale", label: "Operation Sale" },
  { value: "Key Account Sale", label: "Key Account Sale" },
];

const reportFromParam = (value: string | null): FaSrSalesPerformanceReport => {
  if (value === "2" || value === "all-net") return "all-net";
  if (value === "ns-density" || value === "sale" || value === "key-account") return value;
  return "all-net";
};

const SIGS = ["Prepared By", "Checked By", "Reviewed By", "Approved By"];

const UNIT_LABELS: Record<FaSrSalesPerformanceUnit, string> = {
  qty: "Qty",
  kyat: "K",
  pe: "P",
  ywe: "Y",
  gram: "Gram",
  amount: "Amount",
};

const branchLabel = (b: FaSrBranch) => b.mtl_shop_no?.trim() || b.name;

const fmtQty = (n: number) =>
  Number(n || 0).toLocaleString("en-US", { maximumFractionDigits: 2 });
const fmtAmt = (n: number) => formatMoney(Number(n || 0));
const cellText = (n: number | undefined, unit: FaSrSalesPerformanceUnit) => {
  const v = Number(n || 0);
  if (v === 0) return "";
  return unit === "amount" ? fmtAmt(v) : fmtQty(v);
};

const groupUnits = (
  group: { units?: FaSrSalesPerformanceUnit[] },
  units: FaSrSalesPerformanceUnit[],
) => (group.units?.length ? group.units : units);

const parentSpans = (groups: Array<{ parent?: string; label: string; units?: FaSrSalesPerformanceUnit[] }>, units: FaSrSalesPerformanceUnit[]) => {
  const spans: Array<{ label: string; span: number }> = [];
  for (const group of groups) {
    const span = groupUnits(group, units).length;
    const label = group.parent?.trim() || group.label;
    const last = spans[spans.length - 1];
    if (last && last.label === label && group.parent) last.span += span;
    else spans.push({ label, span });
  }
  return spans;
};

const THEAD = "[&_tr]:border-b [&_tr]:hover:bg-transparent";
const TH_BASE =
  "border-r border-slate-200/80 bg-slate-50 dark:border-slate-700/80 dark:bg-slate-800/95";
const TH_TOTAL = "bg-amber-50/80 dark:bg-amber-950/30";
const TD_BASE = "border-r border-slate-200/80 dark:border-slate-700/80";
const TD_TOTAL = "bg-amber-50/60 dark:bg-amber-950/20";
const GT_ROW =
  "bg-slate-50 font-semibold hover:bg-slate-50 dark:bg-slate-800/95 dark:hover:bg-slate-800/95";

const isDerivedGroup = (key: string) => key === "total" || key === "net";

/** Top pill tab row — same shell as Reports / Sales Invoices. */
function PillTabs<T extends string | number>({
  tabs,
  active,
  onChange,
}: {
  tabs: ReadonlyArray<{ key: T; label: string }>;
  active: T;
  onChange: (k: T) => void;
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      {tabs.map((t) => (
        <button
          key={String(t.key)}
          type="button"
          onClick={() => onChange(t.key)}
          className={cn(
            "flex items-center gap-2 rounded-full border px-4 py-1.5 text-sm font-medium transition-colors",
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

function SignatureFooter({ labels }: { labels: string[] }) {
  return (
    <div className="mt-14 flex items-end justify-between px-6 pb-4">
      {labels.map((s) => (
        <div
          key={s}
          className="w-40 border-t border-dashed border-border pt-2 text-center text-xs text-muted-foreground"
        >
          {s}
        </div>
      ))}
    </div>
  );
}

/** Title + Excel Export / Print sitting directly above the report table. */
function ReportSectionBar({
  title,
  onExport,
  onPrint,
  exportBusy,
  disabled,
  extra,
}: {
  title: string;
  onExport: () => void;
  onPrint: () => void;
  exportBusy?: boolean;
  disabled?: boolean;
  extra?: ReactNode;
}) {
  return (
    <div className="mb-3 flex flex-col gap-2">
      {extra ? <div className="flex justify-end">{extra}</div> : null}
      <div className="flex flex-col gap-2.5 lg:flex-row lg:items-center lg:justify-between">
        <h3 className="min-w-0 text-sm font-semibold leading-snug">{title}</h3>
        <div className="flex shrink-0 items-center gap-2 self-end lg:self-auto">
        <Button
          type="button"
          size="sm"
          className="h-9 bg-teal-600 text-white hover:bg-teal-700"
          disabled={disabled || exportBusy}
          onClick={onExport}
        >
          <Download className="mr-1.5 h-3.5 w-3.5" />
          Excel Export
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-9 bg-slate-700 text-white hover:bg-slate-800"
          disabled={disabled}
          onClick={onPrint}
        >
          <Printer className="mr-1.5 h-3.5 w-3.5" />
          Print
        </Button>
        </div>
      </div>
    </div>
  );
}

function SalesPerformanceTable({
  payload,
}: {
  payload: Pick<
    FaSrSalesPerformanceSection,
    "units" | "groups" | "rows" | "grand_total" | "by_density" | "layout" | "name_label" | "show_grand_total" | "footer"
  >;
}) {
  const { units, groups, rows, grand_total } = payload;
  const layout = payload.layout ?? "branch";
  const byDensity = layout === "branch" && (!!payload.by_density || rows.some((r) => r.density));
  const flatHeaders = groups.length === 1 && !groups[0]?.label;
  const hasParent = groups.some((g) => !!g.parent);
  const headerRows = flatHeaders ? 1 : hasParent ? 3 : 2;
  const leadSpan = layout === "branch" ? (byDensity ? 4 : 3) : 1;
  const showGrand = payload.show_grand_total !== false && layout !== "measure" ? true : !!payload.show_grand_total;
  const branchSpan = (index: number) => {
    let span = 1;
    while (rows[index + span]?.branch_id === rows[index]?.branch_id) span += 1;
    return span;
  };

  const cellsFor = (map: Record<string, Record<string, number | undefined>>, derived = false) =>
    groups.map((g) =>
      groupUnits(g, units).map((u) => (
        <TableCell
          key={`${g.key}-${u}`}
          className={cn(
            TD_BASE,
            "text-right tabular-nums",
            (derived || isDerivedGroup(g.key) || g.key.endsWith("_net")) && TD_TOTAL,
          )}
        >
          {cellText(map[g.key]?.[u], u)}
        </TableCell>
      )),
    );

  return (
    <Table containerClassName="max-h-none overflow-x-auto border-border/70">
      <thead className={THEAD}>
        <TableRow className="h-9 hover:bg-transparent">
          {layout === "branch" ? (
            <>
              <TableHead rowSpan={headerRows} className={cn(TH_BASE, "text-xs font-medium uppercase tracking-wide")}>
                Branch
              </TableHead>
              <TableHead rowSpan={headerRows} className={cn(TH_BASE, "text-xs font-medium uppercase tracking-wide")}>
                Township
              </TableHead>
              <TableHead rowSpan={headerRows} className={cn(TH_BASE, "text-center text-xs font-medium uppercase tracking-wide")}>
                Type
              </TableHead>
            </>
          ) : (
            <TableHead rowSpan={headerRows} className={cn(TH_BASE, "text-xs font-medium uppercase tracking-wide")}>
              {payload.name_label || "Name"}
            </TableHead>
          )}
          {byDensity ? (
            <TableHead rowSpan={headerRows} className={cn(TH_BASE, "text-xs font-medium uppercase tracking-wide")}>
              Density
            </TableHead>
          ) : null}
          {flatHeaders
            ? groupUnits(groups[0] ?? {}, units).map((u) => (
                <TableHead
                  key={u}
                  className={cn(TH_BASE, "text-center text-xs font-medium uppercase tracking-wide")}
                >
                  {UNIT_LABELS[u]}
                </TableHead>
              ))
            : hasParent
              ? parentSpans(groups, units).map((span) => (
                  <TableHead
                    key={span.label}
                    colSpan={span.span}
                    className={cn(TH_BASE, "text-center text-xs font-medium uppercase tracking-wide")}
                  >
                    {span.label}
                  </TableHead>
                ))
              : groups.map((g) => (
                  <TableHead
                    key={g.key}
                    colSpan={groupUnits(g, units).length}
                    className={cn(
                      TH_BASE,
                      "text-center text-xs font-medium uppercase tracking-wide",
                      (isDerivedGroup(g.key) || g.key.endsWith("_net")) && TH_TOTAL,
                    )}
                  >
                    {g.label}
                  </TableHead>
                ))}
        </TableRow>
        {flatHeaders ? null : hasParent ? (
          <TableRow className="h-9 hover:bg-transparent">
            {groups.map((g) => (
              <TableHead
                key={g.key}
                colSpan={groupUnits(g, units).length}
                className={cn(
                  TH_BASE,
                  "text-center text-xs font-medium uppercase tracking-wide",
                  (isDerivedGroup(g.key) || g.key.endsWith("_net")) && TH_TOTAL,
                )}
              >
                {g.label}
              </TableHead>
            ))}
          </TableRow>
        ) : null}
        {flatHeaders ? null : (
        <TableRow className="h-9 hover:bg-transparent">
          {groups.map((g) =>
            groupUnits(g, units).map((u) => (
              <TableHead
                key={`${g.key}-${u}`}
                className={cn(
                  TH_BASE,
                  "text-center text-[11px] font-medium uppercase tracking-wide",
                  (isDerivedGroup(g.key) || g.key.endsWith("_net")) && TH_TOTAL,
                )}
              >
                {UNIT_LABELS[u]}
              </TableHead>
            )),
          )}
        </TableRow>
        )}
      </thead>
      <TableBody>
        {rows.map((r, i) => {
          const showBranch = layout !== "branch" || i === 0 || rows[i - 1]?.branch_id !== r.branch_id;
          const span = layout === "branch" && showBranch ? branchSpan(i) : 1;
          return (
          <TableRow key={`${r.branch_id}-${r.type}-${r.density ?? ""}-${i}`} className="hover:bg-transparent">
            {layout === "branch" ? (
              showBranch ? (
                <Fragment>
                  <TableCell rowSpan={span} className={cn(TD_BASE, "align-middle font-medium")}>
                    {r.branch}
                  </TableCell>
                  <TableCell rowSpan={span} className={cn(TD_BASE, "align-middle text-muted-foreground")}>
                    {r.township ?? ""}
                  </TableCell>
                </Fragment>
              ) : null
            ) : (
              <TableCell className={cn(TD_BASE, "font-medium")}>{r.branch}</TableCell>
            )}
            {layout === "branch" ? (
              <TableCell className={cn(TD_BASE, "text-center text-muted-foreground")}>
                {r.type}
              </TableCell>
            ) : null}
            {byDensity ? (
              <TableCell className={cn(TD_BASE, "text-muted-foreground")}>{r.density ?? ""}</TableCell>
            ) : null}
            {cellsFor(r.groups, r.branch_id === "net")}
          </TableRow>
          );
        })}
        {showGrand ? (
          <TableRow className={GT_ROW}>
            <TableCell colSpan={leadSpan} className={cn(TD_BASE, "font-semibold")}>
              Grand Total
            </TableCell>
            {cellsFor(grand_total, true)}
          </TableRow>
        ) : null}
        {payload.footer ? (
          <TableRow className={GT_ROW}>
            <TableCell colSpan={leadSpan} className={cn(TD_BASE, "font-semibold")}>
              {payload.footer.label}
            </TableCell>
            {cellsFor(payload.footer.groups, true)}
          </TableRow>
        ) : null}
      </TableBody>
    </Table>
  );
}

/* ---------------------------------------------------------------- */
/*  Workbench                                                        */
/* ---------------------------------------------------------------- */

export function SalesPerformanceWorkbench() {
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialToday = yangonIsoDate();
  const initialFrom = isValidIsoDate(searchParams.get("from_date"))
    ? searchParams.get("from_date")!
    : initialToday;
  const initialTo = isValidIsoDate(searchParams.get("to_date"))
    ? searchParams.get("to_date")!
    : initialFrom;
  const initialPreset = isDatePresetKey(searchParams.get("preset"))
    ? (searchParams.get("preset") as ReportDatePresetKey)
    : initialFrom === initialTo && initialFrom === initialToday
      ? ("today" as ReportDatePresetKey)
      : null;

  const [metal, setMetal] = useState<string>(() => {
    const m = searchParams.get("metal");
    if (m && METALS.some((x) => x.tab === m)) return m;
    return lockedBranchId ? "Diamond" : ALL_BRANCHES_TAB;
  });
  const [report, setReport] = useState<FaSrSalesPerformanceReport>(() =>
    reportFromParam(searchParams.get("report")),
  );
  const [operationGroup, setOperationGroup] = useState(() => {
    const value = searchParams.get("operation_group");
    return value === "Operation Sale" || value === "Key Account Sale" ? value : "all";
  });
  const [branchId, setBranchId] = useState<string>(
    () => lockedBranchId ?? (searchParams.get("branch_id") === "all" ? "" : searchParams.get("branch_id") ?? ""),
  );
  const [fromDate, setFromDate] = useState(initialFrom);
  const [toDate, setToDate] = useState(initialTo < initialFrom ? initialFrom : initialTo);
  const [datePreset, setDatePreset] = useState<ReportDatePresetKey | null>(initialPreset);

  useLockedBranchSelection(setBranchId);

  // Persist shared filters in the URL so metal / report tab switches keep the range.
  useEffect(() => {
    const qs = new URLSearchParams(searchParams.toString());
    qs.set("from_date", fromDate);
    qs.set("to_date", toDate);
    if (datePreset) qs.set("preset", datePreset);
    else qs.delete("preset");
    qs.set("branch_id", branchId || "all");
    qs.set("metal", metal);
    qs.set("report", report);
    if ((report === "all-net" || report === "ns-density") && operationGroup !== "all") {
      qs.set("operation_group", operationGroup);
    } else {
      qs.delete("operation_group");
    }
    const next = qs.toString();
    if (next !== searchParams.toString()) {
      router.replace(`${pathname}?${next}`, { scroll: false });
    }
  }, [branchId, datePreset, fromDate, toDate, metal, report, operationGroup, pathname, router, searchParams]);

  const applyPreset = (key: ReportDatePresetKey) => {
    const range = rangeForPreset(key);
    setDatePreset(key);
    setFromDate(range.from);
    setToDate(range.to);
  };

  const resetFilters = () => {
    const today = yangonIsoDate();
    if (!isBranchLocked) setBranchId("");
    setDatePreset("today");
    setFromDate(today);
    setToDate(today);
    setOperationGroup("all");
  };

  const showOperationGroup = report === "all-net" || report === "ns-density";
  const filtersActive =
    (!isBranchLocked && !!branchId) ||
    datePreset !== "today" ||
    fromDate !== yangonIsoDate() ||
    toDate !== yangonIsoDate() ||
    (showOperationGroup && operationGroup !== "all");

  const onFromChange = (value: string) => {
    const next = value || yangonIsoDate();
    setDatePreset(null);
    setFromDate(next);
    if (next > toDate) setToDate(next);
  };

  const onToChange = (value: string) => {
    const next = value || yangonIsoDate();
    setDatePreset(null);
    setToDate(next);
    if (next < fromDate) setFromDate(next);
  };

  const metalTabs = isBranchLocked ? METALS.filter((m) => m.key !== "all") : METALS;
  const metalKey = metalTabs.find((m) => m.tab === metal)?.key ?? (isBranchLocked ? "diamond" : "all");

  const { data: branches } = useFaSrBranches();
  const perf = useFaSrSalesPerformance(metalKey, report, {
    branchId: branchId || "all",
    fromDate,
    toDate,
    operationGroup: showOperationGroup ? operationGroup : undefined,
  });
  const { exportFile, busy: exportBusy } = useFaSrExport();

  const scopedBranchRows = useScopedBranchOptions(
    useMemo(
      () =>
        (branches ?? [])
          .filter((b) => (b.status ?? "active") !== "inactive")
          .filter((b) => branchLabel(b).toLowerCase() !== "distribution" && b.name.trim().toLowerCase() !== "distribution")
          .map((b) => ({
            value: b.id,
            label: branchLabel(b),
            searchKeywords: `${b.name} ${b.code ?? ""} ${b.mtl_shop_no ?? ""}`,
          })),
      [branches],
    ),
  );
  const branchOptions = useMemo(
    () => [
      ...(isBranchLocked ? [] : [{ value: "all", label: "All Branches" }]),
      ...scopedBranchRows,
    ],
    [isBranchLocked, scopedBranchRows],
  );
  const reportFilters = {
    branchId,
    fromDate,
    toDate,
    datePreset,
    branchOptions,
    isBranchLocked,
    filtersActive,
    onBranchChange: setBranchId,
    onFromChange,
    onToChange,
    onPreset: applyPreset,
    onReset: resetFilters,
  };

  const payload = perf.data ?? null;
  const meta = payload?.meta;
  const exportRangeSlug = fromDate === toDate ? toDate : `${fromDate}_to_${toDate}`;

  const exportQuery = {
    branch_id: branchId || "all",
    from_date: fromDate,
    to_date: toDate,
    operation_group: showOperationGroup && operationGroup !== "all" ? operationGroup : undefined,
  };

  const onExport = (section?: FaSrSalesPerformanceSection) => {
    const label = section?.title || meta?.metal_label || metal;
    void exportFile(
      `/fa-sr/sales-performance/${metalKey}/${report}/export`,
      `${label}_Sales-Performance_${exportRangeSlug}`,
      { ...exportQuery, section: section?.id },
    );
  };

  const onPrint = (section?: FaSrSalesPerformanceSection) => {
    if (!payload) return;
    if (!section) {
      printSalesPerformanceReport(payload);
      return;
    }
    printSalesPerformanceReport({
      ...payload,
      meta: {
        ...payload.meta,
        metal: section.metal,
        metal_label: section.metal_label,
        report_title: section.title || payload.meta.report_title,
      },
      units: section.units,
      groups: section.groups,
      rows: section.rows,
      grand_total: section.grand_total,
      sections: [section],
    });
  };

  return (
    <div className="space-y-4 p-6">
      <PillTabs
        tabs={metalTabs.map((m) => ({ key: m.tab, label: m.tab }))}
        active={metalTabs.some((m) => m.tab === metal) ? metal : metalTabs[0].tab}
        onChange={setMetal}
      />

      <PillTabs
        tabs={REPORT_TABS}
        active={report}
        onChange={setReport}
      />

      <PageHeader
        eyebrow="Sales Performance"
        title={meta ? `${meta.company} ၊ ${meta.branch_label}` : "29 စိန်ရွှေ ရတနာဆိုင်"}
        subtitle={
          meta ? (
            <span className="flex flex-col">
              <span>{meta.report_title}</span>
              <span className="mt-2 inline-flex w-fit items-center gap-1.5 rounded-md border border-slate-200 bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300">
                {meta.date_label}
              </span>
            </span>
          ) : undefined
        }
      />

      <ReportFilterBar {...reportFilters} />

      {showOperationGroup ? (
        <FilterBar>
          <FilterField label="Operation Group" className="lg:col-span-3">
            <Select value={operationGroup} onValueChange={setOperationGroup}>
              <SelectTrigger id="sp-operation-group" className="w-full bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {OPERATION_GROUPS.map((o) => (
                  <SelectItem key={o.value} value={o.value}>
                    {o.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        </FilterBar>
      ) : null}

      {perf.loading ? (
        <div className="flex h-40 items-center justify-center text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : !payload ? null : (
        <div className="space-y-8">
          {(payload.sections?.length ?? 0) > 1 ? (
            <ReportSectionBar
              title={meta?.report_title ?? ""}
              onExport={() => onExport()}
              onPrint={() => onPrint()}
              exportBusy={exportBusy}
              disabled={perf.loading || !payload}
            />
          ) : null}
          {(payload.sections?.length ? payload.sections : [{ ...payload, id: "report", metal_label: meta?.metal_label ?? "", title: meta?.report_title ?? meta?.metal_label ?? "", metal: meta?.metal ?? "diamond" }]).map((section) => (
            <div key={section.id ?? section.title}>
              <ReportSectionBar
                title={section.title || meta?.report_title || section.metal_label}
                onExport={() => onExport(section)}
                onPrint={() => onPrint(section)}
                exportBusy={exportBusy}
                disabled={perf.loading || !payload}
              />
              <SalesPerformanceTable payload={section} />
            </div>
          ))}
          <SignatureFooter labels={SIGS} />
        </div>
      )}
    </div>
  );
}
