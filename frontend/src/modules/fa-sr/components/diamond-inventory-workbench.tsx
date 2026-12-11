"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  getDiamondInventoryMovements,
  lookupDiamondInventoryItem,
  useFaSrBranches,
  useFaSrDiamondInventories,
  useFaSrDiamondInventoryImportExport,
  useFaSrDiamondInventoryMutations,
  useFaSrGiaPrices,
  useFaSrDensities,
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
  fetchFaSrInventoryDeleteCheck,
  fetchFaSrInventoryBulkDeleteCheck,
  bulkDeleteFaSrInventories,
  restoreFaSrInventory,
  permanentlyDeleteFaSrInventory,
  bulkPermanentDeleteFaSrInventories,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrDiamondInventory,
  FaSrDiamondInventoryInput,
  FaSrGiaPrice,
  FaSrStockMovement,
} from "@/modules/fa-sr/types";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { InventoryDeleteDialog } from "@/modules/fa-sr/components/inventory-delete-dialog";
import { InventoryBulkActionBar, InventoryBulkDeleteDialog, InventoryPermanentDeleteDialog } from "@/modules/fa-sr/components/inventory-bulk-delete-dialog";
import { useAuthStore } from "@/lib/auth-store";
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
import { ArrowRightLeft, Eye, History, Loader2, MoreHorizontal, Pencil, Plus, RotateCcw, ShoppingBag, Trash2, X } from "lucide-react";
import { trField, useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { TruncatedText } from "@/components/ui/truncated-text";

const ALL_BRANCHES = "__all__";

type DraftRow = FaSrDiamondInventoryInput & {
  id?: string;
  clientKey: string;
  gia_price?: number | null;
  ready_to_sale_price?: number | null;
  closing_qty?: number | null;
  closing_amount?: number | null;
  deleted_at?: string | null;
};

type InlineMasterField =
  | "item_group"
  | "item_type"
  | "item_category"
  | "density"
  | "production_type"
  | "smith_name";

/** Excel: S = SUMIFS(GIA Detail!AA by Item Code) */
function sumGiaPrice(giaPrices: FaSrGiaPrice[] | undefined, itemCode: string | null | undefined) {
  const code = itemCode?.trim();
  if (!code || !giaPrices?.length) return null;
  let sum = 0;
  let any = false;
  for (const row of giaPrices) {
    if (row.item_code?.trim() !== code) continue;
    if (row.price == null) continue;
    any = true;
    sum += Number(row.price);
  }
  return any ? sum : null;
}

/** Excel U = R+S+T ; AB = W+X−Z ; AC = AB*U */
function withFormulas(row: DraftRow, giaPrices?: FaSrGiaPrice[]): DraftRow {
  const gia =
    giaPrices !== undefined ? sumGiaPrice(giaPrices, row.item_code) : (row.gia_price ?? null);
  const r = row.original_price;
  const t = row.adjustment;
  const ready =
    r == null && gia == null && t == null
      ? null
      : Number(r ?? 0) + Number(gia ?? 0) + Number(t ?? 0);
  const quantities = [row.opening_qty, row.purchase_qty, row.out_qty];
  const closing = quantities.every((quantity) => quantity == null)
    ? null
    : Number(row.opening_qty ?? 0)
      + Number(row.purchase_qty ?? 0)
      - Number(row.out_qty ?? 0);
  const amount =
    closing == null || ready == null ? null : Number(closing) * Number(ready);
  return {
    ...row,
    gia_price: gia,
    ready_to_sale_price: ready,
    closing_qty: closing,
    closing_amount: amount,
  };
}

function emptyDraft(sortOrder: number): DraftRow {
  const today = new Date().toISOString().slice(0, 10);
  return withFormulas({
    clientKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    sort_order: sortOrder,
    register_date: today,
    goldsmith_date: null,
    item_code: null,
    item_group: null,
    item_type: null,
    item_category: null,
    item_name: null,
    density: null,
    density_prefix: null,
    production_type: null,
    smith_name: null,
    every_long_string_ring: null,
    diamond_qty: null,
    gem_qty: null,
    diamond_carat: null,
    gem_carat: null,
    total_gram: null,
    original_price: null,
    adjustment: null,
    internal_purchase: null,
    branch_id: null,
    stock_branch: null,
    stock_branch_id: null,
    opening_qty: 0,
    purchase_qty: 1,
    out_of_date: null,
    out_qty: null,
    out_type: null,
  });
}

function fromApi(row: FaSrDiamondInventory, giaPrices?: FaSrGiaPrice[]): DraftRow {
  return withFormulas(
    {
      id: row.id,
      clientKey: row.id,
      sort_order: row.sort_order ?? 0,
      register_date: row.register_date ?? null,
      goldsmith_date: row.goldsmith_date ?? null,
      item_code: row.item_code ?? null,
      item_group: row.item_group ?? null,
      item_type: row.item_type ?? null,
      item_category: row.item_category ?? null,
      item_name: row.item_name ?? null,
      density: row.density ?? null,
      density_prefix: row.density_prefix ?? null,
      production_type: row.production_type ?? null,
      smith_name: row.smith_name ?? null,
      every_long_string_ring: row.every_long_string_ring ?? null,
      diamond_qty: row.diamond_qty ?? null,
      gem_qty: row.gem_qty ?? null,
      diamond_carat: row.diamond_carat ?? null,
      gem_carat: row.gem_carat ?? null,
      total_gram: row.total_gram ?? null,
      original_price: row.original_price ?? null,
      gia_price: row.gia_price ?? null,
      adjustment: row.adjustment ?? null,
      internal_purchase: row.internal_purchase ?? null,
      branch_id: row.branch_id ?? null,
      stock_branch: row.stock_branch ?? null,
      stock_branch_id: row.stock_branch_id ?? null,
      opening_qty: row.opening_qty ?? null,
      purchase_qty: row.purchase_qty ?? null,
      out_of_date: row.out_of_date ?? null,
      out_qty: row.out_qty ?? null,
      out_type: row.out_type ?? null,
      deleted_at: row.deleted_at ?? null,
    },
    giaPrices,
  );
}

function parseNum(raw: string): number | null {
  const v = raw.trim().replace(/,/g, "");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function formatNum(value: number | null | undefined, money = false): string {
  if (value == null || Number.isNaN(Number(value))) return "";
  if (money) {
    return Number(value).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

/** Excel-like grouping while typing: 1000000.25 → 1,000,000.25 */
function formatNumericInput(value: string): string {
  const [integer, fraction] = value.replace(/,/g, "").split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

function DecimalInput({ value, onChange, onBlur, className, ...props }: React.ComponentProps<typeof Input>) {
  const [draft, setDraft] = useState<string | null>(null);
  const formattedValue = formatNumericInput(String(value ?? ""));

  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      className={className}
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
  );
}

/** Decimal input with a muted unit tag inside the right edge (ct / g / Ks). */
function UnitDecimalInput({
  unit,
  className,
  ...props
}: React.ComponentProps<typeof DecimalInput> & { unit: string }) {
  return (
    <div className="relative">
      <DecimalInput
        {...props}
        className={cn("pr-9 text-right tabular-nums", className)}
      />
      <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
        {unit}
      </span>
    </div>
  );
}

/** Card shell shared by the inventory drawer sections. */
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

/** Full-height slide-over drawer shell (matches the adjustment drawers). */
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


function payloadOf(row: DraftRow): Partial<FaSrDiamondInventoryInput> {
  return {
    sort_order: row.sort_order,
    register_date: row.register_date || null,
    goldsmith_date: row.goldsmith_date || null,
    item_code: row.item_code || null,
    item_group: row.item_group || null,
    item_type: row.item_type || null,
    item_category: row.item_category || null,
    item_name: row.item_name || null,
    density: row.density || null,
    density_prefix: row.density_prefix || null,
    production_type: row.production_type || null,
    smith_name: row.smith_name || null,
    every_long_string_ring: row.every_long_string_ring || null,
    diamond_qty: row.diamond_qty,
    gem_qty: row.gem_qty,
    diamond_carat: row.diamond_carat,
    gem_carat: row.gem_carat,
    total_gram: row.total_gram,
    original_price: row.original_price,
    adjustment: row.adjustment,
    internal_purchase: row.internal_purchase || null,
    branch_id: row.branch_id || null,
    stock_branch: row.stock_branch || null,
    stock_branch_id: row.stock_branch_id || null,
    opening_qty: row.opening_qty,
    purchase_qty: row.purchase_qty,
    out_of_date: row.out_of_date || null,
    out_qty: row.out_qty,
    out_type: row.out_type || null,
  };
}

// Only ITEM CODE stays pinned on the left; dates scroll with the table.
const ITEM_CODE_HEAD =
  "!sticky !left-9 !top-0 !z-20 w-[175px] min-w-[175px] max-w-[175px] h-11 !bg-slate-50 dark:!bg-slate-900 !border-r !border-slate-200 dark:!border-slate-700 text-center text-[11px] uppercase tracking-wide";
const ITEM_CODE_CELL =
  "!sticky !left-9 !z-10 !border-r !border-slate-200 dark:!border-slate-700 p-1.5 bg-card font-medium group-hover:bg-muted";

// 36px bulk-select checkbox column pinned just left of ITEM CODE.
const CHECK_HEAD =
  "!sticky !left-0 !top-0 !z-20 w-9 min-w-9 max-w-9 h-11 !bg-slate-50 dark:!bg-slate-900 !border-r !border-slate-200 dark:!border-slate-700 text-center";
const CHECK_CELL =
  "!sticky !left-0 !z-10 !border-r !border-slate-200 dark:!border-slate-700 p-1.5 text-center bg-card group-hover:bg-muted";

const ACTIONS_COL_W = "w-[9rem] min-w-[9rem] max-w-[9rem]";
const ACTIONS_STICKY_HEAD =
  "sticky right-0 top-0 z-20 !border-l !border-slate-200 dark:!border-slate-700 bg-slate-50 dark:bg-slate-900 h-11 text-center text-xs uppercase tracking-wide " +
  ACTIONS_COL_W;
const ACTIONS_STICKY_CELL =
  "sticky right-0 z-10 !border-l !border-slate-200 dark:!border-slate-700 bg-card p-1.5 group-hover:bg-muted " +
  ACTIONS_COL_W;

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

/** Least fields needed to record a new purchase. */
function newPurchaseMissingFields(row: DraftRow): string[] {
  const missing: string[] = [];
  if (!row.register_date?.trim()) missing.push("Register Date");
  if (!row.item_code?.trim()) missing.push("Item Code");
  if (!row.internal_purchase?.trim()) missing.push("Internal Purchase");
  if (row.purchase_qty == null || Number.isNaN(Number(row.purchase_qty)) || Number(row.purchase_qty) <= 0) {
    missing.push("Purchase Qty");
  }
  return missing;
}

function displayText(value: string | null | undefined): string {
  const v = value?.trim();
  return v ? v : "—";
}

function movementTypeLabel(movement: FaSrStockMovement): string {
  const label = movement.movement_type.replaceAll("_", " ");
  const outType = movement.meta?.out_type;
  if (movement.movement_type === "sale" && typeof outType === "string" && outType.trim()) {
    return `${label} — ${outType}`;
  }
  const destination = movement.meta?.destination_branch;
  if (movement.movement_type === "transfer_out" && typeof destination === "string" && destination.trim()) {
    return `${label} → ${destination}`;
  }
  const source = movement.meta?.source_branch;
  if (movement.movement_type === "transfer_in" && typeof source === "string" && source.trim()) {
    return `${label} ← ${source}`;
  }
  return label;
}

type HistoryEventKind = "purchase" | "sale" | "transfer" | "adjustment" | "other";

interface HistoryEvent {
  key: string;
  kind: HistoryEventKind;
  label: string;
  branch?: string | null;
  fromBranch?: string | null;
  toBranch?: string | null;
  date?: string | null;
  createdAt?: string | null;
  qty?: number | null;
  reference?: string | null;
  notes?: string | null;
}

/** Lifecycle priority used as the final tiebreak when dates & timestamps match. */
const HISTORY_KIND_ORDER: Record<HistoryEventKind, number> = {
  purchase: 0,
  transfer: 1,
  sale: 2,
  adjustment: 3,
  other: 4,
};

function metaString(meta: Record<string, unknown> | null | undefined, key: string): string | null {
  const value = meta?.[key];
  return typeof value === "string" && value.trim() ? value : null;
}

function historyKind(movementType: string): HistoryEventKind {
  if (movementType === "purchase" || movementType === "opening_balance") return "purchase";
  if (movementType === "sale") return "sale";
  if (movementType === "transfer_out" || movementType === "transfer_in") return "transfer";
  if (movementType === "adjustment") return "adjustment";
  return "other";
}

const HISTORY_KIND_STYLES: Record<HistoryEventKind, { badge: string; dot: string }> = {
  purchase: { badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", dot: "bg-emerald-500" },
  sale: { badge: "bg-red-500/15 text-red-700 dark:text-red-300", dot: "bg-red-500" },
  transfer: { badge: "bg-blue-600/15 text-blue-700 dark:text-blue-300", dot: "bg-blue-500" },
  adjustment: { badge: "bg-violet-500/15 text-violet-700 dark:text-violet-300", dot: "bg-violet-500" },
  other: { badge: "bg-muted text-muted-foreground", dot: "bg-muted-foreground" },
};

function ReadonlyText({ value }: { value: string | null | undefined }) {
  const text = value?.trim();
  return (
    <div className="max-w-[14rem] px-2 py-1.5 text-sm">
      {text ? <TruncatedText>{text}</TruncatedText> : <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function ReadonlyNum({
  value,
  money = false,
}: {
  value: number | null | undefined;
  money?: boolean;
}) {
  const text = formatNum(value, money);
  const negative = value != null && Number.isFinite(value) && value < 0;
  return (
    <div
      className={cn(
        "px-2 py-1.5 text-right text-sm tabular-nums",
        negative && "text-destructive",
      )}
    >
      {text || <span className="text-muted-foreground">—</span>}
    </div>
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
      : displayText(value);
  const negative =
    typeof value === "number" && Number.isFinite(value) && value < 0;
  return (
    <div className="space-y-1">
      <p className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {trField(label)}
      </p>
      <p className={cn("text-sm tabular-nums", negative && "text-destructive")}>{text}</p>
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

const COL_COUNT = 32;

export function DiamondInventoryWorkbench() {
  const { t } = useI18n();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [branchKey, setBranchKey] = useState(ALL_BRANCHES);
  const [stockView, setStockView] = useState<"all" | "in_stock" | "sold_out" | "transferred" | "transferred_out" | "deleted">("all");
  const [lookingUp, setLookingUp] = useState<string | null>(null);
  const [viewRow, setViewRow] = useState<DraftRow | null>(null);
  const [editRow, setEditRow] = useState<DraftRow | null>(null);
  const [confirmDiscardEdit, setConfirmDiscardEdit] = useState(false);
  const editInitialRef = useRef<string | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [transferSource, setTransferSource] = useState<DraftRow | null>(null);
  const [transferForm, setTransferForm] = useState({ destination_branch_id: "", movement_date: "", reference_no: "", notes: "" });
  const [transferSaving, setTransferSaving] = useState(false);
  const [saleSource, setSaleSource] = useState<DraftRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DraftRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [purgeTarget, setPurgeTarget] = useState<{ ids: string[]; labels: string[] } | null>(null);
  const headerCheckRef = useRef<HTMLInputElement>(null);
  const [saleForm, setSaleForm] = useState({ movement_date: "", out_type: "Sale", reference_no: "", notes: "" });
  const [saleSaving, setSaleSaving] = useState(false);
  const [historyRow, setHistoryRow] = useState<DraftRow | null>(null);
  const [movements, setMovements] = useState<FaSrStockMovement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [specsAutofilled, setSpecsAutofilled] = useState(false);
  const [inlineMasterKey, setInlineMasterKey] = useState<InlineMasterField | null>(null);
  const [inlineMasterForm, setInlineMasterForm] = useState({ name: "", prefix: "" });
  const [inlineMasterSaving, setInlineMasterSaving] = useState(false);

  const activeBranch = branchKey === ALL_BRANCHES ? "" : branchKey;
  const { data, loading, initialLoading, refetch } = useFaSrDiamondInventories({
    search,
    branchId: activeBranch,
    stockView: stockView === "deleted" ? "deleted" : "all",
  });
  const { data: giaPrices, refetch: refetchGiaPrices } = useFaSrGiaPrices();
  const { data: masterBranches } = useFaSrBranches({ active: "yes" });
  const { data: itemGroupRows, refetch: refetchItemGroups } = useFaSrItemGroups();
  const { data: itemTypeRows, refetch: refetchItemTypes } = useFaSrItemTypes();
  const { data: itemCategoryRows, refetch: refetchItemCategories } = useFaSrItemCategories();
  const { data: densityRows, refetch: refetchDensities } = useFaSrDensities();
  const { data: productionTypeRows, refetch: refetchProductionTypes } = useFaSrProductionTypes();
  const { data: smithRows, refetch: refetchSmithNames } = useFaSrSmithNames();
  const { createItemGroup } = useFaSrItemGroupMutations();
  const { createItemType } = useFaSrItemTypeMutations();
  const { createCategory } = useFaSrItemCategoryMutations();
  const { createDensity } = useFaSrDensityMutations();
  const { createProductionType } = useFaSrProductionTypeMutations();
  const { createSmithName } = useFaSrSmithNameMutations();
  const {
    purchaseInventory,
    transferInventory,
    sellInventory,
    updateInventory,
    deleteInventory,
    restoreInventory,
    loading: mutating,
  } = useFaSrDiamondInventoryMutations();
  const authUser = useAuthStore((s) => s.user);
  const canManageDeleted =
    !!authUser?.is_super_admin ||
    (authUser?.permissions ?? []).includes("fa_sr.diamond_stock.delete");
  const {
    downloadTemplate,
    exportInventories,
    importInventories,
    busy: ioBusy,
  } = useFaSrDiamondInventoryImportExport();

  const rows = useMemo(
    () => (data ?? []).map((row) => fromApi(row, giaPrices ?? undefined)),
    [data, giaPrices],
  );

  // Client-side stock classification mirrors the backend visibleInStockView rules.
  const isZeroClosing = (r: DraftRow) =>
    r.closing_qty == null || Number(r.closing_qty) <= 0;
  const isMoved = (r: DraftRow) => {
    if (isZeroClosing(r)) return false;
    if (r.stock_branch_id && r.branch_id) return r.stock_branch_id !== r.branch_id;
    const stock = (r.stock_branch ?? r.internal_purchase ?? "").trim();
    const purchase = (r.internal_purchase ?? "").trim();
    return stock !== purchase;
  };
  const isSoldOut = (r: DraftRow) =>
    isZeroClosing(r) && r.out_type !== "Transferred" && Number(r.out_qty ?? 0) > 0;

  const isTransferredOut = (r: DraftRow) =>
    isZeroClosing(r) && r.out_type === "Transferred";

  const stockViewCounts = useMemo(
    () => ({
      in_stock: rows.filter((r) => !isZeroClosing(r)).length,
      sold_out: rows.filter(isSoldOut).length,
      transferred: rows.filter(isMoved).length,
      transferred_out: rows.filter(isTransferredOut).length,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rows],
  );

  const visibleRows = useMemo(() => {
    if (stockView === "deleted") return rows;
    if (stockView === "in_stock") return rows.filter((r) => !isZeroClosing(r));
    if (stockView === "sold_out") return rows.filter(isSoldOut);
    if (stockView === "transferred") return rows.filter(isMoved);
    if (stockView === "transferred_out") return rows.filter(isTransferredOut);
    return rows;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, stockView]);

  const isDeletedView = stockView === "deleted";

  // Bulk selection — live rows in normal views; archived rows in the deleted
  // view become selectable too (bulk restore / super-admin purge).
  const selectableIds = useMemo(
    () =>
      new Set(
        visibleRows
          .filter((r) => r.id && (!r.deleted_at || (isDeletedView && canManageDeleted)))
          .map((r) => r.id as string),
      ),
    [visibleRows, isDeletedView, canManageDeleted],
  );
  const selectedVisible = useMemo(
    () => [...selectedIds].filter((id) => selectableIds.has(id)),
    [selectedIds, selectableIds],
  );
  const allVisibleSelected =
    selectableIds.size > 0 && selectedVisible.length === selectableIds.size;

  useEffect(() => {
    if (headerCheckRef.current) {
      headerCheckRef.current.indeterminate = selectedVisible.length > 0 && !allVisibleSelected;
    }
  }, [selectedVisible.length, allVisibleSelected]);

  // Prune ids that left the current result set — skipped rows stay checked so
  // the user can inspect them right after a bulk delete.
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

  const filtersActive =
    draftSearch.trim() !== "" || branchKey !== ALL_BRANCHES || stockView !== "all";
  const resetFilters = () => {
    setDraftSearch("");
    setSearch("");
    setBranchKey(ALL_BRANCHES);
    setStockView("all");
  };

  // Debounced instant search.
  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);

  const editBusy = editSaving || !!lookingUp;
  const busy = mutating || ioBusy || editBusy;

  const openEdit = (row: DraftRow) => {
    setViewRow(null);
    setSpecsAutofilled(false);
    setInlineMasterKey(null);
    setInlineMasterForm({ name: "", prefix: "" });
    {
      const next = withFormulas({ ...row }, giaPrices ?? undefined);
      editInitialRef.current = JSON.stringify(next);
      setEditRow(next);
    }
  };

  const patchEdit = (patch: Partial<DraftRow>) => {
    setEditRow((prev) =>
      prev ? withFormulas({ ...prev, ...patch }, giaPrices ?? undefined) : prev,
    );
  };

  const requestEditClose = () => {
    if (editSaving) return;
    if (editRow && editInitialRef.current !== null && JSON.stringify(editRow) !== editInitialRef.current) {
      setConfirmDiscardEdit(true);
      return;
    }
    setEditRow(null);
  };

  const applyEditLookup = async (itemCode: string) => {
    if (!editRow) return;
    const next = await applyLookup(editRow, itemCode);
    setEditRow((current) => current?.clientKey === next.clientKey
      ? withFormulas(next, giaPrices ?? undefined)
      : current);
  };

  // Branch identity is the UUID. Names may repeat (ဆိုင်အမှတ်-၇ × 2), so
  // duplicates get a township suffix everywhere they are displayed.
  const branchById = useMemo(
    () => new Map((masterBranches ?? []).map((b) => [b.id, b])),
    [masterBranches],
  );
  const branchLabel = (b: FaSrBranch): string => b.mtl_shop_no?.trim() || b.name;

  const displayPurchaseBranch = (row: DraftRow): string | null => {
    const linked = row.branch_id ? branchById.get(row.branch_id) : undefined;
    return linked ? branchLabel(linked) : row.internal_purchase ?? null;
  };

  const displayStockBranch = (row: DraftRow): string | null => {
    const linked = row.stock_branch_id ? branchById.get(row.stock_branch_id) : undefined;
    if (linked) return branchLabel(linked);
    if (row.stock_branch?.trim()) return row.stock_branch;
    return displayPurchaseBranch(row);
  };

  const branchSelectOptions = useMemo(
    () => [
      { value: "", label: t("faSr.selectBranchPh"), searchKeywords: "clear none blank" },
      ...(masterBranches ?? []).map((b) => ({
        value: b.id,
        label: branchLabel(b),
        searchKeywords: `${b.name} ${b.township ?? ""} ${b.mtl_shop_no ?? ""}`,
      })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [masterBranches],
  );

  const nextSort = useMemo(
    () => (rows.length ? Math.max(...rows.map((r) => r.sort_order || 0)) + 10 : 10),
    [rows],
  );

  // Item codes are unique across inventory — a new purchase must not reuse one.
  const existingItemCodes = useMemo(() => {
    const set = new Set<string>();
    for (const row of rows) {
      const code = row.item_code?.trim();
      if (code) set.add(code);
    }
    return set;
  }, [rows]);

  const applyLookup = async (row: DraftRow, itemCode: string): Promise<DraftRow> => {
    const code = itemCode.trim();
    if (!code) {
      const cleared = withFormulas(
        {
          ...row,
          item_code: null,
          item_group: null,
          item_type: null,
          item_category: null,
          item_name: null,
          density: null,
          density_prefix: null,
          production_type: null,
          smith_name: null,
          every_long_string_ring: null,
          diamond_qty: null,
          gem_qty: null,
          diamond_carat: null,
          gem_carat: null,
          total_gram: null,
          original_price: null,
          gia_price: null,
          adjustment: null,
        },
        giaPrices ?? undefined,
      );
      return cleared;
    }

    setLookingUp(row.clientKey);
    try {
      const found = await lookupDiamondInventoryItem(code);
      if (!found) {
        toast.message(`No prior specs found for "${code}"`);
        return withFormulas({ ...row, item_code: code }, giaPrices ?? undefined);
      }

      const hasSpecs =
        found.item_name ||
        found.item_group ||
        found.item_type ||
        found.item_category ||
        found.density;
      setSpecsAutofilled(!!hasSpecs);
      if (!hasSpecs && !found.found_in_item_master) {
        toast.message(`No prior specs found for "${code}"`);
      }

      return withFormulas(
        {
          ...row,
          item_code: found.item_code ?? code,
          item_group: found.item_group ?? row.item_group ?? null,
          item_type: found.item_type ?? row.item_type ?? null,
          item_category: found.item_category ?? row.item_category ?? null,
          item_name: found.item_name ?? row.item_name ?? null,
          density: found.density ?? row.density ?? null,
          density_prefix: found.density_prefix ?? row.density_prefix ?? null,
          production_type: found.production_type ?? row.production_type ?? null,
          smith_name: found.smith_name ?? row.smith_name ?? null,
          every_long_string_ring:
            found.every_long_string_ring ?? row.every_long_string_ring ?? null,
          diamond_qty: found.diamond_qty ?? row.diamond_qty ?? null,
          gem_qty: found.gem_qty ?? row.gem_qty ?? null,
          diamond_carat: found.diamond_carat ?? row.diamond_carat ?? null,
          gem_carat: found.gem_carat ?? row.gem_carat ?? null,
          total_gram: found.total_gram ?? row.total_gram ?? null,
          original_price: found.original_price ?? row.original_price ?? null,
          gia_price: found.gia_price ?? null,
          adjustment: found.adjustment ?? row.adjustment ?? null,
        },
        giaPrices ?? undefined,
      );
    } finally {
      setLookingUp(null);
    }
  };

  const saveRow = async (row: DraftRow): Promise<boolean> => {
    const payload = payloadOf(row);
    const saved = row.id
      ? await updateInventory(row.id, payload)
      : await purchaseInventory(payload);
    if (!saved) return false;
    await refetch();
    return true;
  };

  const saveEditDialog = async () => {
    if (!editRow || editBusy) return;
    if (!editRow.id) {
      const missing = newPurchaseMissingFields(editRow);
      if (missing.length) {
        toast.error(t("faSr.fillRequired", { fields: missing.map(trField).join(", ") }));
        return;
      }
    }
    setEditSaving(true);
    try {
      const ok = await saveRow(editRow);
      if (ok) setEditRow(null);
    } finally {
      setEditSaving(false);
    }
  };

  const addRow = () => openEdit(emptyDraft(nextSort));

  const confirmDelete = async () => {
    if (!deleteTarget?.id || deleteBusy) return;
    setDeleteBusy(true);
    try {
      const ok = await deleteInventory(deleteTarget.id);
      if (ok) {
        setDeleteTarget(null);
        await refetch();
      }
    } finally {
      setDeleteBusy(false);
    }
  };

  const confirmBulkDelete = async (ids: string[], force: boolean) => {
    if (!ids.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      const result = await bulkDeleteFaSrInventories("diamond", ids, force);
      if (!result) return;
      // Keep skipped (protected) rows checked for immediate inspection.
      setSelectedIds(new Set(result.skipped.map((s) => s.id)));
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

  const confirmRestore = async (row: DraftRow) => {
    if (!row.id) return;
    const ok = await restoreInventory(row.id);
    if (ok) await refetch();
  };

  const confirmBulkRestore = async () => {
    if (!selectedVisible.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      let restored = 0;
      for (const id of selectedVisible) {
        if (await restoreFaSrInventory("diamond", id)) restored += 1;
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

  const openPurge = (row: DraftRow) => {
    if (!row.id) return;
    setPurgeTarget({ ids: [row.id], labels: [row.item_code?.trim() || row.id] });
  };

  const openBulkPurge = () => {
    const labels = visibleRows
      .filter((r) => r.id && selectedIds.has(r.id))
      .map((r) => r.item_code?.trim() || (r.id as string));
    setPurgeTarget({ ids: [...selectedVisible], labels });
  };

  const confirmPurge = async () => {
    if (!purgeTarget?.ids.length || bulkBusy) return;
    setBulkBusy(true);
    try {
      const count = purgeTarget.ids.length;
      const ok =
        count === 1
          ? await permanentlyDeleteFaSrInventory("diamond", purgeTarget.ids[0])
          : !!(await bulkPermanentDeleteFaSrInventories("diamond", purgeTarget.ids));
      if (!ok) return;
      setPurgeTarget(null);
      setSelectedIds(new Set());
      toast.success(t("faSr.purgedNRows", { count }));
      await refetch();
    } finally {
      setBulkBusy(false);
    }
  };

  const openTransfer = (row: DraftRow) => {
    const today = new Date().toISOString().slice(0, 10);
    setTransferForm({ destination_branch_id: "", movement_date: today, reference_no: "", notes: "" });
    setTransferSource(row);
  };

  const saveTransfer = async () => {
    if (!transferSource?.id || transferSaving) return;
    setTransferSaving(true);
    try {
      const result = await transferInventory(transferSource.id, {
        destination_branch_id: transferForm.destination_branch_id,
        movement_date: transferForm.movement_date || null,
        reference_no: transferForm.reference_no || null,
        notes: transferForm.notes || null,
      });
      if (result) {
        setTransferSource(null);
        await refetch();
      }
    } finally {
      setTransferSaving(false);
    }
  };

  const openSale = (row: DraftRow) => {
    setSaleForm({ movement_date: "", out_type: "Sale", reference_no: "", notes: "" });
    setSaleSource(row);
  };

  const saveSale = async () => {
    if (!saleSource?.id || saleSaving) return;
    setSaleSaving(true);
    try {
      const result = await sellInventory(saleSource.id, {
        movement_date: saleForm.movement_date || null,
        out_type: saleForm.out_type || "Sale",
        reference_no: saleForm.reference_no || null,
        notes: saleForm.notes || null,
      });
      if (result) {
        setSaleSource(null);
        await refetch();
      }
    } finally {
      setSaleSaving(false);
    }
  };

  const openHistory = async (row: DraftRow) => {
    if (!row.id) return;
    setHistoryRow(row);
    setMovements([]);
    setHistoryLoading(true);
    try {
      setMovements(await getDiamondInventoryMovements(row.id));
    } finally {
      setHistoryLoading(false);
    }
  };

  // Collapse paired transfer_out/transfer_in movements into single journey events.
  const historyEvents = useMemo<HistoryEvent[]>(() => {
    const pairs = new Map<string, { out?: FaSrStockMovement; in?: FaSrStockMovement }>();
    const singles: FaSrStockMovement[] = [];
    for (const m of movements) {
      const isTransfer = m.movement_type === "transfer_out" || m.movement_type === "transfer_in";
      if (isTransfer && m.transfer_group) {
        const pair = pairs.get(m.transfer_group) ?? {};
        if (m.movement_type === "transfer_out") pair.out = m;
        else pair.in = m;
        pairs.set(m.transfer_group, pair);
      } else {
        singles.push(m);
      }
    }

    const events: HistoryEvent[] = singles.map((m) => {
      const kind = historyKind(m.movement_type);
      const label =
        kind === "purchase"
          ? t("faSr.kindPurchase")
          : kind === "sale"
            ? t("faSr.kindOut", { type: metaString(m.meta, "out_type") ?? "Sale" })
            : kind === "adjustment"
              ? t("faSr.kindAdjustment")
              : movementTypeLabel(m);
      return {
        key: m.id,
        kind,
        label,
        branch: m.branch ?? null,
        date: m.movement_date ?? null,
        createdAt: m.created_at ?? null,
        qty: m.quantity ?? null,
        reference: m.reference_no ?? null,
        notes: m.notes ?? null,
      };
    });

    for (const { out, in: inn } of pairs.values()) {
      const from = out?.branch ?? metaString(inn?.meta, "source_branch");
      const to = inn?.branch ?? metaString(out?.meta, "destination_branch");
      const primary = out ?? inn;
      events.push({
        key: `transfer-${out?.id ?? inn?.id}`,
        kind: "transfer",
        label: t("faSr.kindTransfer"),
        fromBranch: from ?? null,
        toBranch: to ?? null,
        date: primary?.movement_date ?? null,
        createdAt: primary?.created_at ?? null,
        qty: primary?.quantity ?? null,
        reference: primary?.reference_no ?? null,
        notes: primary?.notes ?? null,
      });
    }

    return events.sort(
      (a, b) =>
        String(a.date ?? "").localeCompare(String(b.date ?? "")) ||
        String(a.createdAt ?? "").localeCompare(String(b.createdAt ?? "")) ||
        HISTORY_KIND_ORDER[a.kind] - HISTORY_KIND_ORDER[b.kind],
    );
  }, [movements]);

  const head = (label: string, className?: string) => (
    <TableHead
      className={cn(
        "h-11 min-w-[7rem] border-r text-center align-middle text-[11px] uppercase tracking-wide",
        className,
      )}
    >
      {trField(label.replace(/\n/g, " "))}
    </TableHead>
  );

  const onImportFile = async (file: File) => {
    const result = await importInventories(file);
    // Import can seed placeholder GIA cards — refresh the shared list so the
    // client-side GIA Price column sees them without a page remount.
    if (result) await Promise.all([refetch(), refetchGiaPrices()]);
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
      patchEdit({
        [field]: created.name,
        ...(field === "density" ? { density_prefix: created.prefix ?? prefix } : {}),
      } as Partial<DraftRow>);
      setInlineMasterKey(null);
      setInlineMasterForm({ name: "", prefix: "" });
    } finally {
      setInlineMasterSaving(false);
    }
  };

  const renderMasterField = (
    field: InlineMasterField,
    label: string,
    optionsRows: Array<{ name: string }> | null | undefined,
    placeholder: string,
  ) => {
    const value = (editRow?.[field] ?? "") as string;
    const open = inlineMasterKey === field;
    return (
      <div className="space-y-1.5">
        <FieldLabel>{label}</FieldLabel>
        <div className="flex items-center gap-1.5">
          <div className="min-w-0 flex-1">
            <SearchableSelect
              value={value}
              disabled={editBusy || inlineMasterSaving}
              placeholder={placeholder}
              searchPlaceholder={`Search ${label.toLowerCase()}…`}
              triggerClassName={specsAutofilled ? "bg-slate-50 dark:bg-slate-800/40" : undefined}
              options={masterNameOptions(optionsRows, value)}
              onChange={(next) => {
                if (field === "density") {
                  const match = (densityRows ?? []).find((density) => density.name === next);
                  patchEdit({
                    density: next || null,
                    density_prefix: next ? (match?.prefix ?? editRow?.density_prefix ?? null) : null,
                  });
                  return;
                }
                patchEdit({ [field]: next || null } as Partial<DraftRow>);
              }}
            />
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 shrink-0"
            disabled={editBusy || inlineMasterSaving}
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

  const isNewPurchase = !!editRow && !editRow.id;
  const editMissingRequired =
    isNewPurchase && newPurchaseMissingFields(editRow).length > 0;
  const editDuplicateCode =
    isNewPurchase &&
    !!editRow.item_code?.trim() &&
    existingItemCodes.has(editRow.item_code.trim());
  const editBlankCode = !!editRow && !editRow.item_code?.trim();

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{t("faSr.stockInventory")}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("faSr.diamondInventoryTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("faSr.diamondInventoryDesc")}</p>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <ImportExportButtons
            disabled={mutating || !!lookingUp}
            busy={ioBusy}
            onDownloadTemplate={() => downloadTemplate()}
            onImportFile={onImportFile}
            onExport={() =>
              exportInventories(
                "xlsx",
                {
                  ...(activeBranch ? { branch_id: activeBranch } : {}),
                  ...(stockView !== "in_stock" ? { stock_view: stockView } : {}),
                },
              )
            }
          />
          <Button onClick={() => void addRow()} disabled={busy}>
            <Plus className="mr-1 h-4 w-4" />
            {t("faSr.newPurchase")}
          </Button>
        </div>
      </div>

      <div className="relative z-30 rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="grid gap-4 sm:grid-cols-12">
          <div className="space-y-1.5 sm:col-span-6">
            <Label htmlFor="di-search">{t("common.search")}</Label>
            <Input
              id="di-search"
              placeholder={t("faSr.invSearchPh")}
              value={draftSearch}
              onChange={(e) => setDraftSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setSearch(draftSearch.trim());
              }}
              onBlur={() => setSearch(draftSearch.trim())}
            />
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="di-branch">{t("faSr.branch")}</Label>
            <Select value={branchKey} onValueChange={setBranchKey} disabled={busy}>
              <SelectTrigger id="di-branch" className="w-full bg-background">
                <SelectValue placeholder={t("faSr.allBranches")} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_BRANCHES}>{t("faSr.allBranches")}</SelectItem>
                {(masterBranches ?? []).map((branch) => (
                  <SelectItem key={branch.id} value={branch.id}>
                    {branchLabel(branch)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5 sm:col-span-3">
            <Label htmlFor="di-stock-view">{t("faSr.stockView")}</Label>
            <Select
              value={stockView}
              onValueChange={(value) =>
                setStockView(value as "all" | "in_stock" | "sold_out" | "transferred" | "transferred_out" | "deleted")
              }
              disabled={busy}
            >
              <SelectTrigger id="di-stock-view" className="w-full bg-background">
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
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between border-t border-border/60 pt-3">
          <p className="text-xs text-muted-foreground">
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
      </div>

      <Table
        className="min-w-[110rem] border-separate border-spacing-0"
        containerClassName="relative z-10 max-h-[calc(100vh-22rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className={CHECK_HEAD}>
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
            {head("Register Date")}
            {head("Goldsmith Date")}
            <TableHead className={ITEM_CODE_HEAD}>{trField("Item Code")}</TableHead>
            {head("Item Group")}
            {head("Item Type")}
            {head("Item Category")}
            {head("Item Name", "min-w-[10rem]")}
            {head("Density")}
            {head("Density Prefix")}
            {head("Production Type")}
            {head("Smith Name")}
            {head("Every long string/ring")}
            {head("Diamond Qty")}
            {head("Gem Qty")}
            {head("Diamond Carat")}
            {head("Gem Carat")}
            {head("Total Gram")}
            {head("Original Price")}
            {head("GIA Price")}
            {head("Adjustment")}
            {head("Ready to Sale Price", "min-w-[8.5rem]")}
            {head("Internal Purchase")}
            {head("Stock Branch")}
            {head("Opening Qty")}
            {head("Purchase Qty")}
            {head("Out Of Date")}
            {head("Out Qty")}
            {head("Out Type")}
            {head("Closing Qty")}
            {head("Closing Amount")}
            <TableHead className={ACTIONS_STICKY_HEAD}>{t("common.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {initialLoading ? (
            <TableRow>
              <TableCell colSpan={COL_COUNT} className="py-16 text-center text-muted-foreground">
                <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                {t("common.loading")}
              </TableCell>
            </TableRow>
          ) : visibleRows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={COL_COUNT} className="py-16 text-center text-muted-foreground">
                {t("common.noData")} {t("faSr.emptyInvHint")}
              </TableCell>
            </TableRow>
          ) : (
            visibleRows.map((row) => {
              const zeroClosing = row.closing_qty != null && Number(row.closing_qty) <= 0;
              const transferred = zeroClosing && row.out_type === "Transferred";
              const deleted = !!row.deleted_at;
              const soldOut =
                zeroClosing && !transferred && Number(row.out_qty ?? 0) > 0;
              const selected = !!row.id && selectedIds.has(row.id);
              const rowBg = transferred || deleted ? "bg-slate-50 dark:bg-slate-800/40" : selected ? "bg-blue-50/70 dark:bg-blue-500/10" : "";
              const stickyBg = transferred || deleted ? "bg-slate-100 dark:bg-slate-800" : selected ? "bg-blue-50 dark:bg-blue-950" : "";
              return (
              <TableRow
                key={row.clientKey}
                className={cn("group", rowBg, (transferred || deleted) && "text-slate-400 dark:text-slate-500")}
              >
                <TableCell className={cn(CHECK_CELL, stickyBg)}>
                  {row.id && selectableIds.has(row.id) ? (
                    <input
                      type="checkbox"
                      className="h-4 w-4 cursor-pointer accent-slate-600"
                      checked={selectedIds.has(row.id)}
                      disabled={busy}
                      onChange={() => toggleRowSelected(row.id as string)}
                      title={t("faSr.selectRow")}
                    />
                  ) : null}
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyText value={row.register_date} />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyText value={row.goldsmith_date} />
                </TableCell>
                <TableCell className={cn(ITEM_CODE_CELL, stickyBg)}>
                  <div className="flex items-center justify-center gap-1.5">
                    <ReadonlyText value={row.item_code} />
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

                {(
                  [
                    "item_group",
                    "item_type",
                    "item_category",
                    "item_name",
                    "density",
                    "density_prefix",
                    "production_type",
                    "smith_name",
                    "every_long_string_ring",
                  ] as const
                ).map((key) => (
                  <TableCell key={key} className={cn("border-r p-1.5", rowBg)}>
                    <ReadonlyText value={row[key]} />
                  </TableCell>
                ))}

                {(
                  [
                    "diamond_qty",
                    "gem_qty",
                    "diamond_carat",
                    "gem_carat",
                    "total_gram",
                  ] as const
                ).map((key) => (
                  <TableCell key={key} className={cn("border-r p-1.5", rowBg)}>
                    <ReadonlyNum value={row[key]} />
                  </TableCell>
                ))}

                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.original_price} money />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.gia_price} money />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.adjustment} money />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.ready_to_sale_price} money />
                </TableCell>
                <TableCell className={cn("min-w-[10rem] border-r p-1.5", rowBg)}>
                  <ReadonlyText value={displayPurchaseBranch(row)} />
                </TableCell>
                <TableCell className={cn("min-w-[230px] border-r p-1.5", rowBg)}>
                  {(() => {
                    const purchase = displayPurchaseBranch(row);
                    const stock = displayStockBranch(row);
                    const moved = !!stock && stock !== purchase;
                    return moved ? (
                      <span className="mx-2 inline-flex items-center whitespace-nowrap rounded-full border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700 dark:border-blue-500/30 dark:bg-blue-500/10 dark:text-blue-300">
                        ⇄ {stock}
                      </span>
                    ) : (
                      <ReadonlyText value={stock} />
                    );
                  })()}
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.opening_qty} />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.purchase_qty} />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyText value={row.out_of_date} />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.out_qty} />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyText value={row.out_type} />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.closing_qty} />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.closing_amount} money />
                </TableCell>
                <TableCell
                  className={cn(ACTIONS_STICKY_CELL, stickyBg)}
                >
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
                      disabled={busy || !row.id || Number(row.closing_qty ?? 0) < 1 || deleted}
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
                          onClick={() => openSale(row)}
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
                        {deleted && authUser?.is_super_admin ? (
                          <DropdownMenuItem
                            variant="destructive"
                            disabled={busy}
                            onClick={() => openPurge(row)}
                          >
                            <Trash2 className="h-4 w-4" />
                            {t("faSr.deleteForever")}
                          </DropdownMenuItem>
                        ) : null}
                        {!deleted ? (
                          <>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              variant="destructive"
                              disabled={busy}
                              onClick={() => setDeleteTarget(row)}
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

      <InventoryBulkActionBar
        count={selectedVisible.length}
        busy={bulkBusy || ioBusy}
        onClear={() => setSelectedIds(new Set())}
        onExport={
          isDeletedView
            ? undefined
            : () => exportInventories("xlsx", { ids: selectedVisible.join(",") })
        }
        onDelete={isDeletedView ? undefined : () => setBulkDeleteOpen(true)}
        onRestore={isDeletedView && canManageDeleted ? () => void confirmBulkRestore() : undefined}
        onPermanentDelete={
          isDeletedView && authUser?.is_super_admin ? openBulkPurge : undefined
        }
      />

      {/* View drawer — read-only 4-card layout, Edit toggle in the header */}
      <InventoryDrawer
        open={!!viewRow}
        onClose={() => setViewRow(null)}
        kicker={t("faSr.diamondInventoryTitle")}
        title={viewRow?.item_code?.trim() || "…"}
        actions={
          viewRow && !viewRow.deleted_at && Number(viewRow.closing_qty ?? 0) > 0 ? (
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => openEdit(viewRow)}>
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
                <ViewField label="Internal Purchase" value={displayPurchaseBranch(viewRow)} />
                <ViewField label="Register Date" value={viewRow.register_date} />
                <ViewField label="Goldsmith Date" value={viewRow.goldsmith_date} />
                <ViewField label="Stock Branch" value={displayStockBranch(viewRow)} />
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
            <DrawerCard title="Stone Weights &amp; Total Gram">
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-5">
                <ViewField label="Diamond Qty" value={viewRow.diamond_qty} />
                <ViewField label="Gem Qty" value={viewRow.gem_qty} />
                <ViewField label="Diamond Carat" value={viewRow.diamond_carat} />
                <ViewField label="Gem Carat" value={viewRow.gem_carat} />
                <ViewField label="Total Gram" value={viewRow.total_gram} />
              </div>
            </DrawerCard>
            <DrawerCard title="Pricing &amp; Totals">
              <div className="grid gap-3.5 sm:grid-cols-2">
                <ViewField label="Original Price" value={viewRow.original_price} money />
                <ViewField label="Adjustment" value={viewRow.adjustment} money />
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 border-t border-border/70 bg-slate-100 px-3 py-3 dark:bg-slate-800/60 sm:grid-cols-4">
                <ViewField label="GIA Price" value={viewRow.gia_price} money />
                <ViewField label="Ready to Sale Price" value={viewRow.ready_to_sale_price} money />
                <ViewField label="Closing Qty" value={viewRow.closing_qty} />
                <ViewField label="Closing Amount" value={viewRow.closing_amount} money />
              </div>
            </DrawerCard>
          </div>
        ) : null}
      </InventoryDrawer>

      {/* Edit / New purchase drawer — same 4-card layout with editable inputs */}
      <InventoryDrawer
        open={!!editRow}
        onClose={requestEditClose}
        kicker={t("faSr.diamondInventoryTitle")}
        title={
          `${isNewPurchase ? "New purchase" : t("common.edit")}` +
          (editRow?.item_code?.trim() ? ` — ${editRow.item_code.trim()}` : "")
        }
        footer={
          <>
            {(isNewPurchase && editMissingRequired) || editBlankCode ? (
              <p className="mr-auto text-xs text-muted-foreground">
                {t("faSr.requiredHint")}
              </p>
            ) : null}
            <Button
              type="button"
              variant="outline"
              disabled={editBusy}
              onClick={requestEditClose}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={editBusy || !editRow || editDuplicateCode || editBlankCode}
              onClick={() => void saveEditDialog()}
            >
              {editSaving ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : null}
              {isNewPurchase ? t("faSr.savePurchase") : t("common.save")}
            </Button>
          </>
        }
      >
        {editRow ? (
          <div className="space-y-4 [&_input]:h-9 [&_input]:border-slate-300 [&_input]:bg-background [&_button[role=combobox]]:h-9 [&_button[role=combobox]]:border-slate-300 dark:[&_input]:bg-background/60">
            {/* Card 1 — Intake & Branch */}
            <DrawerCard title="Intake &amp; Branch">
              <div className="grid gap-3.5 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <FieldLabel required>Item Code</FieldLabel>
                  <Input
                    value={editRow.item_code ?? ""}
                    disabled={editSaving || (!editRow.id && lookingUp === editRow.clientKey)}
                    placeholder={
                      editRow.id
                        ? t("faSr.phItemCodeFix")
                        : t("faSr.phItemCodeNew")
                    }
                    onChange={(e) => patchEdit({ item_code: e.target.value || null })}
                    onBlur={(e) => {
                      if (!editRow.id && !existingItemCodes.has(e.target.value.trim())) {
                        void applyEditLookup(e.target.value);
                      }
                    }}
                  />
                  {isNewPurchase ? (
                    editDuplicateCode ? (
                      <p className="text-xs font-medium text-destructive">
                        {t("faSr.errDupItemCode", { code: editRow.item_code?.trim() ?? "" })}
                      </p>
                    ) : (
                      <p className="text-xs text-muted-foreground">
                        {t("faSr.hintItemCodeUnique")}
                      </p>
                    )
                  ) : null}
                </div>
                <div className="space-y-1.5">
                  <FieldLabel required={isNewPurchase}>Internal Purchase</FieldLabel>
                  <SearchableSelect
                    value={editRow.branch_id ?? ""}
                    disabled={editBusy || !isNewPurchase}
                    placeholder={t("faSr.selectBranchPh")}
                    searchPlaceholder={t("faSr.searchBranchPh")}
                    options={branchSelectOptions}
                    triggerClassName="h-9"
                    onChange={(value) => {
                      const branch = value ? branchById.get(value) : undefined;
                      // New purchases: stock location defaults to the purchase branch.
                      patchEdit({
                        branch_id: value || null,
                        internal_purchase: branch ? branch.name : editRow.internal_purchase,
                        ...(isNewPurchase
                          ? {
                              stock_branch_id: value || null,
                              stock_branch: branch ? branch.name : editRow.stock_branch,
                            }
                          : {}),
                      });
                    }}
                  />
                  <p className="text-xs text-muted-foreground">
                    {t("faSr.hintIntakeBranch")}
                  </p>
                  {!editRow.branch_id && editRow.internal_purchase ? (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      {t("faSr.legacyUnlinked", { value: editRow.internal_purchase ?? "" })}
                    </p>
                  ) : null}
                </div>
                <div className="space-y-1.5">
                  <FieldLabel required={isNewPurchase}>Register Date</FieldLabel>
                  <Input
                    type="date"
                    value={editRow.register_date ?? ""}
                    disabled={editBusy}
                    onChange={(e) =>
                      patchEdit({ register_date: e.target.value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Goldsmith Date</FieldLabel>
                  <Input
                    type="date"
                    value={editRow.goldsmith_date ?? ""}
                    disabled={editBusy}
                    onChange={(e) =>
                      patchEdit({ goldsmith_date: e.target.value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Opening Qty</FieldLabel>
                  <DecimalInput
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    disabled={editBusy}
                    value={
                      editRow.opening_qty == null ||
                      Number.isNaN(Number(editRow.opening_qty))
                        ? ""
                        : String(editRow.opening_qty)
                    }
                    onChange={(e) =>
                      patchEdit({ opening_qty: parseNum(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel required={isNewPurchase}>Purchase Qty</FieldLabel>
                  <DecimalInput
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    disabled={editBusy}
                    value={
                      editRow.purchase_qty == null ||
                      Number.isNaN(Number(editRow.purchase_qty))
                        ? ""
                        : String(editRow.purchase_qty)
                    }
                    onChange={(e) =>
                      patchEdit({ purchase_qty: parseNum(e.target.value) })
                    }
                  />
                </div>
                {!isNewPurchase ? (
                  <div className="space-y-1.5">
                    <FieldLabel>Stock Branch</FieldLabel>
                    <SearchableSelect
                      value={editRow.stock_branch_id ?? ""}
                      disabled={editBusy}
                      placeholder={t("faSr.selectStockBranchPh")}
                      searchPlaceholder={t("faSr.searchBranchPh")}
                      options={branchSelectOptions}
                      triggerClassName="h-9"
                      onChange={(value) => {
                        const branch = value ? branchById.get(value) : undefined;
                        patchEdit({
                          stock_branch_id: value || null,
                          stock_branch: branch ? branch.name : editRow.stock_branch,
                        });
                      }}
                    />
                    {!editRow.stock_branch_id && editRow.stock_branch ? (
                      <p className="text-xs text-amber-600 dark:text-amber-400">
                        {t("faSr.legacyUnlinkedReselect", { value: editRow.stock_branch ?? "" })}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </DrawerCard>

            {/* Card 2 — Item Specifications */}
            <DrawerCard title="Item Specifications" className="bg-slate-50/60 dark:bg-slate-800/30">
              <div className="grid gap-3.5 sm:grid-cols-2">
                {renderMasterField("item_group", "Item Group", itemGroupRows, trField("Select group…"))}
                {renderMasterField("item_type", "Item Type", itemTypeRows, trField("Select type…"))}
                {renderMasterField("item_category", "Item Category", itemCategoryRows, trField("Select category…"))}
                <div className="space-y-1.5">
                  <FieldLabel>Item Name</FieldLabel>
                  <Input
                    value={editRow.item_name ?? ""}
                    disabled={editBusy}
                    className={specsAutofilled ? "bg-slate-50 dark:bg-slate-800/40" : undefined}
                    onChange={(e) => patchEdit({ item_name: e.target.value || null })}
                  />
                </div>
                {renderMasterField("density", "Density", densityRows ?? [], trField("Select density…"))}
                <div className="space-y-1.5">
                  <FieldLabel>Density Prefix</FieldLabel>
                  <Input
                    value={editRow.density_prefix ?? ""}
                    disabled={editBusy}
                    className={specsAutofilled ? "bg-slate-50 dark:bg-slate-800/40" : undefined}
                    onChange={(e) => patchEdit({ density_prefix: e.target.value || null })}
                  />
                </div>
                {renderMasterField("production_type", "Production Type", productionTypeRows, trField("Select production type…"))}
                {renderMasterField("smith_name", "Smith Name", smithRows ?? [], trField("Select smith…"))}
                <div className="space-y-1.5 sm:col-span-2">
                  <FieldLabel>Every long string/ring</FieldLabel>
                  <Input
                    value={editRow.every_long_string_ring ?? ""}
                    disabled={editBusy}
                    className={specsAutofilled ? "bg-slate-50 dark:bg-slate-800/40" : undefined}
                    onChange={(e) => patchEdit({ every_long_string_ring: e.target.value || null })}
                  />
                </div>
              </div>
            </DrawerCard>

            {/* Card 3 — Stone Weights & Total Gram */}
            <DrawerCard title="Stone Weights &amp; Total Gram">
              <div className="grid grid-cols-2 gap-3.5 sm:grid-cols-5">
                {([
                  ["diamond_qty", "Diamond Qty", ""],
                  ["gem_qty", "Gem Qty", ""],
                  ["diamond_carat", "Diamond Carat", "ct"],
                  ["gem_carat", "Gem Carat", "ct"],
                  ["total_gram", "Total Gram", "g"],
                ] as const).map(([key, label, unit]) => (
                  <div key={key} className="space-y-1.5">
                    <FieldLabel>{label}</FieldLabel>
                    <UnitDecimalInput
                      unit={unit}
                      className={specsAutofilled ? "bg-slate-50 dark:bg-slate-800/40" : undefined}
                      disabled={editBusy}
                      value={
                        editRow[key] == null || Number.isNaN(Number(editRow[key]))
                          ? ""
                          : String(editRow[key])
                      }
                      onChange={(e) => patchEdit({ [key]: parseNum(e.target.value) })}
                    />
                  </div>
                ))}
              </div>
            </DrawerCard>

            {/* Card 4 — Pricing & Formula Totals */}
            <DrawerCard title="Pricing &amp; Totals" className="p-0 overflow-hidden" titleClassName="px-4 pt-4">
              <div className="grid gap-3.5 p-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <FieldLabel>Original Price</FieldLabel>
                  <UnitDecimalInput
                    unit="Ks"
                    inputMode="decimal"
                    disabled={editBusy}
                    value={
                      editRow.original_price == null ||
                      Number.isNaN(Number(editRow.original_price))
                        ? ""
                        : String(editRow.original_price)
                    }
                    onChange={(e) =>
                      patchEdit({ original_price: parseNum(e.target.value) })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Adjustment</FieldLabel>
                  <UnitDecimalInput
                    unit="Ks"
                    inputMode="decimal"
                    disabled={editBusy}
                    value={
                      editRow.adjustment == null ||
                      Number.isNaN(Number(editRow.adjustment))
                        ? ""
                        : String(editRow.adjustment)
                    }
                    onChange={(e) =>
                      patchEdit({ adjustment: parseNum(e.target.value) })
                    }
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3 border-t border-border/70 bg-slate-100 px-4 py-3 dark:bg-slate-800/60 sm:grid-cols-4">
                {(
                  [
                    ["GIA Price", formatNum(editRow.gia_price, true)],
                    ["Ready to Sale Price", formatNum(editRow.ready_to_sale_price, true)],
                    ["Closing Qty", formatNum(editRow.closing_qty)],
                    ["Closing Amount", formatNum(editRow.closing_amount, true)],
                  ] as const
                ).map(([label, text]) => (
                  <div key={label}>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                      {label}
                    </p>
                    <p className="text-sm font-medium tabular-nums">{text || "—"}</p>
                  </div>
                ))}
              </div>
            </DrawerCard>
          </div>
        ) : null}
              <ConfirmDialog
          open={confirmDiscardEdit}
          title={t("faSr.discardTitle")}
          description={t("faSr.discardDesc")}
          confirmText={t("faSr.discard")}
          cancelText={t("faSr.keepEditing")}
          variant="warning"
          onConfirm={() => {
            setConfirmDiscardEdit(false);
            setEditRow(null);
          }}
          onCancel={() => setConfirmDiscardEdit(false)}
        />
      </InventoryDrawer>

      <Dialog open={!!transferSource} onOpenChange={(open) => !open && !transferSaving && setTransferSource(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("faSr.transferTitle", { code: transferSource?.item_code ?? "" })}</DialogTitle>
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
                  const currentStockId = transferSource?.stock_branch_id || transferSource?.branch_id;
                  if (currentStockId) return option.value !== currentStockId;
                  const currentStockName = (
                    transferSource?.stock_branch || transferSource?.internal_purchase || ""
                  ).trim();
                  return branchById.get(option.value)?.name !== currentStockName;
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
            <Button type="button" variant="outline" disabled={transferSaving} onClick={() => setTransferSource(null)}>{t("common.cancel")}</Button>
            <Button type="button" disabled={transferSaving || !transferForm.destination_branch_id} onClick={() => void saveTransfer()}>
              {transferSaving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {t("faSr.transferBranch")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!saleSource} onOpenChange={(open) => !open && !saleSaving && setSaleSource(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t("faSr.saleTitle", { code: saleSource?.item_code ?? "" })}</DialogTitle>
            <DialogDescription>
              {t("faSr.saleDesc")}
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <FieldLabel>Out Date</FieldLabel>
              <Input type="date" value={saleForm.movement_date} disabled={saleSaving} onChange={(e) => setSaleForm((form) => ({ ...form, movement_date: e.target.value }))} />
            </div>
            <div className="space-y-1.5">
              <FieldLabel>Out Type</FieldLabel>
              <Input value={saleForm.out_type} disabled={saleSaving} onChange={(e) => setSaleForm((form) => ({ ...form, out_type: e.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel>Reference No</FieldLabel>
              <Input value={saleForm.reference_no} disabled={saleSaving} onChange={(e) => setSaleForm((form) => ({ ...form, reference_no: e.target.value }))} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel>Notes</FieldLabel>
              <Input value={saleForm.notes} disabled={saleSaving} onChange={(e) => setSaleForm((form) => ({ ...form, notes: e.target.value }))} />
            </div>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={saleSaving} onClick={() => setSaleSource(null)}>{t("common.cancel")}</Button>
            <Button type="button" disabled={saleSaving} onClick={() => void saveSale()}>
              {saleSaving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {t("faSr.markSoldOut")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyRow} onOpenChange={(open) => !open && setHistoryRow(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>{t("faSr.histTitle", { code: historyRow?.item_code ?? "" })}</DialogTitle>
            <DialogDescription>{t("faSr.histDesc")}</DialogDescription>
          </DialogHeader>
          {historyRow ? (
            (() => {
              const zeroClosing =
                historyRow.closing_qty != null && Number(historyRow.closing_qty) <= 0;
              const moved = zeroClosing && historyRow.out_type === "Transferred";
              const soldOut =
                zeroClosing && !moved && Number(historyRow.out_qty ?? 0) > 0;
              return (
                <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-lg border border-border/70 bg-muted/40 px-4 py-2.5">
                  <span className="flex items-center gap-2 text-sm">
                    <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                      {t("faSr.currentStatus")}:
                    </span>
                    <span
                      className={cn(
                        "rounded-full px-2 py-0.5 text-[11px] font-semibold",
                        soldOut
                          ? "bg-red-500/15 text-red-700 dark:text-red-300"
                          : moved
                            ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                            : "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
                      )}
                    >
                      {soldOut ? t("faSr.statusSoldOut") : moved ? t("faSr.statusTransferred") : t("faSr.statusInStock")}
                    </span>
                  </span>
                  <span className="text-sm">
                    <span className="text-xs text-muted-foreground">{t("faSr.lastBranch")}: </span>
                    <span className="font-medium">{displayStockBranch(historyRow) ?? "—"}</span>
                  </span>
                  <span className="text-sm">
                    <span className="text-xs text-muted-foreground">{t("faSr.purchaseBranch")}: </span>
                    <span className="font-medium">{displayPurchaseBranch(historyRow) ?? "—"}</span>
                  </span>
                </div>
              );
            })()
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
                          <div className="tabular-nums">{event.date || "—"}</div>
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

      <InventoryBulkDeleteDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        ids={selectedVisible}
        busy={bulkBusy}
        canForce={!!authUser?.is_super_admin}
        check={(ids) => fetchFaSrInventoryBulkDeleteCheck("diamond", ids)}
        onConfirm={confirmBulkDelete}
      />

      <InventoryPermanentDeleteDialog
        open={!!purgeTarget}
        onOpenChange={(open) => {
          if (!open) setPurgeTarget(null);
        }}
        labels={purgeTarget?.labels ?? []}
        count={purgeTarget?.ids.length ?? 0}
        busy={bulkBusy}
        onConfirm={confirmPurge}
      />

      <InventoryDeleteDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        itemCode={deleteTarget?.item_code}
        busy={deleteBusy}
        canForce={!!authUser?.is_super_admin}
        check={() =>
          deleteTarget?.id
            ? fetchFaSrInventoryDeleteCheck("diamond", deleteTarget.id)
            : Promise.reject(new Error("missing id"))
        }
        onConfirm={confirmDelete}
      />
    </div>
  );
}
