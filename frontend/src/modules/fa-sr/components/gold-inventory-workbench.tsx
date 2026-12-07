"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  getGoldInventoryMovements,
  lookupGoldInventoryItem,
  useFaSrBranches,
  useFaSrGoldInventories,
  useFaSrGoldInventoryImportExport,
  useFaSrGoldInventoryMutations,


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
} from "@/modules/fa-sr/hooks";
import type {
  FaSrBranch,
  FaSrGoldInventory,
  FaSrGoldInventoryInput,
  FaSrStockMovement,
} from "@/modules/fa-sr/types";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { DeleteConfirmDialog } from "@/components/delete-confirm-dialog";
import { Button } from "@/components/ui/button";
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
import { ArrowRightLeft, ChevronDown, ChevronUp, Eye, History, Loader2, Pencil, Plus, ShoppingBag, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ALL_BRANCHES = "__all__";

type DraftRow = FaSrGoldInventoryInput & {
  id?: string;
  clientKey: string;
  adjustment_id?: string | null;
  original_gram?: number | null;
  adj_kyat?: number | null;
  adj_pe?: number | null;
  adj_ywe?: number | null;
  update_kyat?: number | null;
  update_pe?: number | null;
  update_ywe?: number | null;
  update_gram?: number | null;
  pan_theim_gram?: number | null;
  let_khar_gram?: number | null;
  let_lee_gram?: number | null;
  purchase_amount?: number | null;
  closing_qty?: number | null;
  closing_gram?: number | null;
};

type InlineMasterField =
  | "item_group"
  | "item_type"
  | "item_category"
  | "density"
  | "production_type"
  | "smith_name";

const GRAM_PER_KYAT = 16.329;

/** Excel: ((((ywe/8)+pe)/16)+kyat)*16.329 ; null when all parts blank. */
function gramOf(
  kyat: number | null | undefined,
  pe: number | null | undefined,
  ywe: number | null | undefined,
): number | null {
  if (kyat == null && pe == null && ywe == null) return null;
  return (((Number(ywe ?? 0) / 8) + Number(pe ?? 0)) / 16 + Number(kyat ?? 0)) * GRAM_PER_KYAT;
}

/** Kyat total (decimal) from kpy parts; null when all blank. */
function kyatTotalOf(
  kyat: number | null | undefined,
  pe: number | null | undefined,
  ywe: number | null | undefined,
): number | null {
  if (kyat == null && pe == null && ywe == null) return null;
  return (((Number(ywe ?? 0) / 8) + Number(pe ?? 0)) / 16 + Number(kyat ?? 0));
}

/** Split gram → {kyat,pe,ywe} with Excel TRUNC (toward zero) semantics. */
function decompose(gram: number | null | undefined): { kyat: number; pe: number; ywe: number } | null {
  if (gram == null) return null;
  const kyatTotal = Number(gram) / GRAM_PER_KYAT;
  const kyat = Math.trunc(kyatTotal);
  const peTotal = (kyatTotal - kyat) * 16;
  const pe = Math.trunc(peTotal);
  const ywe = (peTotal - pe) * 8;
  return { kyat, pe, ywe };
}

/** Excel: X=P+T ; AR=origK*price+panK*price+AK+AO+AP ; AY=qty ; AZ=qty*X */
function withFormulas(row: DraftRow): DraftRow {
  const originalGram = gramOf(row.original_kyat, row.original_pe, row.original_ywe);
  const adjParts = decompose(row.adjustment_gram);
  const updateGram =
    originalGram == null && row.adjustment_gram == null
      ? null
      : Number(originalGram ?? 0) + Number(row.adjustment_gram ?? 0);
  const updateParts = decompose(updateGram);
  const panTheimGram = gramOf(row.pan_theim_kyat, row.pan_theim_pe, row.pan_theim_ywe);
  const letKharGram = gramOf(row.let_khar_kyat, row.let_khar_pe, row.let_khar_ywe);
  const letLeeGram = gramOf(row.let_lee_kyat, row.let_lee_pe, row.let_lee_ywe);

  const price = row.gold_price;
  const origKyat = kyatTotalOf(row.original_kyat, row.original_pe, row.original_ywe);
  const panKyat = kyatTotalOf(row.pan_theim_kyat, row.pan_theim_pe, row.pan_theim_ywe);
  const amountParts = [price, origKyat, panKyat, row.pan_theim_fee, row.gem_amount, row.plate_fee];
  const purchaseAmount = amountParts.every((v) => v == null)
    ? null
    : Number(origKyat ?? 0) * Number(price ?? 0)
      + Number(panKyat ?? 0) * Number(price ?? 0)
      + Number(row.pan_theim_fee ?? 0)
      + Number(row.gem_amount ?? 0)
      + Number(row.plate_fee ?? 0);

  const quantities = [row.opening_qty, row.purchase_qty, row.out_qty];
  const closing = quantities.every((quantity) => quantity == null)
    ? null
    : Number(row.opening_qty ?? 0)
      + Number(row.purchase_qty ?? 0)
      - Number(row.out_qty ?? 0);
  const closingGram =
    closing == null || updateGram == null ? null : Number(closing) * Number(updateGram);
  return {
    ...row,
    original_gram: originalGram,
    adj_kyat: adjParts?.kyat ?? null,
    adj_pe: adjParts?.pe ?? null,
    adj_ywe: adjParts?.ywe ?? null,
    update_kyat: updateParts?.kyat ?? null,
    update_pe: updateParts?.pe ?? null,
    update_ywe: updateParts?.ywe ?? null,
    update_gram: updateGram,
    pan_theim_gram: panTheimGram,
    let_khar_gram: letKharGram,
    let_lee_gram: letLeeGram,
    purchase_amount: purchaseAmount,
    closing_qty: closing,
    closing_gram: closingGram,
  };
}

const GOLD_NUM_FIELDS = [
  "original_kyat",
  "original_pe",
  "original_ywe",
  "adjustment_gram",
  "pan_theim_kyat",
  "pan_theim_pe",
  "pan_theim_ywe",
  "let_khar_kyat",
  "let_khar_pe",
  "let_khar_ywe",
  "let_lee_kyat",
  "let_lee_pe",
  "let_lee_ywe",
  "pan_theim_fee",
  "let_khar_fee",
  "let_lee_fee",
  "gem_opening",
  "gem_amount",
  "plate_fee",
  "gold_price",
] as const;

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
    ...Object.fromEntries(GOLD_NUM_FIELDS.map((k) => [k, null])),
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

function fromApi(row: FaSrGoldInventory): DraftRow {
  return withFormulas(
    {
      id: row.id,
      clientKey: row.id,
      adjustment_id: row.adjustment_id ?? null,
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
      ...Object.fromEntries(GOLD_NUM_FIELDS.map((k) => [k, row[k] ?? null])),
      internal_purchase: row.internal_purchase ?? null,
      branch_id: row.branch_id ?? null,
      stock_branch: row.stock_branch ?? null,
      stock_branch_id: row.stock_branch_id ?? null,
      opening_qty: row.opening_qty ?? null,
      purchase_qty: row.purchase_qty ?? null,
      out_of_date: row.out_of_date ?? null,
      out_qty: row.out_qty ?? null,
      out_type: row.out_type ?? null,
    },
  );
}

function weightText(
  kyat: number | null | undefined,
  pe: number | null | undefined,
  ywe: number | null | undefined,
  gram: number | null | undefined,
): string | null {
  const parts = [kyat, pe, ywe];
  if (gram == null && parts.every((v) => v == null)) return null;
  const kpy = parts.every((v) => v == null)
    ? ""
    : `${kyat ?? 0}က ${pe ?? 0}ပ ${Number(ywe ?? 0).toFixed(2)}ရွေး`;
  const g =
    gram == null ? "" : `${(Math.abs(Number(gram)) < 1e-9 ? 0 : Number(gram)).toFixed(2)}g`;
  return [kpy, g].filter(Boolean).join(" = ") || null;
}

function parseNum(raw: string): number | null {
  const v = raw.trim().replace(/,/g, "");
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

function DecimalInput({ value, onChange, onBlur, step, min, max, className, ...props }: React.ComponentProps<typeof Input>) {
  const [draft, setDraft] = useState<string | null>(null);
  const formattedValue = formatNumericInput(String(value ?? ""));

  const commitRaw = (raw: string) => {
    const formatted = formatNumericInput(raw);
    setDraft(formatted);
    onChange?.({ target: { value: formatted } } as React.ChangeEvent<HTMLInputElement>);
  };

  // Native-type spinner arrows: the input stays text (comma grouping) but steps like type="number".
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
        type="text"
        inputMode="decimal"
        className={className ? `${className} pr-7` : "pr-7"}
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
      <div className="absolute inset-y-0 right-0 flex flex-col justify-center gap-0.5 pr-1.5">
        <button
          type="button"
          tabIndex={-1}
          aria-label="Increase"
          className="flex h-3 w-5 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjust(1)}
        >
          <ChevronUp className="h-3 w-3" />
        </button>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Decrease"
          className="flex h-3 w-5 items-center justify-center rounded-sm text-muted-foreground hover:text-foreground"
          onMouseDown={(event) => event.preventDefault()}
          onClick={() => adjust(-1)}
        >
          <ChevronDown className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}


function payloadOf(row: DraftRow): Partial<FaSrGoldInventoryInput> {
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
    ...Object.fromEntries(GOLD_NUM_FIELDS.map((k) => [k, row[k] ?? null])),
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

const ACTIONS_COL_W = "w-[14rem] min-w-[14rem] max-w-[14rem]";
const ACTIONS_STICKY_HEAD =
  "sticky right-0 top-0 z-[50] border-l bg-muted text-center text-xs uppercase tracking-wide backdrop-blur-sm " +
  ACTIONS_COL_W;
const ACTIONS_STICKY_CELL =
  "sticky right-0 z-[10] border-l bg-background p-1.5 group-hover:bg-muted hover:bg-muted backdrop-blur-sm " +
  ACTIONS_COL_W;

const INVENTORY_DIALOG_CONTENT = "flex max-h-[92dvh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl";
const INVENTORY_DIALOG_HEADER = "shrink-0 border-b px-5 py-5 pr-12 sm:px-6 sm:pr-12";
const INVENTORY_DIALOG_BODY = "min-h-0 space-y-6 overflow-y-auto px-5 py-6 sm:px-6";
const INVENTORY_DIALOG_GRID = "grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-3 [&>div]:min-w-0 [&_p]:break-words [&_p]:leading-relaxed";
const INVENTORY_DIALOG_FOOTER = "m-0 shrink-0 px-5 py-4 sm:px-6 [&_button]:h-11 [&_button]:min-w-24";

function FieldLabel({
  children,
  required = false,
}: {
  children: ReactNode;
  required?: boolean;
}) {
  return (
    <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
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
  qty?: number | null;
  reference?: string | null;
  notes?: string | null;
}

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
  return (
    <div className="px-2 py-1.5 text-sm">
      {value?.trim() ? value : <span className="text-muted-foreground">—</span>}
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
        {label}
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

const COL_COUNT = 54;

export function GoldInventoryWorkbench() {
  const { t } = useI18n();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [branchKey, setBranchKey] = useState(ALL_BRANCHES);
  const [stockView, setStockView] = useState<"all" | "in_stock" | "sold_out" | "transferred">("all");
  const [lookingUp, setLookingUp] = useState<string | null>(null);
  const [viewRow, setViewRow] = useState<DraftRow | null>(null);
  const [editRow, setEditRow] = useState<DraftRow | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const [transferSource, setTransferSource] = useState<DraftRow | null>(null);
  const [transferForm, setTransferForm] = useState({ destination_branch_id: "", movement_date: "", reference_no: "", notes: "" });
  const [transferSaving, setTransferSaving] = useState(false);
  const [saleSource, setSaleSource] = useState<DraftRow | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<DraftRow | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [saleForm, setSaleForm] = useState({ movement_date: "", out_type: "Sale", reference_no: "", notes: "" });
  const [saleSaving, setSaleSaving] = useState(false);
  const [historyRow, setHistoryRow] = useState<DraftRow | null>(null);
  const [movements, setMovements] = useState<FaSrStockMovement[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [inlineMasterKey, setInlineMasterKey] = useState<InlineMasterField | null>(null);
  const [inlineMasterForm, setInlineMasterForm] = useState({ name: "", prefix: "" });
  const [inlineMasterSaving, setInlineMasterSaving] = useState(false);

  const activeBranch = branchKey === ALL_BRANCHES ? "" : branchKey;
  const { data, loading, initialLoading, refetch } = useFaSrGoldInventories({
    search,
    branchId: activeBranch,
    stockView,
  });
  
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
    loading: mutating,
  } = useFaSrGoldInventoryMutations();
  const {
    downloadTemplate,
    exportInventories,
    importInventories,
    busy: ioBusy,
  } = useFaSrGoldInventoryImportExport();

  const rows = useMemo(
    () => (data ?? []).map((row) => fromApi(row)),
    [data],
  );

  const editBusy = editSaving || !!lookingUp;
  const busy = mutating || ioBusy || editBusy;

  const openEdit = (row: DraftRow) => {
    setViewRow(null);
    setInlineMasterKey(null);
    setInlineMasterForm({ name: "", prefix: "" });
    setEditRow(withFormulas({ ...row }));
  };

  const patchEdit = (patch: Partial<DraftRow>) => {
    setEditRow((prev) =>
      prev ? withFormulas({ ...prev, ...patch }) : prev,
    );
  };

  const applyEditLookup = async (itemCode: string) => {
    if (!editRow) return;
    const next = await applyLookup(editRow, itemCode);
    setEditRow((current) => current?.clientKey === next.clientKey
      ? withFormulas(next)
      : current);
  };

  // Branch identity is the UUID. Names may repeat (ဆိုင်အမှတ်-၇ × 2), so
  // duplicates get a township suffix everywhere they are displayed.
  const branchById = useMemo(
    () => new Map((masterBranches ?? []).map((b) => [b.id, b])),
    [masterBranches],
  );
  const duplicateBranchNames = useMemo(() => {
    const counts = new Map<string, number>();
    for (const b of masterBranches ?? []) {
      const name = b.name.trim();
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return new Set([...counts.entries()].filter(([, c]) => c > 1).map(([n]) => n));
  }, [masterBranches]);

  const branchLabel = (b: FaSrBranch): string =>
    duplicateBranchNames.has(b.name.trim()) && b.township?.trim()
      ? `${b.name} (${b.township})`
      : b.name;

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
      { value: "", label: "Select branch…", searchKeywords: "clear none blank" },
      ...(masterBranches ?? []).map((b) => ({
        value: b.id,
        label: branchLabel(b),
        searchKeywords: `${b.name} ${b.township ?? ""} ${b.mtl_shop_no ?? ""}`,
      })),
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [masterBranches, duplicateBranchNames],
  );

  const nextSort = useMemo(
    () => (rows.length ? Math.max(...rows.map((r) => r.sort_order || 0)) + 10 : 10),
    [rows],
  );

  const itemCodeOptions = useMemo(() => {
    // Only list codes that still exist in inventory (deleted rows / orphan masters stay out).
    const byCode = new Map<string, string>();
    for (const row of rows) {
      const code = row.item_code?.trim();
      if (!code || byCode.has(code)) continue;
      byCode.set(
        code,
        [code, row.item_name, row.item_category, row.item_group, row.item_type]
          .filter(Boolean)
          .join(" "),
      );
    }
    const current = editRow?.item_code?.trim();
    if (current && !byCode.has(current)) {
      byCode.set(current, current);
    }
    return [
      { value: "", label: "Select item code…", searchKeywords: "clear none blank" },
      ...[...byCode.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([code, keywords]) => ({
          value: code,
          label: code,
          searchKeywords: keywords,
        })),
    ];
  }, [rows, editRow?.item_code]);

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
          ...Object.fromEntries(GOLD_NUM_FIELDS.map((k) => [k, null])),
        },
      );
      return cleared;
    }

    setLookingUp(row.clientKey);
    try {
      const found = await lookupGoldInventoryItem(code);
      if (!found) {
        toast.message(`No prior specs found for "${code}"`);
        return withFormulas({ ...row, item_code: code });
      }

      const hasSpecs =
        found.item_name ||
        found.item_group ||
        found.item_type ||
        found.item_category ||
        found.density;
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
          original_kyat: found.original_kyat ?? row.original_kyat ?? null,
          original_pe: found.original_pe ?? row.original_pe ?? null,
          original_ywe: found.original_ywe ?? row.original_ywe ?? null,
          adjustment_gram: found.adjustment_gram ?? row.adjustment_gram ?? null,
          adjustment_id: found.adjustment_id ?? row.adjustment_id ?? null,
        },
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
        toast.error(`Fill required fields before saving: ${missing.join(", ")}`);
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
      setMovements(await getGoldInventoryMovements(row.id));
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

    const events: HistoryEvent[] = singles.map((m) => ({
      key: m.id,
      kind: historyKind(m.movement_type),
      label: movementTypeLabel(m),
      branch: m.branch ?? null,
      date: m.movement_date ?? null,
      qty: m.quantity ?? null,
      reference: m.reference_no ?? null,
      notes: m.notes ?? null,
    }));

    for (const { out, in: inn } of pairs.values()) {
      const from = out?.branch ?? metaString(inn?.meta, "source_branch");
      const to = inn?.branch ?? metaString(out?.meta, "destination_branch");
      const primary = out ?? inn;
      events.push({
        key: `transfer-${out?.id ?? inn?.id}`,
        kind: "transfer",
        label: "Branch transfer",
        fromBranch: from ?? null,
        toBranch: to ?? null,
        date: primary?.movement_date ?? null,
        qty: primary?.quantity ?? null,
        reference: primary?.reference_no ?? null,
        notes: primary?.notes ?? null,
      });
    }

    return events.sort((a, b) => String(a.date ?? "").localeCompare(String(b.date ?? "")));
  }, [movements]);

  const head = (label: string, className?: string) => (
    <TableHead
      rowSpan={2}
      className={cn(
        "min-w-[7rem] border-r text-center text-[11px] uppercase tracking-wide",
        className,
      )}
    >
      {label}
    </TableHead>
  );

  /** Excel row-2 merged group band (colSpan=4) with the sheet's fill color. */
  const groupHead = (label: string, bg: string) => (
    <TableHead
      colSpan={4}
      className={cn(
        "border-r text-center text-[11px] font-bold tracking-wide text-black",
        bg,
      )}
    >
      {label}
    </TableHead>
  );

  /** Excel row-3 leaf header — full column names (Original Kyat / Pe / Ywe / Gram). */
  const leafHead = (label: string, key: string) => (
    <TableHead
      key={key}
      className="min-w-[6.5rem] border-r text-center text-[11px] font-semibold tracking-wide"
    >
      {label}
    </TableHead>
  );

  const onImportFile = async (file: File) => {
    const result = await importInventories(file);
    if (result) await refetch();
  };

  const saveInlineMaster = async () => {
    const field = inlineMasterKey;
    if (!field || inlineMasterSaving) return;
    const name = inlineMasterForm.name.trim();
    const prefix = inlineMasterForm.prefix.trim();
    if (!name) {
      toast.error("Enter a name first");
      return;
    }
    if (field === "density" && !prefix) {
      toast.error("Enter a density prefix first");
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
                placeholder={`New ${label.toLowerCase()}…`}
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
                  placeholder="Prefix…"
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

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{t("faSr.stockInventory")}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("faSr.goldInventoryTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("faSr.goldInventoryDesc")}</p>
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
            New Purchase
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_15rem_13rem]">
          <div className="space-y-1.5">
            <Label htmlFor="di-search">{t("common.search")}</Label>
            <Input
              id="di-search"
              placeholder="Item code / name / category / smith / branch"
              value={draftSearch}
              onChange={(e) => setDraftSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") setSearch(draftSearch.trim());
              }}
              onBlur={() => setSearch(draftSearch.trim())}
            />
            <p className="text-xs text-muted-foreground">
              {loading && !rows.length
                ? t("faSr.searching")
                : t("faSr.filterFoundCount", { count: rows.length })}
            </p>
          </div>
          <div className="space-y-1.5">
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
          <div className="space-y-1.5">
            <Label htmlFor="di-stock-view">Stock view</Label>
            <Select
              value={stockView}
              onValueChange={(value) =>
                setStockView(value as "all" | "in_stock" | "sold_out" | "transferred")
              }
              disabled={busy}
            >
              <SelectTrigger id="di-stock-view" className="w-full bg-background">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All</SelectItem>
                <SelectItem value="in_stock">In Stock</SelectItem>
                <SelectItem value="sold_out">Sold out</SelectItem>
                <SelectItem value="transferred">Transferred</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <Table
        className="min-w-[260rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-22rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader className="[&_th:not(:last-child)]:z-[20] [&_th:last-child]:z-[50] [&_th]:align-middle" style={{ fontFamily: "Pyidaungsu, sans-serif" }}>
          <TableRow className="hover:bg-transparent">
            {head("Register\nDate", "min-w-[9rem] whitespace-pre-line")}
            {head("Goldsmith\nDate", "whitespace-pre-line")}
            {head("Item Code", "min-w-[12rem]")}
            {head("Item Group")}
            {head("Item Type")}
            {head("Item Category")}
            {head("Item Name", "min-w-[10rem]")}
            {head("Density")}
            {head("Density Prefix")}
            {head("Production Type")}
            {head("Smith Name")}
            {head("Every long\nstring/ring", "whitespace-pre-line")}
            {groupHead("အထည်ချိန် (Original )", "!bg-[#BFBFBF]")}
            {groupHead("အထည်ချိန် ( Adjustment)", "!bg-[#00B0F0]")}
            {groupHead("အထည်ချိန် (Update )", "!bg-[#FFFF00]")}
            {groupHead("ပန်းတိမ်အလျော့", "!bg-[#FBE5D6]")}
            {groupHead("လက္ကားအလျော့", "!bg-[#DAE3F3]")}
            {groupHead("လက်လီအလျော့", "!bg-[#E2F0D9]")}
            {head("ပန်းတိမ်လက်ခ")}
            {head("လက္ကား လက်ခ")}
            {head("လက်လီ လက်ခ")}
            {head("ကျောက်ပွင့်ရေ")}
            {head("ကျောတ်တန်ဖိုး")}
            {head("နာရီ ဒိုင်ခွက်ဖိုး")}
            {head("Gold Price")}
            {head("Purchase Amount", "min-w-[8rem]")}
            {head("Internal Purchase", "min-w-[10rem]")}
            {head("Stock Branch", "min-w-[10rem]")}
            {head("Opening\nQty", "whitespace-pre-line")}
            {head("Purchase\nQty", "whitespace-pre-line")}
            {head("Out Of Date")}
            {head("Out Qty")}
            {head("Out Type")}
            {head("Closing\nQty", "whitespace-pre-line")}
            {head("Closing\nGram", "whitespace-pre-line")}
            <TableHead rowSpan={2} className={ACTIONS_STICKY_HEAD}>{t("common.actions")}</TableHead>
          </TableRow>
          <TableRow className="hover:bg-transparent">
            {(
              [
                "Original",
                "Adjustment",
                "Update",
                "ပန်းတိမ်",
                "လက္ကား",
                "လက်လီ",
              ] as const
            ).flatMap((prefix) =>
              (["ကျပ်", "ပဲ", "ရွေး", "Gram"] as const).map((unit) =>
                leafHead(`${prefix} ${unit}`, `${prefix}-${unit}`),
              ),
            )}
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
          ) : rows.length === 0 ? (
            <TableRow>
              <TableCell colSpan={COL_COUNT} className="py-16 text-center text-muted-foreground">
                {t("common.noData")} — click Add to start an inventory row.
              </TableCell>
            </TableRow>
          ) : (
            rows.map((row) => {
              const zeroClosing = row.closing_qty != null && Number(row.closing_qty) <= 0;
              const soldOut = zeroClosing && Number(row.out_qty ?? 0) > 0;
              const transferred = zeroClosing && !soldOut;
              const rowBg = transferred ? "bg-blue-50 dark:bg-blue-950" : "";
              return (
              <TableRow
                key={row.clientKey}
                className={cn("group", rowBg)}
              >
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyText value={row.register_date} />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyText value={row.goldsmith_date} />
                </TableCell>
                <TableCell className={cn("min-w-[12rem] border-r p-1.5 font-medium", rowBg)}>
                  <div className="flex items-center gap-1.5">
                    <ReadonlyText value={row.item_code} />
                    {soldOut ? (
                      <span className="rounded-full bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-destructive">
                        Sold
                      </span>
                    ) : transferred ? (
                      <span className="rounded-full bg-blue-500/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-blue-600">
                        Transferred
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
                    "original_kyat",
                    "original_pe",
                    "original_ywe",
                    "original_gram",
                    "adj_kyat",
                    "adj_pe",
                    "adj_ywe",
                  ] as const
                ).map((key) => (
                  <TableCell key={key} className={cn("border-r p-1.5", rowBg)}>
                    <ReadonlyNum value={row[key]} />
                  </TableCell>
                ))}

                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  {row.adjustment_id ? (
                    <Link
                      href={`/dashboard/fa-sr/adjustment-gold/${row.adjustment_id}?mode=view`}
                      className="block underline decoration-dotted underline-offset-4 hover:text-primary"
                      title="View Adjustment for Gold record"
                    >
                      <ReadonlyNum value={row.adjustment_gram} />
                    </Link>
                  ) : (
                    <ReadonlyNum value={row.adjustment_gram} />
                  )}
                </TableCell>

                {(
                  [
                    "update_kyat",
                    "update_pe",
                    "update_ywe",
                    "update_gram",
                    "pan_theim_kyat",
                    "pan_theim_pe",
                    "pan_theim_ywe",
                    "pan_theim_gram",
                    "let_khar_kyat",
                    "let_khar_pe",
                    "let_khar_ywe",
                    "let_khar_gram",
                    "let_lee_kyat",
                    "let_lee_pe",
                    "let_lee_ywe",
                    "let_lee_gram",
                    "pan_theim_fee",
                    "let_khar_fee",
                    "let_lee_fee",
                    "gem_opening",
                    "gem_amount",
                    "plate_fee",
                  ] as const
                ).map((key) => (
                  <TableCell key={key} className={cn("border-r p-1.5", rowBg)}>
                    <ReadonlyNum value={row[key]} />
                  </TableCell>
                ))}

                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.gold_price} money />
                </TableCell>
                <TableCell className={cn("border-r p-1.5", rowBg)}>
                  <ReadonlyNum value={row.purchase_amount} money />
                </TableCell>
                <TableCell className={cn("min-w-[10rem] border-r p-1.5", rowBg)}>
                  <ReadonlyText value={displayPurchaseBranch(row)} />
                </TableCell>
                <TableCell className={cn("min-w-[10rem] border-r p-1.5", rowBg)}>
                  <ReadonlyText value={displayStockBranch(row)} />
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
                  <ReadonlyNum value={row.closing_gram} />
                </TableCell>
                <TableCell
                  className={cn(ACTIONS_STICKY_CELL, transferred && "!bg-blue-50 dark:!bg-blue-950")}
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
                      disabled={busy}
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
                      disabled={busy || !row.id || Number(row.closing_qty ?? 0) < 1}
                      onClick={() => openTransfer(row)}
                      title="Transfer branch"
                    >
                      <ArrowRightLeft className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      disabled={busy || !row.id || Number(row.closing_qty ?? 0) < 1}
                      onClick={() => openSale(row)}
                      title="Mark sold/out"
                    >
                      <ShoppingBag className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8"
                      disabled={!row.id}
                      onClick={() => void openHistory(row)}
                      title="Movement history"
                    >
                      <History className="h-4 w-4" />
                    </Button>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="h-8 w-8 text-destructive"
                      disabled={busy || !row.id}
                      onClick={() => setDeleteTarget(row)}
                      title={t("common.delete")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
              );
            })
          )}
        </TableBody>
      </Table>

      <Dialog open={!!viewRow} onOpenChange={(open) => !open && setViewRow(null)}>
        <DialogContent className={INVENTORY_DIALOG_CONTENT}>
          <DialogHeader className={INVENTORY_DIALOG_HEADER}>
            <DialogTitle>
              {viewRow?.item_code?.trim() || t("faSr.goldInventoryTitle")}
            </DialogTitle>
            <DialogDescription>{t("faSr.goldInventoryDesc")}</DialogDescription>
          </DialogHeader>
          {viewRow ? (
            <div className={INVENTORY_DIALOG_BODY}>
              <div className={INVENTORY_DIALOG_GRID}>
                <ViewField label="Register Date" value={viewRow.register_date} />
                <ViewField label="Goldsmith Date" value={viewRow.goldsmith_date} />
                <ViewField label="Item Code" value={viewRow.item_code} />
                <ViewField label="Internal Purchase" value={displayPurchaseBranch(viewRow)} />
                <ViewField label="Stock Branch" value={displayStockBranch(viewRow)} />
                <ViewField label="Gold Price" value={viewRow.gold_price} money />
                <ViewField label="ပန်းတိမ်လက်ခ" value={viewRow.pan_theim_fee} money />
                <ViewField label="လက္ကား လက်ခ" value={viewRow.let_khar_fee} money />
                <ViewField label="လက်လီ လက်ခ" value={viewRow.let_lee_fee} money />
                <ViewField label="ကျောက်ပွင့်ရေ" value={viewRow.gem_opening} />
                <ViewField label="ကျောတ်တန်ဖိုး" value={viewRow.gem_amount} money />
                <ViewField label="နာရီ ဒိုင်ခွက်ဖိုး" value={viewRow.plate_fee} money />
                <ViewField label="Opening Qty" value={viewRow.opening_qty} />
                <ViewField label="Purchase Qty" value={viewRow.purchase_qty} />
                <ViewField label="Out Of Date" value={viewRow.out_of_date} />
                <ViewField label="Out Qty" value={viewRow.out_qty} />
                <ViewField label="Out Type" value={viewRow.out_type} />
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/20 p-4 sm:p-5">
                <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Weights (က / ပ / ရွေး / Gram)
                </p>
                <div className={INVENTORY_DIALOG_GRID}>
                  <ViewField label="Original" value={weightText(viewRow.original_kyat, viewRow.original_pe, viewRow.original_ywe, viewRow.original_gram)} />
                  <ViewField label="Adjustment" value={weightText(viewRow.adj_kyat, viewRow.adj_pe, viewRow.adj_ywe, viewRow.adjustment_gram)} />
                  <ViewField label="Update" value={weightText(viewRow.update_kyat, viewRow.update_pe, viewRow.update_ywe, viewRow.update_gram)} />
                  <ViewField label="ပန်းတိမ်အလျော့" value={weightText(viewRow.pan_theim_kyat, viewRow.pan_theim_pe, viewRow.pan_theim_ywe, viewRow.pan_theim_gram)} />
                  <ViewField label="လက္ကားအလျော့" value={weightText(viewRow.let_khar_kyat, viewRow.let_khar_pe, viewRow.let_khar_ywe, viewRow.let_khar_gram)} />
                  <ViewField label="လက်လီအလျော့" value={weightText(viewRow.let_lee_kyat, viewRow.let_lee_pe, viewRow.let_lee_ywe, viewRow.let_lee_gram)} />
                </div>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/20 p-4 sm:p-5">
                <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Auto-filled / calculated
                </p>
                <div className={INVENTORY_DIALOG_GRID}>
                  <ViewField label="Item Name" value={viewRow.item_name} />
                  <ViewField label="Item Category" value={viewRow.item_category} />
                  <ViewField label="Smith Name" value={viewRow.smith_name} />
                  <ViewField label="Purchase Amount" value={viewRow.purchase_amount} money />
                  <ViewField label="Closing Qty" value={viewRow.closing_qty} />
                  <ViewField label="Closing Gram" value={viewRow.closing_gram} />
                  <ViewField label="Item Group" value={viewRow.item_group} />
                  <ViewField label="Item Type" value={viewRow.item_type} />
                  <ViewField label="Density" value={viewRow.density} />
                  <ViewField label="Density Prefix" value={viewRow.density_prefix} />
                  <ViewField label="Production Type" value={viewRow.production_type} />
                  <ViewField label="Every long string/ring" value={viewRow.every_long_string_ring} />
                </div>
              </div>
            </div>
          ) : null}
          <DialogFooter className={INVENTORY_DIALOG_FOOTER}>
            <Button type="button" variant="outline" onClick={() => setViewRow(null)}>
              {t("common.close")}
            </Button>
            {viewRow ? (
              <Button
                type="button"
                onClick={() => openEdit(viewRow)}
                disabled={busy}
              >
                <Pencil className="mr-1.5 h-4 w-4" />
                {t("common.edit")}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!editRow}
        onOpenChange={(open) => {
          if (!open && !editSaving) setEditRow(null);
        }}
      >
        <DialogContent className={INVENTORY_DIALOG_CONTENT}>
          <DialogHeader className={INVENTORY_DIALOG_HEADER}>
            <DialogTitle>
              {isNewPurchase ? "New purchase" : t("common.edit")}{" "}
              {editRow?.item_code?.trim() || t("faSr.goldInventoryTitle")}
            </DialogTitle>
            <DialogDescription>
              {isNewPurchase
                ? "Record a new purchase at the selected branch. Purchase qty defaults to 1 and opening qty to 0 (both editable). Enter or edit item specifications here; closing stock is calculated automatically."
                : "Update purchase/stock branch, quantities, pricing, and item specifications. Closing stock is calculated from opening + purchase − out."}
            </DialogDescription>
          </DialogHeader>

          {editRow ? (
            <div className={INVENTORY_DIALOG_BODY}>
              <div className={cn(INVENTORY_DIALOG_GRID, "[&_input]:h-11 [&_button[role=combobox]]:h-11")}>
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
                  <FieldLabel required={isNewPurchase}>Item Code</FieldLabel>
                  {editRow.id ? (
                    <SearchableSelect
                      value={editRow.item_code ?? ""}
                      disabled={editSaving || lookingUp === editRow.clientKey}
                      placeholder="Select item code…"
                      searchPlaceholder="Search item code / name…"
                      options={itemCodeOptions}
                      onChange={(code) => void applyEditLookup(code)}
                    />
                  ) : (
                    <Input
                      value={editRow.item_code ?? ""}
                      disabled={editSaving || lookingUp === editRow.clientKey}
                      placeholder="Enter item code…"
                      onChange={(e) => patchEdit({ item_code: e.target.value || null })}
                      onBlur={(e) => void applyEditLookup(e.target.value)}
                    />
                  )}
                </div>
                <div className="space-y-1.5">
                  <FieldLabel required={isNewPurchase}>Internal Purchase</FieldLabel>
                  <SearchableSelect
                    value={editRow.branch_id ?? ""}
                    disabled={editBusy || !isNewPurchase}
                    placeholder="Select branch…"
                    searchPlaceholder="Search branch…"
                    options={branchSelectOptions}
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
                  {!editRow.branch_id && editRow.internal_purchase ? (
                    <p className="text-xs text-amber-600 dark:text-amber-400">
                      Legacy value “{editRow.internal_purchase}” is not linked to a branch.
                    </p>
                  ) : null}
                </div>
                {!isNewPurchase ? (
                  <div className="space-y-1.5">
                    <FieldLabel>Stock Branch</FieldLabel>
                    <SearchableSelect
                      value={editRow.stock_branch_id ?? ""}
                      disabled={editBusy}
                      placeholder="Select stock branch…"
                      searchPlaceholder="Search branch…"
                      options={branchSelectOptions}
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
                        Legacy value “{editRow.stock_branch}” is not linked to a branch — re-select to link it.
                      </p>
                    ) : null}
                  </div>
                ) : null}
                <div className="space-y-1.5">
                  <FieldLabel>Opening Qty</FieldLabel>
                  <DecimalInput
                    className="tabular-nums"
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
                    className="tabular-nums"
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
              </div>

              <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Item specifications
                </p>
                {isNewPurchase ? (
                  <p className="mb-4 text-sm text-muted-foreground">
                    Required: Register Date, Item Code, Internal Purchase, and Purchase Qty (&gt; 0). Specs are optional; lookup by item code fills prior specs when available.
                  </p>
                ) : null}
                <div className={INVENTORY_DIALOG_GRID}>
                  {renderMasterField("item_group", "Item Group", itemGroupRows, "Select group…")}
                  {renderMasterField("item_type", "Item Type", itemTypeRows, "Select type…")}
                  {renderMasterField("item_category", "Item Category", itemCategoryRows, "Select category…")}
                  <div className="space-y-1.5">
                    <FieldLabel>Item Name</FieldLabel>
                    <Input
                      value={editRow.item_name ?? ""}
                      disabled={editBusy}
                      onChange={(e) => patchEdit({ item_name: e.target.value || null })}
                    />
                  </div>
                  {renderMasterField("density", "Density", densityRows ?? [], "Select density…")}
                  <div className="space-y-1.5">
                    <FieldLabel>Density Prefix</FieldLabel>
                    <Input
                      value={editRow.density_prefix ?? ""}
                      disabled={editBusy}
                      onChange={(e) => patchEdit({ density_prefix: e.target.value || null })}
                    />
                  </div>
                  {renderMasterField("production_type", "Production Type", productionTypeRows, "Select production type…")}
                  {renderMasterField("smith_name", "Smith Name", smithRows ?? [], "Select smith…")}
                  <div className="space-y-1.5">
                    <FieldLabel>Every long string/ring</FieldLabel>
                    <Input
                      value={editRow.every_long_string_ring ?? ""}
                      disabled={editBusy}
                      onChange={(e) => patchEdit({ every_long_string_ring: e.target.value || null })}
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 sm:p-5">
                <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Weights &amp; pricing
                </p>
                <div className={INVENTORY_DIALOG_GRID}>
                  {(
                    [
                      ["original_kyat", "Original ကျပ်"],
                      ["original_pe", "Original ပဲ"],
                      ["original_ywe", "Original ရွေး"],
                      ["adjustment_gram", "Adjustment Gram"],
                      ["pan_theim_kyat", "ပန်းတိမ် ကျပ်"],
                      ["pan_theim_pe", "ပန်းတိမ် ပဲ"],
                      ["pan_theim_ywe", "ပန်းတိမ် ရွေး"],
                      ["let_khar_kyat", "လက္ကား ကျပ်"],
                      ["let_khar_pe", "လက္ကား ပဲ"],
                      ["let_khar_ywe", "လက္ကား ရွေး"],
                      ["let_lee_kyat", "လက်လီ ကျပ်"],
                      ["let_lee_pe", "လက်လီ ပဲ"],
                      ["let_lee_ywe", "လက်လီ ရွေး"],
                      ["pan_theim_fee", "ပန်းတိမ်လက်ခ"],
                      ["let_khar_fee", "လက္ကား လက်ခ"],
                      ["let_lee_fee", "လက်လီ လက်ခ"],
                      ["gem_opening", "ကျောက်ပွင့်ရေ"],
                      ["gem_amount", "ကျောတ်တန်ဖိုး"],
                      ["plate_fee", "နာရီ ဒိုင်ခွက်ဖိုး"],
                      ["gold_price", "Gold Price"],
                    ] as const
                  ).map(([key, label]) => (
                    <div className="space-y-1.5" key={key}>
                      <FieldLabel>{label}</FieldLabel>
                      <DecimalInput
                        className="tabular-nums"
                        inputMode="decimal"
                        disabled={editBusy}
                        value={
                          editRow[key] == null ||
                          Number.isNaN(Number(editRow[key]))
                            ? ""
                            : String(editRow[key])
                        }
                        onChange={(e) =>
                          patchEdit({ [key]: parseNum(e.target.value) })
                        }
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/20 p-4 sm:p-5">
                <p className="mb-4 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Auto-filled / calculated
                </p>
                <div className={INVENTORY_DIALOG_GRID}>
                  <ViewField label="Original Gram" value={editRow.original_gram} />
                  <ViewField label="Update Gram" value={editRow.update_gram} />
                  <ViewField label="Pan Theim Gram" value={editRow.pan_theim_gram} />
                  <ViewField label="Let Khar Gram" value={editRow.let_khar_gram} />
                  <ViewField label="Let Lee Gram" value={editRow.let_lee_gram} />
                  <ViewField label="Purchase Amount" value={editRow.purchase_amount} money />
                  <ViewField label="Closing Qty" value={editRow.closing_qty} />
                  <ViewField label="Closing Gram" value={editRow.closing_gram} />
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter className={INVENTORY_DIALOG_FOOTER}>
            <Button
              type="button"
              variant="outline"
              disabled={editBusy}
              onClick={() => setEditRow(null)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={editBusy || !editRow}
              onClick={() => void saveEditDialog()}
            >
              {editSaving ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : null}
              {isNewPurchase ? "Save purchase" : t("common.save")}
            </Button>
            {isNewPurchase && editMissingRequired ? (
              <p className="w-full text-left text-xs text-muted-foreground sm:order-first sm:mr-auto sm:w-auto">
                Fill fields marked * to save.
              </p>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!transferSource} onOpenChange={(open) => !open && !transferSaving && setTransferSource(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Transfer {transferSource?.item_code}</DialogTitle>
            <DialogDescription>
              Move this item to another stock branch. Internal Purchase stays as originally bought; Stock Branch updates to the destination.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <FieldLabel>Destination Branch</FieldLabel>
              <SearchableSelect
                value={transferForm.destination_branch_id}
                disabled={transferSaving}
                placeholder="Select destination branch…"
                searchPlaceholder="Search branch…"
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
              Transfer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!saleSource} onOpenChange={(open) => !open && !saleSaving && setSaleSource(null)}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Mark {saleSource?.item_code} sold/out</DialogTitle>
            <DialogDescription>
              Record the sale/out movement once. Closing quantity and current stock will update automatically.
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
              Mark sold/out
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!historyRow} onOpenChange={(open) => !open && setHistoryRow(null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Movement history — {historyRow?.item_code}</DialogTitle>
            <DialogDescription>Purchase, sale/out, and branch transfer history for this physical item.</DialogDescription>
          </DialogHeader>
          {historyLoading ? (
            <div className="py-10 text-center text-muted-foreground"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />{t("common.loading")}</div>
          ) : historyEvents.length === 0 ? (
            <p className="py-8 text-center text-sm text-muted-foreground">{t("common.noData")}</p>
          ) : (
            <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
              {historyEvents.map((event) => {
                const styles = HISTORY_KIND_STYLES[event.kind];
                return (
                  <div key={event.key} className="flex gap-3 rounded-lg border border-border/70 bg-card/60 p-3">
                    <div className={cn("mt-1 h-2.5 w-2.5 shrink-0 rounded-full", styles.dot)} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-semibold", styles.badge)}>
                          {event.label}
                        </span>
                        <span className="text-xs text-muted-foreground">{event.date || "—"}</span>
                        {event.qty != null ? (
                          <span className="text-xs font-medium tabular-nums">Qty {event.qty}</span>
                        ) : null}
                      </div>
                      <div className="mt-1 text-sm">
                        {event.kind === "transfer" ? (
                          <span>
                            <span className="font-medium">{event.fromBranch || "—"}</span>
                            <span className="mx-1 text-muted-foreground">→</span>
                            <span className="font-medium">{event.toBranch || "—"}</span>
                          </span>
                        ) : (
                          <span className="text-muted-foreground">{event.branch || "—"}</span>
                        )}
                      </div>
                      {(event.reference || event.notes) ? (
                        <div className="mt-1 space-y-0.5 text-xs text-muted-foreground">
                          {event.reference ? <div>Ref: {event.reference}</div> : null}
                          {event.notes ? <div>{event.notes}</div> : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <DialogFooter><Button type="button" variant="outline" onClick={() => setHistoryRow(null)}>{t("common.close")}</Button></DialogFooter>
        </DialogContent>
      </Dialog>

      <DeleteConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        label={deleteTarget?.item_code}
        busy={deleteBusy}
        onConfirm={confirmDelete}
      />
    </div>
  );
}
