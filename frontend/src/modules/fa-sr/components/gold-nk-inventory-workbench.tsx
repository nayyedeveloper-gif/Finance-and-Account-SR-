"use client";

import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  bulkDeleteFaSrInventories,
  fetchFaSrInventoryBulkDeleteCheck,
  getGoldNkInventoryMovements,
  restoreFaSrInventory,
  useFaSrBranches,
  useFaSrDensities,
  useFaSrGoldNkInventories,
  useFaSrGoldNkInventoryImportExport,
  useFaSrGoldNkInventoryMutations,
  useFaSrDensityMutations,
  useFaSrItemCategories,
  useFaSrItemCategoryMutations,
  useFaSrItemGroups,
  useFaSrItemGroupMutations,
  useFaSrItemTypes,
  useFaSrItemTypeMutations,
  useFaSrProductionTypes,
  useFaSrProductionTypeMutations,
  useFaSrSmithNames,
  useFaSrSmithNameMutations,
} from "@/modules/fa-sr/hooks";
import type { FaSrGoldNkInventory, FaSrGoldNkInventoryInput, FaSrStockMovement } from "@/modules/fa-sr/types";
import {
  buildHistoryEvents,
  deriveHistorySummary,
  formatHistoryDateTime,
  HISTORY_KIND_STYLES,
  type HistoryEvent,
} from "@/modules/fa-sr/components/movement-history";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { InventoryBulkActionBar, InventoryBulkDeleteDialog } from "@/modules/fa-sr/components/inventory-bulk-delete-dialog";
import { useAuthStore } from "@/lib/auth-store";
import { FilterBar, FilterField } from "@/components/layout/filter-bar";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ArrowRightLeft, ChevronDown, ChevronUp, Eye, History, Loader2, MoreHorizontal, Pencil, Plus, RotateCcw, ShoppingBag, Trash2, X } from "lucide-react";
import { tStatic, trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { densitySelectOptions } from "@/modules/fa-sr/density-options";

const ALL = "__all__";
const GRAM_PER_KYAT = 16.329;
// Item Code stays pinned on the left, beside the checkbox.
const ITEM_CODE_HEAD =
  "!sticky !left-9 !top-0 !z-20 w-[140px] min-w-[140px] max-w-[140px] h-[4.5rem] !bg-slate-50 dark:!bg-slate-900 !border-r !border-slate-200 dark:!border-slate-700 text-center text-xs tracking-wide";
const ITEM_CODE_CELL =
  "!sticky !left-9 !z-10 w-[140px] min-w-[140px] max-w-[140px] !border-r !border-slate-200 dark:!border-slate-700 p-1.5 bg-card font-medium group-hover:bg-muted";
const CHECK_HEAD =
  "!sticky !left-0 !top-0 !z-20 w-9 min-w-9 max-w-9 h-[4.5rem] !bg-slate-50 dark:!bg-slate-900 !border-r !border-slate-200 dark:!border-slate-700 text-center";
const CHECK_CELL =
  "!sticky !left-0 !z-10 !border-r !border-slate-200 dark:!border-slate-700 p-1.5 text-center bg-card group-hover:bg-muted";
const ACTIONS_COL_W = "w-[9rem] min-w-[9rem] max-w-[9rem]";
const ACTIONS_STICKY_HEAD =
  "sticky right-0 top-0 z-20 !border-l !border-slate-200 dark:!border-slate-700 bg-slate-50 dark:bg-slate-900 h-[4.5rem] text-center text-xs uppercase tracking-wide " +
  ACTIONS_COL_W;
const ACTIONS_STICKY_CELL =
  "sticky right-0 z-10 !border-l !border-slate-200 dark:!border-slate-700 bg-card p-1.5 group-hover:bg-muted " +
  ACTIONS_COL_W;

function gramOf(k?: number | null, p?: number | null, y?: number | null): number | null {
  if (k == null && p == null && y == null) return null;
  return ((((Number(y ?? 0) / 8) + Number(p ?? 0)) / 16) + Number(k ?? 0)) * GRAM_PER_KYAT;
}

function kyatTotal(k?: number | null, p?: number | null, y?: number | null): number | null {
  if (k == null && p == null && y == null) return null;
  return (((Number(y ?? 0) / 8) + Number(p ?? 0)) / 16) + Number(k ?? 0);
}

function num(value: string): number | null {
  const v = value.trim().replace(/,/g, "");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function formatNum(value: number | null | undefined, money = false): string {
  if (value == null || !Number.isFinite(Number(value))) return "";
  const v = Math.abs(Number(value)) < 1e-9 ? 0 : Number(value);
  if (money) {
    return v.toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }
  return v.toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** Excel-like grouping while typing: 1000000.25 → 1,000,000.25 */
function formatNumericInput(value: string): string {
  const [integer, fraction] = value.replace(/,/g, "").split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

function DecimalInput({ value, onChange, onBlur, step, min, max, className, unit, disabled, ...props }: ComponentProps<typeof Input> & { unit?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  const formattedValue = formatNumericInput(String(value ?? ""));

  const commitRaw = (raw: string) => {
    const formatted = formatNumericInput(raw);
    setDraft(formatted);
    onChange?.({ target: { value: formatted } } as React.ChangeEvent<HTMLInputElement>);
  };

  const adjust = (direction: 1 | -1) => {
    const currentText = (draft ?? formattedValue).replace(/,/g, "");
    const current = currentText === "" || currentText === "-" ? 0 : Number(currentText);
    if (!Number.isFinite(current)) return;
    const stepValue = Number(step) > 0 ? Number(step) : 1;
    let next = Math.round((current + direction * stepValue) * 1e6) / 1e6;
    const minNum = min != null ? Number(min) : NaN;
    const maxNum = max != null ? Number(max) : NaN;
    if (Number.isFinite(minNum)) next = Math.max(minNum, next);
    if (Number.isFinite(maxNum)) next = Math.min(maxNum, next);
    commitRaw(String(next));
  };

  return (
    <div className="relative">
      <Input
        {...props}
        disabled={disabled}
        type="text"
        inputMode="decimal"
        className={cn(className, unit ? "pr-14" : "pr-8")}
        value={draft ?? formattedValue}
        onFocus={() => setDraft(formattedValue)}
        onChange={(event) => {
          const input = event.target;
          const raw = input.value.replace(/,/g, "");
          if (!/^-?\d*(\.\d*)?$/.test(raw)) return;
          const position = input.selectionStart ?? input.value.length;
          const charactersBeforeCursor = input.value.slice(0, position).replace(/,/g, "").length;
          const formatted = formatNumericInput(raw);
          let cursor = 0;
          let characters = 0;
          while (cursor < formatted.length && characters < charactersBeforeCursor) {
            if (formatted[cursor] !== ",") characters++;
            cursor++;
          }
          input.value = formatted;
          setDraft(formatted);
          onChange?.(event);
          requestAnimationFrame(() => input.setSelectionRange(cursor, cursor));
        }}
        onBlur={(event) => {
          setDraft(null);
          onBlur?.(event);
        }}
      />
      {unit ? (
        <span className="pointer-events-none absolute inset-y-0 right-8 flex items-center text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
          {unit}
        </span>
      ) : null}
      <div className="absolute inset-y-0 right-0 flex w-7 flex-col justify-center gap-0.5 border-l border-border/70 pr-0.5">
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Increase"
          className="flex h-3.5 w-full items-center justify-center rounded-sm text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjust(1)}
        >
          <ChevronUp className="h-3 w-3" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          disabled={disabled}
          aria-label="Decrease"
          className="flex h-3.5 w-full items-center justify-center rounded-sm text-muted-foreground hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjust(-1)}
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

function UnitDecimalInput({
  unit,
  className,
  ...props
}: ComponentProps<typeof DecimalInput> & { unit: string }) {
  return (
    <DecimalInput
      {...props}
      unit={unit}
      className={cn("text-right tabular-nums", className)}
    />
  );
}

function DrawerCard({
  title,
  className,
  titleClassName,
  children,
}: {
  title: string;
  className?: string;
  titleClassName?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("rounded-xl border border-border/70 bg-card p-4", className)}>
      <p className={cn("mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground", titleClassName)}>
        {trField(title)}
      </p>
      {children}
    </div>
  );
}

function InventoryDrawer({
  open,
  onClose,
  kicker,
  title,
  actions,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  kicker: string;
  title: string;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[80]">
      <div
        className="absolute inset-0 bg-black/45 animate-in fade-in duration-200"
        onClick={onClose}
      />
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-3xl flex-col bg-background shadow-2xl animate-in slide-in-from-right duration-200">
        <div className="flex shrink-0 items-start justify-between gap-3 border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{kicker}</p>
            <h2 className="text-lg font-semibold text-foreground">{title}</h2>
          </div>
          <div className="flex items-center gap-2">
            {actions}
            <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={onClose}>
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-border/80 px-5 py-3 [&_button]:h-9">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  );
}

function ShadedCell({ value }: { value: number | null | undefined }) {
  return (
    <div className="flex h-9 items-center justify-end rounded-md border border-slate-200 bg-slate-100 px-2.5 text-sm tabular-nums text-muted-foreground dark:border-slate-700 dark:bg-slate-800/60">
      {formatNum(value) || "—"}
    </div>
  );
}

function FieldLabel({
  children,
  required = false,
}: {
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {typeof children === "string" ? trField(children) : children}
      {required ? <span className="text-destructive"> *</span> : null}
    </Label>
  );
}

function ViewField({
  label,
  value,
  money = false,
}: {
  label: string;
  value: string | number | null | undefined;
  money?: boolean;
}) {
  const text =
    typeof value === "number" || value === null || value === undefined
      ? formatNum(value as number | null | undefined, money) || "—"
      : value.trim() || "—";
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {trField(label)}
      </p>
      <p className="text-sm tabular-nums">{text}</p>
    </div>
  );
}

function masterNameOptions(
  rows: Array<{ name: string }> | null | undefined,
  current: string,
) {
  const names = (rows ?? []).map((row) => row.name).filter(Boolean);
  const options = [
    { value: "", label: "—", searchKeywords: "clear none blank" },
    ...names.map((name) => ({ value: name, label: name, searchKeywords: name })),
  ];
  if (current && !names.includes(current)) {
    options.splice(1, 0, {
      value: current,
      label: `${current} (current)`,
      searchKeywords: current,
    });
  }
  return options;
}

function emptyDraft(): FaSrGoldNkInventoryInput {
  return {
    sort_order: 0,
    register_date: new Date().toISOString().slice(0, 10),
    goldsmith_date: "",
    item_code: "",
    item_group: "Gold",
    item_type: "NK",
    item_category: "",
    item_name: "",
    density: "",
    density_prefix: "",
    production_type: "",
    smith_name: "",
    every_long_string_ring: "",
    original_k: null,
    original_p: null,
    original_y: null,
    pan_theim_fee: null,
    let_khar_fee: null,
    let_lee_fee: null,
    gold_price: null,
    purchase_amount: null,
    internal_purchase: "",
    branch_id: "",
    branch_name: "",
    opening_qty: 0,
    purchase_qty: 1,
    out_of_date: null,
    out_qty: null,
    out_type: "",
  };
}

export function GoldNkInventoryWorkbench() {
  const t = tStatic;
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState(lockedBranchId ?? "");
  const [stockView, setStockView] = useState<"all" | "in_stock" | "sold_out" | "transferred" | "transferred_out" | "deleted">(
    () => (lockedBranchId ? "in_stock" : "all"),
  );
  const { data, loading, initialLoading, refetch } = useFaSrGoldNkInventories({
    search: search || undefined,
    branchId: (isBranchLocked ? lockedBranchId : branchId) || undefined,
    stockView: stockView === "deleted" ? "deleted" : "all",
  });
  const { data: branches } = useFaSrBranches();
  const { data: itemGroups, refetch: refetchItemGroups } = useFaSrItemGroups();
  const { data: itemTypes, refetch: refetchItemTypes } = useFaSrItemTypes();
  const { data: itemCategories, refetch: refetchItemCategories } = useFaSrItemCategories();
  const { data: densities, refetch: refetchDensities } = useFaSrDensities();
  const { data: productionTypes, refetch: refetchProductionTypes } = useFaSrProductionTypes();
  const { data: smithNames, refetch: refetchSmithNames } = useFaSrSmithNames();
  const { createItemGroup } = useFaSrItemGroupMutations();
  const { createItemType } = useFaSrItemTypeMutations();
  const { createCategory } = useFaSrItemCategoryMutations();
  const { createDensity } = useFaSrDensityMutations();
  const { createProductionType } = useFaSrProductionTypeMutations();
  const { createSmithName } = useFaSrSmithNameMutations();
  const mutations = useFaSrGoldNkInventoryMutations();
  const io = useFaSrGoldNkInventoryImportExport();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FaSrGoldNkInventoryInput>(emptyDraft());
  const [viewRow, setViewRow] = useState<FaSrGoldNkInventory | null>(null);
  const [transferRow, setTransferRow] = useState<FaSrGoldNkInventory | null>(null);
  const [transferForm, setTransferForm] = useState({ destination_branch_id: "", movement_date: "", reference_no: "", notes: "" });
  const [transferSaving, setTransferSaving] = useState(false);
  const [sellRow, setSellRow] = useState<FaSrGoldNkInventory | null>(null);
  const [deleteRow, setDeleteRow] = useState<FaSrGoldNkInventory | null>(null);
  const [historyRow, setHistoryRow] = useState<FaSrGoldNkInventory | null>(null);
  const [movements, setMovements] = useState<FaSrStockMovement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const headerCheckRef = useRef<HTMLInputElement>(null);
  const authUser = useAuthStore((s) => s.user);
  const canManageDeleted =
    !!authUser?.is_super_admin ||
    (authUser?.permissions ?? []).includes("fa_sr.gold_stock.delete");
  const [inlineMasterKey, setInlineMasterKey] = useState<
    "item_group" | "item_type" | "item_category" | "density" | "production_type" | "smith_name" | null
  >(null);
  const [inlineMasterForm, setInlineMasterForm] = useState({ name: "", prefix: "" });
  const [inlineMasterSaving, setInlineMasterSaving] = useState(false);

  const openHistory = async (row: FaSrGoldNkInventory) => {
    if (!row.id) return;
    setHistoryRow(row);
    setMovements([]);
    setHistoryLoading(true);
    try {
      setMovements(await getGoldNkInventoryMovements(row.id));
    } finally {
      setHistoryLoading(false);
    }
  };

  const historyEvents = useMemo<HistoryEvent[]>(
    () =>
      buildHistoryEvents(movements, {
        purchase: t("faSr.kindPurchase"),
        out: (type) => t("faSr.kindOut", { type }),
        adjustment: t("faSr.kindAdjustment"),
        transfer: t("faSr.kindTransfer"),
      }),
    [movements, t],
  );

  const historySummary = useMemo(
    () => deriveHistorySummary(historyEvents),
    [historyEvents],
  );

  const previewGram = gramOf(draft.original_k, draft.original_p, draft.original_y);
  const previewAmount =
    kyatTotal(draft.original_k, draft.original_p, draft.original_y) == null && draft.gold_price == null
      ? null
      : (kyatTotal(draft.original_k, draft.original_p, draft.original_y) ?? 0) * Number(draft.gold_price ?? 0);
  const previewClosing =
    draft.opening_qty == null && draft.purchase_qty == null && draft.out_qty == null
      ? null
      : Number(draft.opening_qty ?? 0) + Number(draft.purchase_qty ?? 0) - Number(draft.out_qty ?? 0);

  const rows = data ?? [];

  // Lock BRANCH to the staff assignment and default STOCK VIEW to In Stock.
  useEffect(() => {
    if (lockedBranchId) {
      setBranchId(lockedBranchId);
      setStockView("in_stock");
      return;
    }
    setBranchId((prev) => (prev === "" ? prev : ""));
  }, [lockedBranchId]);

  const handleBranchChange = (value: string) => {
    if (isBranchLocked) return;
    setBranchId(value === ALL ? "" : value);
    if (value !== ALL) setStockView("in_stock");
  };

  const isZeroClosing = (row: FaSrGoldNkInventory) =>
    row.closing_qty == null || Number(row.closing_qty) <= 0;
  const isMoved = (row: FaSrGoldNkInventory) => {
    if (isZeroClosing(row)) return false;
    const stock = (row.branch_name ?? "").trim();
    const purchase = (row.internal_purchase ?? "").trim();
    return stock !== "" && purchase !== "" && stock.toLowerCase() !== purchase.toLowerCase();
  };
  const isSoldOut = (row: FaSrGoldNkInventory) =>
    isZeroClosing(row) && row.out_type !== "Transferred" && Number(row.out_qty ?? 0) > 0;
  const isTransferredOut = (row: FaSrGoldNkInventory) =>
    isZeroClosing(row) && row.out_type === "Transferred";

  const stockViewCounts = useMemo(
    () => ({
      in_stock: rows.filter((row) => !isZeroClosing(row)).length,
      sold_out: rows.filter(isSoldOut).length,
      transferred: rows.filter(isMoved).length,
      transferred_out: rows.filter(isTransferredOut).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows],
  );

  const visibleRows = useMemo(() => {
    if (stockView === "deleted") return rows;
    if (stockView === "in_stock") return rows.filter((row) => !isZeroClosing(row));
    if (stockView === "sold_out") return rows.filter(isSoldOut);
    if (stockView === "transferred") return rows.filter(isMoved);
    if (stockView === "transferred_out") return rows.filter(isTransferredOut);
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, stockView]);

  const isDeletedView = stockView === "deleted";
  const selectableIds = useMemo(
    () =>
      new Set(
        visibleRows
          .filter((row) => row.id && (!row.deleted_at || (isDeletedView && canManageDeleted)))
          .map((row) => row.id),
      ),
    [visibleRows, isDeletedView, canManageDeleted],
  );
  const selectedVisible = useMemo(
    () => [...selectedIds].filter((id) => selectableIds.has(id)),
    [selectedIds, selectableIds],
  );
  const allVisibleSelected = selectableIds.size > 0 && selectedVisible.length === selectableIds.size;

  useEffect(() => {
    if (headerCheckRef.current) {
      headerCheckRef.current.indeterminate = selectedVisible.length > 0 && !allVisibleSelected;
    }
  }, [selectedVisible.length, allVisibleSelected]);

  useEffect(() => {
    setSelectedIds((prev) => {
      const keep = new Set([...prev].filter((id) => selectableIds.has(id)));
      return keep.size === prev.size ? prev : keep;
    });
  }, [selectableIds]);

  const toggleRowSelected = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const defaultStockView = branchId || isBranchLocked ? "in_stock" : "all";
  const filtersActive =
    draftSearch.trim() !== "" ||
    (!isBranchLocked && branchId !== "") ||
    stockView !== defaultStockView;
  const resetFilters = () => {
    setDraftSearch("");
    setSearch("");
    setBranchId(lockedBranchId ?? "");
    setStockView(lockedBranchId ? "in_stock" : "all");
  };

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);

  const confirmRestore = async (row: FaSrGoldNkInventory) => {
    if (!row.id) return;
    const ok = await mutations.restoreInventory(row.id);
    if (ok) await refetch();
  };

  const confirmBulkRestore = async () => {
    if (!selectedVisible.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      let restored = 0;
      for (const id of selectedVisible) {
        if (await restoreFaSrInventory("gold-nk", id)) restored += 1;
      }
      setSelectedIds(new Set());
      if (restored > 0) {
        toast.success(t("faSr.restoredNRows", { count: restored }));
      }
      await refetch();
    } finally {
      setBulkBusy(false);
    }
  };

  const toggleAllVisible = () => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      for (const id of selectableIds) {
        if (allVisibleSelected) next.delete(id);
        else next.add(id);
      }
      return next;
    });
  };

  const confirmBulkDelete = async (ids: string[], force: boolean) => {
    if (!ids.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      const result = await bulkDeleteFaSrInventories("gold-nk", ids, force);
      if (!result) return;
      setSelectedIds(new Set(result.skipped.map((item) => item.id)));
      setBulkDeleteOpen(false);
      if (result.skipped.length) {
        toast.success(t("faSr.bulkDoneSkipped", { count: result.deleted.length, skipped: result.skipped.length }));
      } else {
        toast.success(t("faSr.bulkDone", { count: result.deleted.length }));
      }
      await refetch();
    } finally {
      setBulkBusy(false);
    }
  };
  const branchOptions = useMemo(
    () => (branches ?? []).map((b) => ({ id: b.id, label: b.mtl_shop_no?.trim() || b.name, name: b.name })),
    [branches],
  );

  const openCreate = () => {
    const next = emptyDraft();
    if (lockedBranchId) {
      const b = branchOptions.find((x) => x.id === lockedBranchId);
      next.branch_id = lockedBranchId;
      next.branch_name = b?.name ?? "";
      next.internal_purchase = b?.name ?? "";
    }
    setEditingId(null);
    setDraft(next);
    setInlineMasterKey(null);
    setInlineMasterForm({ name: "", prefix: "" });
    setEditorOpen(true);
  };

  const openEdit = (row: FaSrGoldNkInventory) => {
    setViewRow(null);
    setEditingId(row.id);
    setDraft({
      sort_order: row.sort_order,
      register_date: row.register_date ?? "",
      goldsmith_date: row.goldsmith_date ?? "",
      item_code: row.item_code ?? "",
      item_group: row.item_group ?? "",
      item_type: row.item_type ?? "",
      item_category: row.item_category ?? "",
      item_name: row.item_name ?? "",
      density: row.density ?? "",
      density_prefix: row.density_prefix ?? "",
      production_type: row.production_type ?? "",
      smith_name: row.smith_name ?? "",
      every_long_string_ring: row.every_long_string_ring ?? "",
      original_k: row.original_k ?? null,
      original_p: row.original_p ?? null,
      original_y: row.original_y ?? null,
      pan_theim_fee: row.pan_theim_fee ?? null,
      let_khar_fee: row.let_khar_fee ?? null,
      let_lee_fee: row.let_lee_fee ?? null,
      gold_price: row.gold_price ?? null,
      purchase_amount: row.purchase_amount ?? null,
      internal_purchase: row.internal_purchase ?? "",
      branch_id: row.branch_id ?? "",
      branch_name: row.branch_name ?? "",
      opening_qty: row.opening_qty ?? null,
      purchase_qty: row.purchase_qty ?? null,
      out_of_date: row.out_of_date ?? null,
      out_qty: row.out_qty ?? null,
      out_type: row.out_type ?? "",
    });
    setInlineMasterKey(null);
    setInlineMasterForm({ name: "", prefix: "" });
    setEditorOpen(true);
  };

  const closeEditor = () => {
    setInlineMasterKey(null);
    setInlineMasterForm({ name: "", prefix: "" });
    setEditorOpen(false);
  };

  const saveInlineMaster = async () => {
    const field = inlineMasterKey;
    if (!field || inlineMasterSaving) return;
    const name = inlineMasterForm.name.trim();
    const prefix = inlineMasterForm.prefix.trim();
    if (!name) {
      toast.error(t("faSr.enterName"));
      return;
    }
    if (field === "density" && !prefix) {
      toast.error(t("faSr.enterPrefix"));
      return;
    }

    setInlineMasterSaving(true);
    try {
      let created: { name: string; prefix?: string } | null = null;
      let refresh: (() => Promise<void>) | null = null;
      if (field === "item_group") {
        created = await createItemGroup({ name });
        refresh = refetchItemGroups;
      } else if (field === "item_type") {
        created = await createItemType({ name });
        refresh = refetchItemTypes;
      } else if (field === "item_category") {
        created = await createCategory({ name });
        refresh = refetchItemCategories;
      } else if (field === "density") {
        created = await createDensity({ name, prefix });
        refresh = refetchDensities;
      } else if (field === "production_type") {
        created = await createProductionType({ name });
        refresh = refetchProductionTypes;
      } else if (field === "smith_name") {
        created = await createSmithName({ name });
        refresh = refetchSmithNames;
      }
      if (!created || !refresh) return;

      await refresh();
      setDraft((prev) => ({
        ...prev,
        [field]: created.name,
        ...(field === "density" ? { density_prefix: created.prefix ?? prefix } : {}),
      }));
      setInlineMasterKey(null);
      setInlineMasterForm({ name: "", prefix: "" });
    } finally {
      setInlineMasterSaving(false);
    }
  };

  const renderMasterField = (
    field: "item_group" | "item_type" | "item_category" | "density" | "production_type" | "smith_name",
    label: string,
    optionsRows: Array<{ name: string }> | null | undefined,
    placeholder: string,
  ) => {
    const value = (draft[field] ?? "") as string;
    const open = inlineMasterKey === field;
    return (
      <div className="space-y-1.5">
        <FieldLabel>{label}</FieldLabel>
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <SearchableSelect
              value={value}
              disabled={mutations.loading || inlineMasterSaving}
              placeholder={placeholder}
              searchPlaceholder={`Search ${label.toLowerCase()}…`}
              options={
                field === "density"
                  ? densitySelectOptions(densities, value)
                  : masterNameOptions(optionsRows, value)
              }
              triggerClassName="h-9"
              onChange={(next) => {
                if (field === "density") {
                  const match = (densities ?? []).find((density) => density.name === next);
                  setDraft((prev) => ({
                    ...prev,
                    density: next,
                    density_prefix: next ? (match?.prefix ?? prev.density_prefix ?? "") : "",
                  }));
                  return;
                }
                setField(field, next);
              }}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            disabled={mutations.loading || inlineMasterSaving}
            title={`Add new ${label}`}
            onClick={() => {
              setInlineMasterKey(open ? null : field);
              setInlineMasterForm({ name: "", prefix: "" });
            }}
          >
            <Plus className="h-3.5 w-3.5" />
          </Button>
        </div>
        {open ? (
          <div className="space-y-2 rounded-lg border border-border/70 bg-background p-3">
            <div className={cn("grid gap-2", field === "density" ? "sm:grid-cols-2" : "")}>
              <Input
                autoFocus
                value={inlineMasterForm.name}
                disabled={inlineMasterSaving}
                placeholder={t("faSr.addNewPh", { label: trField(label).toLowerCase() })}
                onChange={(e) => setInlineMasterForm((form) => ({ ...form, name: e.target.value }))}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void saveInlineMaster();
                  }
                }}
              />
              {field === "density" ? (
                <Input
                  value={inlineMasterForm.prefix}
                  disabled={inlineMasterSaving}
                  placeholder={t("faSr.prefixPh")}
                  onChange={(e) => setInlineMasterForm((form) => ({ ...form, prefix: e.target.value }))}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      void saveInlineMaster();
                    }
                  }}
                />
              ) : null}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={inlineMasterSaving}
                onClick={() => setInlineMasterKey(null)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={inlineMasterSaving}
                onClick={() => void saveInlineMaster()}
              >
                {inlineMasterSaving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                Add
              </Button>
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  const save = async () => {
    if (!editingId) {
      const missing: string[] = [];
      if (!draft.register_date?.trim()) missing.push("Register Date");
      if (!draft.internal_purchase?.trim()) missing.push("Internal Purchase");
      if (draft.purchase_qty == null || Number(draft.purchase_qty) <= 0) missing.push("Purchase Qty");
      if (missing.length) {
        toast.error(t("faSr.fillRequired", { fields: missing.map(trField).join(", ") }));
        return;
      }
    }
    const payload = {
      ...draft,
      branch_id: draft.branch_id || null,
      register_date: draft.register_date || null,
      goldsmith_date: draft.goldsmith_date || null,
    };
    const ok = editingId
      ? await mutations.updateInventory(editingId, payload)
      : await mutations.createInventory(payload);
    if (ok) {
      closeEditor();
      await refetch();
    }
  };

  const setField = <K extends keyof FaSrGoldNkInventoryInput>(key: K, value: FaSrGoldNkInventoryInput[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const openTransfer = (row: FaSrGoldNkInventory) => {
    const today = new Date().toISOString().slice(0, 10);
    setTransferForm({ destination_branch_id: "", movement_date: today, reference_no: "", notes: "" });
    setTransferRow(row);
  };

  const saveTransfer = async () => {
    if (!transferRow?.id || transferSaving) return;
    setTransferSaving(true);
    try {
      const ok = await mutations.transferInventory(transferRow.id, {
        destination_branch_id: transferForm.destination_branch_id,
        movement_date: transferForm.movement_date || null,
        reference_no: transferForm.reference_no || null,
        notes: transferForm.notes || null,
      });
      if (ok) {
        setTransferRow(null);
        await refetch();
      }
    } finally {
      setTransferSaving(false);
    }
  };

  const isNewPurchase = !editingId;
  const intakeBranchId =
    branchOptions.find((b) => b.name === draft.internal_purchase || b.label === draft.internal_purchase)?.id ?? "";
  const purchaseMissing =
    isNewPurchase &&
    (!draft.register_date?.trim() ||
      !draft.internal_purchase?.trim() ||
      draft.purchase_qty == null ||
      Number(draft.purchase_qty) <= 0);
  const branchSelectOptions = useMemo(
    () => [
      { value: "", label: t("faSr.selectBranchPh"), searchKeywords: "clear none blank" },
      ...branchOptions.map((b) => ({
        value: b.id,
        label: b.label,
        searchKeywords: `${b.name} ${b.label}`,
      })),
    ],
    [branchOptions, t],
  );
  const previewClosingGram =
    previewClosing != null && previewGram != null ? previewClosing * previewGram : null;

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t("faSr.stockInventory")}
        title={t("faSr.goldNkInventoryTitle")}
        subtitle={t("faSr.goldNkInventoryDesc")}
        actions={
          <>
            <ImportExportButtons
              busy={io.busy}
              onDownloadTemplate={() => io.downloadTemplate()}
              onImportFile={async (file, resolutions) => {
                const ok = await io.importInventories(file, {}, resolutions);
                if (ok) await refetch();
                return !!ok;
              }}
              onPreflightImport={(file) => io.preflightImport(file)}
              onExport={() => io.exportInventories("xlsx")}
            />
            <Button onClick={openCreate} disabled={io.busy}>
              <Plus className="mr-1 h-4 w-4" />
              {t("faSr.newPurchase")}
            </Button>
          </>
        }
      />

      <FilterBar>
        <FilterField label={t("common.search")}>
          <Input value={draftSearch} onChange={(e) => setDraftSearch(e.target.value)} placeholder={t("common.search")} />
        </FilterField>
        {!isBranchLocked ? (
          <FilterField label={t("faSr.branch")}>
            <Select value={branchId || ALL} onValueChange={handleBranchChange}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>{t("faSr.allBranches")}</SelectItem>
                {branchOptions.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        ) : null}
        <FilterField label={t("faSr.stockView")}>
          <Select
            value={stockView}
            onValueChange={(v) =>
              setStockView(v as "all" | "in_stock" | "sold_out" | "transferred" | "transferred_out" | "deleted")
            }
          >
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">{t("faSr.optAll")} ({rows.length})</SelectItem>
              <SelectItem value="in_stock">{t("faSr.optInStock")} ({stockViewCounts.in_stock})</SelectItem>
              <SelectItem value="sold_out">{t("faSr.optSoldOut")} ({stockViewCounts.sold_out})</SelectItem>
              <SelectItem value="transferred">{t("faSr.optTransferred")} ({stockViewCounts.transferred})</SelectItem>
              <SelectItem value="transferred_out">{t("faSr.optTransferredOut")} ({stockViewCounts.transferred_out})</SelectItem>
              {canManageDeleted ? (
                <SelectItem value="deleted">
                  {t("faSr.stockViewDeleted")}{stockView === "deleted" ? ` (${rows.length})` : ""}
                </SelectItem>
              ) : null}
            </SelectContent>
          </Select>
        </FilterField>
        <div className="mt-1 flex items-center justify-between border-t border-slate-200 pt-3 sm:col-span-2 md:col-span-3 lg:col-span-12 dark:border-slate-800/80">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {loading && !visibleRows.length
              ? t("faSr.searching")
              : t("faSr.filterFoundCount", { count: visibleRows.length })}
          </p>
          {filtersActive ? (
            <button
              type="button"
              onClick={resetFilters}
              className="text-xs font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            >
              {t("common.clearFilters")}
            </button>
          ) : null}
        </div>
      </FilterBar>

      <div className="overflow-x-auto rounded-xl border border-border/80">
        <Table className="min-w-[140rem] border-separate border-spacing-0">
          <TableHeader className="[&_th]:align-middle" style={{ fontFamily: "Pyidaungsu, sans-serif" }}>
            <TableRow className="hover:bg-transparent">
              <TableHead rowSpan={2} className={CHECK_HEAD}>
                <input
                  ref={headerCheckRef}
                  type="checkbox"
                  className="h-4 w-4 cursor-pointer accent-slate-600"
                  checked={allVisibleSelected}
                  disabled={selectableIds.size === 0}
                  onChange={toggleAllVisible}
                  title={t("faSr.selectAllRows")}
                />
              </TableHead>
              {[
                "Register\nDate",
                "Goldsmith\nDate",
              ].map((h) => (
                <TableHead key={h} rowSpan={2} className="h-[4.5rem] whitespace-pre-line border-r text-center text-xs tracking-wide">
                  {h}
                </TableHead>
              ))}
              <TableHead rowSpan={2} className={ITEM_CODE_HEAD}>
                Item Code
              </TableHead>
              {["Item Group", "Item Type", "Item Category", "Item Name", "Density", "Density Prefix", "Production Type", "Smith Name", "Every long string/ring"].map((h) => (
                <TableHead key={h} rowSpan={2} className="h-[4.5rem] whitespace-pre-line border-r text-center text-xs tracking-wide">
                  {h}
                </TableHead>
              ))}
              <TableHead
                colSpan={4}
                className="h-9 border-r !bg-slate-200 text-center text-xs font-bold normal-case tracking-wide !text-slate-900 dark:!bg-slate-700 dark:!text-slate-50"
              >
                အထည်ချိန် (Original )
              </TableHead>
              {[
                "ပန်းတိမ်လက်ခ",
                "လက္ကား လက်ခ",
                "လက်လီ လက်ခ",
                "Gold Price",
                "Purchase Amount",
                "Internal Purchase",
                "Stock Branch",
                "Opening Qty",
                "Purchase Qty",
                "Out Of Date",
                "Out Qty",
                "Out Type",
                "Closing Qty",
                "Closing Gram",
              ].map((h) => (
                <TableHead key={h} rowSpan={2} className="h-[4.5rem] whitespace-nowrap border-r text-center text-xs tracking-wide">
                  {h}
                </TableHead>
              ))}
              <TableHead rowSpan={2} className={ACTIONS_STICKY_HEAD}>
                {t("common.actions")}
              </TableHead>
            </TableRow>
            <TableRow className="hover:bg-transparent">
              {["ကျပ်", "ပဲ", "ရွေး", "Gram"].map((h) => (
                <TableHead
                  key={h}
                  className="!top-9 h-9 min-w-[4.5rem] border-r !bg-slate-200 text-center text-xs font-semibold normal-case tracking-wide !text-slate-900 dark:!bg-slate-700 dark:!text-slate-50"
                >
                  {h}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialLoading ? (
              <TableRow>
                <TableCell colSpan={32} className="py-16 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  {t("common.loading")}
                </TableCell>
              </TableRow>
            ) : visibleRows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={32} className="py-16 text-center text-muted-foreground">
                  {t("common.noData")}
                </TableCell>
              </TableRow>
            ) : (
              visibleRows.map((row) => {
                const busy = mutations.loading || io.busy;
                const zeroClosing = row.closing_qty != null && Number(row.closing_qty) <= 0;
                const transferred = zeroClosing && row.out_type === "Transferred";
                const deleted = !!row.deleted_at;
                const soldOut = zeroClosing && !transferred && Number(row.out_qty ?? 0) > 0;
                const selected = !!row.id && selectedIds.has(row.id);
                const rowBg = transferred || deleted ? "bg-slate-50 dark:bg-slate-800/40" : selected ? "bg-blue-50/70 dark:bg-blue-500/10" : "";
                const stickyBg = transferred || deleted ? "bg-slate-100 dark:bg-slate-800" : selected ? "bg-blue-50 dark:bg-blue-950" : "";
                return (
                  <TableRow
                    key={row.id}
                    className={cn("group", rowBg, (transferred || deleted) && "text-slate-400 dark:text-slate-500")}
                  >
                    <TableCell className={cn(CHECK_CELL, stickyBg)}>
                      {row.id && selectableIds.has(row.id) ? (
                        <input
                          type="checkbox"
                          className="h-4 w-4 cursor-pointer accent-slate-600"
                          checked={selectedIds.has(row.id)}
                          disabled={busy || bulkBusy}
                          onChange={() => toggleRowSelected(row.id)}
                          title={t("faSr.selectRow")}
                        />
                      ) : null}
                    </TableCell>
                    <TableCell>{row.register_date || "—"}</TableCell>
                    <TableCell>{row.goldsmith_date || "—"}</TableCell>
                    <TableCell className={cn(ITEM_CODE_CELL, stickyBg)}>
                      <div className="flex items-center gap-1.5">
                        <span>{row.item_code || "—"}</span>
                        {deleted ? (
                          <span className="rounded-full bg-rose-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-rose-700 dark:bg-rose-500/15 dark:text-rose-300">
                            {t("faSr.badgeDeleted")}
                          </span>
                        ) : soldOut ? (
                          <span className="rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-destructive">
                            {t("faSr.badgeSold")}
                          </span>
                        ) : transferred ? (
                          <span className="rounded-full bg-slate-200/80 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-slate-600 dark:bg-slate-700/60 dark:text-slate-300">
                            {t("faSr.badgeTransferredOut")}
                          </span>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>{row.item_group || "—"}</TableCell>
                    <TableCell>{row.item_type || "—"}</TableCell>
                    <TableCell>{row.item_category || "—"}</TableCell>
                    <TableCell>{row.item_name || "—"}</TableCell>
                    <TableCell>{row.density || "—"}</TableCell>
                    <TableCell>{row.density_prefix || "—"}</TableCell>
                    <TableCell>{row.production_type || "—"}</TableCell>
                    <TableCell>{row.smith_name || "—"}</TableCell>
                    <TableCell>{row.every_long_string_ring || "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.original_k ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.original_p ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.original_y ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.original_gram != null ? Number(row.original_gram).toFixed(2) : "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.pan_theim_fee ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.let_khar_fee ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.let_lee_fee ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.gold_price ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.purchase_amount != null ? Number(row.purchase_amount).toFixed(2) : "—"}</TableCell>
                    <TableCell className="min-w-[10rem]">{row.internal_purchase || "—"}</TableCell>
                    <TableCell className="min-w-[230px]">
                      {(() => {
                        const purchase = (row.internal_purchase ?? "").trim();
                        const stock = (row.branch_name ?? "").trim();
                        const moved = !!stock && stock !== purchase;
                        return moved ? (
                          <span className="mx-2 inline-flex items-center whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300">
                            ⇄ {stock}
                          </span>
                        ) : (
                          stock || "—"
                        );
                      })()}
                    </TableCell>
                    <TableCell className="tabular-nums">{row.opening_qty ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.purchase_qty ?? "—"}</TableCell>
                    <TableCell>{row.out_of_date || "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.out_qty ?? "—"}</TableCell>
                    <TableCell>{row.out_type || "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.closing_qty ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.closing_gram != null ? Number(row.closing_gram).toFixed(2) : "—"}</TableCell>
                    <TableCell className={cn(ACTIONS_STICKY_CELL, stickyBg)}>
                      <div className="flex items-center justify-center gap-0.5">
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          disabled={busy}
                          onClick={() => setViewRow(row)}
                          title={t("common.view")}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          disabled={busy || zeroClosing || deleted}
                          onClick={() => openEdit(row)}
                          title={t("common.edit")}
                        >
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="icon"
                          variant="ghost"
                          className="h-8 w-8"
                          disabled={busy || transferSaving || !row.id || Number(row.closing_qty ?? 0) < 1 || deleted}
                          onClick={() => openTransfer(row)}
                          title={t("faSr.transferBranch")}
                        >
                          <ArrowRightLeft className="h-4 w-4" />
                        </Button>
                        <DropdownMenu>
                          <DropdownMenuTrigger
                            render={
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                className="h-8 w-8"
                                disabled={!row.id}
                                title={t("faSr.moreActions")}
                              >
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            }
                          />
                          <DropdownMenuContent align="end" className="w-44">
                            <DropdownMenuItem
                              disabled={busy || Number(row.closing_qty ?? 0) < 1 || deleted}
                              onClick={() => setSellRow(row)}
                            >
                              <ShoppingBag className="h-4 w-4" />
                              {t("faSr.markSoldOut")}
                            </DropdownMenuItem>
                            <DropdownMenuItem onClick={() => void openHistory(row)}>
                              <History className="h-4 w-4" />
                              {t("faSr.movementHistory")}
                            </DropdownMenuItem>
                            {deleted && canManageDeleted ? (
                              <DropdownMenuItem
                                disabled={busy}
                                onClick={() => void confirmRestore(row)}
                              >
                                <RotateCcw className="h-4 w-4" />
                                {t("faSr.restore")}
                              </DropdownMenuItem>
                            ) : null}
                            {!deleted ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  variant="destructive"
                                  disabled={busy}
                                  onClick={() => setDeleteRow(row)}
                                >
                                  <Trash2 className="h-4 w-4" />
                                  {t("common.delete")}
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <InventoryBulkActionBar
        count={selectedVisible.length}
        busy={bulkBusy || io.busy}
        onClear={() => setSelectedIds(new Set())}
        onExport={
          isDeletedView
            ? undefined
            : () => io.exportInventories("xlsx", { ids: selectedVisible.join(",") })
        }
        onDelete={isDeletedView ? undefined : () => setBulkDeleteOpen(true)}
        onRestore={isDeletedView && canManageDeleted ? () => void confirmBulkRestore() : undefined}
      />

      <InventoryBulkDeleteDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        ids={selectedVisible}
        busy={bulkBusy}
        canForce={!!authUser?.is_super_admin}
        check={(ids) => fetchFaSrInventoryBulkDeleteCheck("gold-nk", ids)}
        onConfirm={confirmBulkDelete}
      />

      <InventoryDrawer
        open={!!viewRow}
        onClose={() => setViewRow(null)}
        kicker={t("faSr.goldNkInventoryTitle")}
        title={viewRow?.item_code?.trim() || "…"}
        actions={
          viewRow && !viewRow.deleted_at && Number(viewRow.closing_qty ?? 0) > 0 ? (
            <Button type="button" variant="outline" size="sm" disabled={mutations.loading} onClick={() => openEdit(viewRow)}>
              <Pencil className="mr-1.5 h-3.5 w-3.5" />
              {t("common.edit")}
            </Button>
          ) : null
        }
      >
        {viewRow ? (
          <div className="space-y-4">
            <DrawerCard title="Intake &amp; Branch">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <ViewField label="Item Code" value={viewRow.item_code} />
                <ViewField label="Internal Purchase" value={viewRow.internal_purchase} />
                <ViewField label="Register Date" value={viewRow.register_date} />
                <ViewField label="Goldsmith Date" value={viewRow.goldsmith_date} />
                <ViewField label="Stock Branch" value={viewRow.branch_name} />
                <ViewField label="Opening Qty" value={viewRow.opening_qty} />
                <ViewField label="Purchase Qty" value={viewRow.purchase_qty} />
                <ViewField label="Out Of Date" value={viewRow.out_of_date} />
                <ViewField label="Out Qty" value={viewRow.out_qty} />
                <ViewField label="Out Type" value={viewRow.out_type} />
              </div>
            </DrawerCard>
            <DrawerCard title="Item Specifications" className="bg-slate-50/60 dark:bg-slate-800/30">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <ViewField label="Item Group" value={viewRow.item_group} />
                <ViewField label="Item Type" value={viewRow.item_type} />
                <ViewField label="Item Category" value={viewRow.item_category} />
                <ViewField label="Item Name" value={viewRow.item_name} />
                <ViewField label="Density" value={viewRow.density} />
                <ViewField label="Density Prefix" value={viewRow.density_prefix} />
                <ViewField label="Production Type" value={viewRow.production_type} />
                <ViewField label="Smith Name" value={viewRow.smith_name} />
                <ViewField label="Every long string/ring" value={viewRow.every_long_string_ring} />
              </div>
            </DrawerCard>
            <DrawerCard title="Original Weight">
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-4">
                <ViewField label="ကျပ်" value={viewRow.original_k} />
                <ViewField label="ပဲ" value={viewRow.original_p} />
                <ViewField label="ရွေး" value={viewRow.original_y} />
                <ViewField label="Gram" value={viewRow.original_gram} />
              </div>
            </DrawerCard>
            <DrawerCard title="Pricing &amp; Totals">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <ViewField label="ပန်းတိမ်လက်ခ" value={viewRow.pan_theim_fee} money />
                <ViewField label="လက္ကား လက်ခ" value={viewRow.let_khar_fee} money />
                <ViewField label="လက်လီ လက်ခ" value={viewRow.let_lee_fee} money />
                <ViewField label="Gold Price" value={viewRow.gold_price} money />
                <ViewField label="Purchase Amount" value={viewRow.purchase_amount} money />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-border/70 bg-slate-100 px-3 py-3 dark:bg-slate-800/60 sm:grid-cols-2">
                <ViewField label="Closing Qty" value={viewRow.closing_qty} />
                <ViewField label="Closing Gram" value={viewRow.closing_gram} />
              </div>
            </DrawerCard>
          </div>
        ) : null}
      </InventoryDrawer>

      <InventoryDrawer
        open={editorOpen}
        onClose={closeEditor}
        kicker={t("faSr.goldNkInventoryTitle")}
        title={
          (isNewPurchase ? t("faSr.newPurchase") : t("common.edit")) +
          (draft.item_code?.trim() ? " — " + draft.item_code.trim() : "")
        }
        footer={
          <>
            {purchaseMissing ? (
              <p className="w-full text-left text-xs text-muted-foreground sm:order-first sm:mr-auto sm:w-auto">
                {t("faSr.requiredHint")}
              </p>
            ) : null}
            <Button type="button" variant="outline" disabled={mutations.loading} onClick={closeEditor}>
              {t("common.cancel")}
            </Button>
            <Button type="button" disabled={mutations.loading} onClick={() => void save()}>
              {mutations.loading ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {isNewPurchase ? t("faSr.savePurchase") : t("common.save")}
            </Button>
          </>
        }
      >
        <div className="space-y-4 [&_input]:h-9 [&_input]:border-slate-300 [&_input]:bg-background [&_button[role=combobox]]:h-9 [&_button[role=combobox]]:border-slate-300 dark:[&_input]:bg-background/60">
          <DrawerCard title="Intake &amp; Branch">
            <div className="grid gap-3.5 sm:grid-cols-3">
              <div className="space-y-1.5">
                <FieldLabel>Item Code</FieldLabel>
                <Input
                  value={draft.item_code ?? ""}
                  disabled={mutations.loading}
                  onChange={(e) => setField("item_code", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel required={isNewPurchase}>Internal Purchase</FieldLabel>
                <SearchableSelect
                  value={intakeBranchId}
                  disabled={mutations.loading || !isNewPurchase || isBranchLocked}
                  placeholder={t("faSr.selectBranchPh")}
                  searchPlaceholder={t("faSr.searchBranchPh")}
                  options={branchSelectOptions}
                  triggerClassName="h-9"
                  onChange={(value) => {
                    const branch = branchOptions.find((b) => b.id === value);
                    setDraft((prev) => ({
                      ...prev,
                      internal_purchase: branch?.name ?? "",
                      ...(isNewPurchase
                        ? { branch_id: value || "", branch_name: branch?.name ?? "" }
                        : {}),
                    }));
                  }}
                />
                <p className="text-xs text-muted-foreground">{t("faSr.hintIntakeBranch")}</p>
              </div>
              <div className="space-y-1.5">
                <FieldLabel required={isNewPurchase}>Register Date</FieldLabel>
                <Input
                  type="date"
                  value={draft.register_date ?? ""}
                  disabled={mutations.loading}
                  onChange={(e) => setField("register_date", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel>Goldsmith Date</FieldLabel>
                <Input
                  type="date"
                  value={draft.goldsmith_date ?? ""}
                  disabled={mutations.loading}
                  onChange={(e) => setField("goldsmith_date", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel>Opening Qty</FieldLabel>
                <Input
                  inputMode="decimal"
                  className="text-right tabular-nums"
                  disabled={mutations.loading}
                  value={draft.opening_qty ?? ""}
                  onChange={(e) => setField("opening_qty", num(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel required={isNewPurchase}>Purchase Qty</FieldLabel>
                <Input
                  inputMode="decimal"
                  className="text-right tabular-nums"
                  disabled={mutations.loading}
                  value={draft.purchase_qty ?? ""}
                  onChange={(e) => setField("purchase_qty", num(e.target.value))}
                />
              </div>
              {!isNewPurchase ? (
                <div className="space-y-1.5">
                  <FieldLabel>Stock Branch</FieldLabel>
                  <SearchableSelect
                    value={draft.branch_id || ""}
                    disabled={mutations.loading || isBranchLocked}
                    placeholder={t("faSr.selectStockBranchPh")}
                    searchPlaceholder={t("faSr.searchBranchPh")}
                    options={branchSelectOptions}
                    triggerClassName="h-9"
                    onChange={(value) => {
                      const branch = branchOptions.find((b) => b.id === value);
                      setDraft((prev) => ({
                        ...prev,
                        branch_id: value || "",
                        branch_name: branch?.name ?? "",
                      }));
                    }}
                  />
                </div>
              ) : null}
            </div>
          </DrawerCard>

          <DrawerCard title="Item Specifications" className="bg-slate-50/60 dark:bg-slate-800/30">
            <div className="grid gap-3.5 sm:grid-cols-2">
              {renderMasterField("item_group", "Item Group", itemGroups, trField("Select group…"))}
              {renderMasterField("item_type", "Item Type", itemTypes, trField("Select type…"))}
              {renderMasterField("item_category", "Item Category", itemCategories, trField("Select category…"))}
              <div className="space-y-1.5">
                <FieldLabel>Item Name</FieldLabel>
                <Input
                  value={draft.item_name ?? ""}
                  disabled={mutations.loading}
                  onChange={(e) => setField("item_name", e.target.value)}
                />
              </div>
              {renderMasterField("density", "Density", densities, trField("Select density…"))}
              {renderMasterField("production_type", "Production Type", productionTypes, trField("Select type…"))}
              {renderMasterField("smith_name", "Smith Name", smithNames, trField("Select smith…"))}
              <div className="space-y-1.5">
                <FieldLabel>Every long string/ring</FieldLabel>
                <Input
                  value={draft.every_long_string_ring ?? ""}
                  disabled={mutations.loading}
                  onChange={(e) => setField("every_long_string_ring", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel>Density Prefix</FieldLabel>
                <Input
                  value={draft.density_prefix ?? ""}
                  disabled={mutations.loading || inlineMasterSaving}
                  onChange={(e) => setField("density_prefix", e.target.value)}
                />
              </div>
            </div>
          </DrawerCard>

          <DrawerCard title="Weight Stage">
            <div className="overflow-x-auto">
              <div className="min-w-[400px] space-y-2">
                <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center gap-2 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                  <span>{trField("Weight Stage")}</span>
                  <span className="text-right">ကျပ်</span>
                  <span className="text-right">ပဲ</span>
                  <span className="text-right">ရွေး</span>
                  <span className="text-right">{trField("Gram")}</span>
                </div>
                <div className="grid grid-cols-[minmax(0,1.4fr)_repeat(4,minmax(0,1fr))] items-center gap-2">
                  <span className="pr-2 text-xs font-medium text-foreground">{trField("Original Weight")}</span>
                  <DecimalInput
                    inputMode="decimal"
                    className="h-9 text-right tabular-nums"
                    disabled={mutations.loading}
                    value={
                      draft.original_k == null || Number.isNaN(Number(draft.original_k))
                        ? ""
                        : String(draft.original_k)
                    }
                    onChange={(e) => setField("original_k", num(e.target.value))}
                  />
                  <DecimalInput
                    inputMode="decimal"
                    className="h-9 text-right tabular-nums"
                    disabled={mutations.loading}
                    value={
                      draft.original_p == null || Number.isNaN(Number(draft.original_p))
                        ? ""
                        : String(draft.original_p)
                    }
                    onChange={(e) => setField("original_p", num(e.target.value))}
                  />
                  <DecimalInput
                    inputMode="decimal"
                    className="h-9 text-right tabular-nums"
                    disabled={mutations.loading}
                    value={
                      draft.original_y == null || Number.isNaN(Number(draft.original_y))
                        ? ""
                        : String(draft.original_y)
                    }
                    onChange={(e) => setField("original_y", num(e.target.value))}
                  />
                  <ShadedCell value={previewGram} />
                </div>
              </div>
            </div>
          </DrawerCard>

          <DrawerCard title="Stock &amp; Pricing Totals" className="overflow-hidden p-0" titleClassName="px-4 pt-4">
            <div className="grid gap-3.5 px-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <FieldLabel>ပန်းတိမ်လက်ခ</FieldLabel>
                <UnitDecimalInput
                  unit="Ks"
                  disabled={mutations.loading}
                  value={draft.pan_theim_fee ?? ""}
                  onChange={(e) => setField("pan_theim_fee", num(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel>လက္ကား လက်ခ</FieldLabel>
                <UnitDecimalInput
                  unit="Ks"
                  disabled={mutations.loading}
                  value={draft.let_khar_fee ?? ""}
                  onChange={(e) => setField("let_khar_fee", num(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel>လက်လီ လက်ခ</FieldLabel>
                <UnitDecimalInput
                  unit="Ks"
                  disabled={mutations.loading}
                  value={draft.let_lee_fee ?? ""}
                  onChange={(e) => setField("let_lee_fee", num(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel>Purchase Amount</FieldLabel>
                <UnitDecimalInput
                  unit="Ks"
                  disabled={mutations.loading || draft.gold_price != null}
                  value={draft.purchase_amount ?? ""}
                  onChange={(e) => setField("purchase_amount", num(e.target.value))}
                />
              </div>
              <div className="space-y-1.5">
                <FieldLabel>Gold Price</FieldLabel>
                <UnitDecimalInput
                  unit="Ks"
                  disabled={mutations.loading}
                  value={draft.gold_price ?? ""}
                  onChange={(e) => setField("gold_price", num(e.target.value))}
                />
              </div>
            </div>
            <div className="mt-4 grid gap-3 border-t border-slate-200 bg-slate-100 px-4 py-3 dark:border-slate-700 dark:bg-slate-800/60 sm:grid-cols-3">
              <ViewField label="Purchase Amount" value={previewAmount} money />
              <ViewField label="Closing Qty" value={previewClosing} />
              <ViewField label="Closing Gram" value={previewClosingGram} />
            </div>
          </DrawerCard>
        </div>
      </InventoryDrawer>

      <Dialog open={!!transferRow} onOpenChange={(open) => !open && !transferSaving && setTransferRow(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("faSr.transferTitle", { code: transferRow?.item_code?.trim() || transferRow?.item_name || "" })}</DialogTitle>
            <DialogDescription>
              {t("faSr.transferDesc")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel>Destination Branch</FieldLabel>
              <SearchableSelect
                value={transferForm.destination_branch_id}
                disabled={transferSaving}
                placeholder={t("faSr.selectBranchPh")}
                searchPlaceholder={t("faSr.searchBranchPh")}
                options={branchSelectOptions.filter((option) => {
                  const currentStockId = transferRow?.branch_id;
                  if (currentStockId) return option.value !== currentStockId;
                  const currentStockName = (transferRow?.branch_name || transferRow?.internal_purchase || "").trim();
                  return branchOptions.find((b) => b.id === option.value)?.name !== currentStockName;
                })}
                onChange={(value) => setTransferForm((form) => ({ ...form, destination_branch_id: value }))}
              />
            </div>
            <div className="space-y-1.5">
              <FieldLabel>Transfer Date</FieldLabel>
              <Input type="date" value={transferForm.movement_date} disabled={transferSaving} onChange={(e) => setTransferForm((form) => ({ ...form, movement_date: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <FieldLabel>Reference No</FieldLabel>
              <Input value={transferForm.reference_no} disabled={transferSaving} onChange={(e) => setTransferForm((form) => ({ ...form, reference_no: e.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel>Notes</FieldLabel>
              <Input value={transferForm.notes} disabled={transferSaving} onChange={(e) => setTransferForm((form) => ({ ...form, notes: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={transferSaving} onClick={() => setTransferRow(null)}>{t("common.cancel")}</Button>
            <Button type="button" disabled={transferSaving || !transferForm.destination_branch_id} onClick={() => void saveTransfer()}>
              {transferSaving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {t("faSr.transferBranch")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyRow} onOpenChange={(open) => !open && setHistoryRow(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("faSr.histTitle", { code: historyRow?.item_code || historyRow?.item_name || "" })}</DialogTitle>
            <DialogDescription>{t("faSr.histDesc")}</DialogDescription>
          </DialogHeader>
          {historyRow ? (
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border border-border/70 bg-muted/40 px-4 py-2.5">
              <span className="flex items-center gap-2 text-sm">
                <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {t("faSr.currentStatus")}:
                </span>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                    historySummary.status === "sold"
                      ? "bg-red-500/15 text-red-700 dark:text-red-300"
                      : historySummary.status === "transferred"
                        ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                        : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                  )}
                >
                  {historySummary.status === "sold"
                    ? t("faSr.statusSoldOut")
                    : historySummary.status === "transferred"
                      ? t("faSr.statusTransferred")
                      : t("faSr.statusInStock")}
                </span>
              </span>
              <span className="text-sm">
                <span className="text-xs text-muted-foreground">{t("faSr.lastBranch")}: </span>
                <span className="font-medium">{historySummary.lastBranch || "—"}</span>
              </span>
              <span className="text-sm">
                <span className="text-xs text-muted-foreground">{t("faSr.purchaseBranch")}: </span>
                <span className="font-medium">{historyRow.internal_purchase || "—"}</span>
              </span>
            </div>
          ) : null}
          {historyLoading ? (
            <div className="py-10 text-center text-muted-foreground"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />{t("common.loading")}</div>
          ) : historyEvents.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("common.noData")}</p>
          ) : (
            <div className="max-h-[55vh] overflow-y-auto pr-1">
              <div className="relative ml-2 space-y-3 border-l-2 border-slate-200 pl-6 dark:border-slate-700">
                {historyEvents.map((event) => {
                  const styles = HISTORY_KIND_STYLES[event.kind];
                  return (
                    <div key={event.key} className="relative">
                      <div
                        className={cn(
                          "absolute -left-[31px] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-background",
                          styles.dot,
                        )}
                      />
                      <div className="flex items-start justify-between gap-3 rounded-lg border border-border/70 bg-card/60 p-3">
                        <div className="min-w-0 flex-1">
                          <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", styles.badge)}>
                            {event.label}
                          </span>
                          <div className="mt-1.5 text-sm">
                            {event.kind === "transfer" ? (
                              <span>
                                {t("faSr.transferredRoute", { from: event.fromBranch || "—", to: event.toBranch || "—" })}
                              </span>
                            ) : event.kind === "sale" ? (
                              <span>
                                {t("faSr.soldAt", { branch: event.branch || "—" })}
                              </span>
                            ) : event.kind === "purchase" ? (
                              <span>
                                {t("faSr.purchasedAt", { branch: event.branch || "—" })}
                              </span>
                            ) : (
                              <span className="text-muted-foreground">{event.branch || "—"}</span>
                            )}
                          </div>
                          {(event.reference || event.notes) ? (
                            <div className="mt-1 space-y-0.5 text-xs text-slate-500">
                              {event.reference ? <div>{t("faSr.refShort")}: {event.reference}</div> : null}
                              {event.notes ? <div>{event.notes}</div> : null}
                            </div>
                          ) : null}
                        </div>
                        <div className="shrink-0 text-right text-xs text-muted-foreground">
                          {(() => {
                            const { dateLabel, timeLabel } = formatHistoryDateTime(
                              event.date,
                              event.createdAt,
                            );
                            return (
                              <div className="tabular-nums">
                                <span>{dateLabel}</span>
                                {timeLabel ? (
                                  <span className="text-muted-foreground/70"> · {timeLabel}</span>
                                ) : null}
                              </div>
                            );
                          })()}
                          {event.qty != null ? (
                            <div className="mt-0.5 font-medium tabular-nums text-foreground">
                              {t("faSr.qtyShort")}: {event.qty}
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
          <DialogFooter><Button type="button" variant="outline" onClick={() => setHistoryRow(null)}>{t("common.close")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!sellRow}
        title="Mark as Sale"
        description="This will set closing quantity to zero for the selected Shan Shan NK Gold row."
        confirmText="Sale"
        variant="warning"
        onCancel={() => setSellRow(null)}
        onConfirm={async () => {
          if (!sellRow) return;
          const ok = await mutations.sellInventory(sellRow.id, { out_type: "Sale" });
          if (ok) {
            setSellRow(null);
            await refetch();
          }
        }}
      />

      <ConfirmDialog
        open={!!deleteRow}
        title={t("common.confirmDelete")}
        description={t("common.confirmDeleteMsg")}
        confirmText={t("common.delete")}
        onCancel={() => setDeleteRow(null)}
        onConfirm={async () => {
          if (!deleteRow) return;
          const ok = await mutations.deleteInventory(deleteRow.id);
          if (ok) {
            setDeleteRow(null);
            await refetch();
          }
        }}
      />
    </div>
  );
}
