"use client";

import { useEffect, useMemo, useRef, useState, type ComponentProps, type ReactNode } from "react";
import {
  bulkDeleteFaSrInventories,
  fetchFaSrInventoryBulkDeleteCheck,
  useFaSrBranches,
  useFaSrDensities,
  useFaSrGoldAcInventories,
  useFaSrGoldAcInventoryImportExport,
  useFaSrGoldAcInventoryMutations,
  useFaSrDensityMutations,
  useFaSrItemCategories,
  useFaSrItemCategoryMutations,
  useFaSrItemGroups,
  useFaSrItemGroupMutations,
  useFaSrItemTypes,
  useFaSrItemTypeMutations,
} from "@/modules/fa-sr/hooks";
import type { FaSrGoldAcInventory, FaSrGoldAcInventoryInput } from "@/modules/fa-sr/types";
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
import { ArrowRightLeft, ChevronDown, ChevronUp, Eye, Loader2, MoreHorizontal, Pencil, Plus, ShoppingBag, Trash2, X } from "lucide-react";
import { tStatic, trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { densitySelectOptions } from "@/modules/fa-sr/density-options";

const ALL = "__all__";
const GRAM_PER_KYAT = 16.329;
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

function emptyDraft(): FaSrGoldAcInventoryInput {
  return {
    sort_order: 0,
    register_date: new Date().toISOString().slice(0, 10),
    item_code: "",
    item_group: "Gold AC",
    item_type: "",
    item_category: "",
    item_name: "",
    density: "",
    density_prefix: "",
    original_k: null,
    original_p: null,
    original_y: null,
    gold_price: null,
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

export function GoldAcInventoryWorkbench() {
  const t = tStatic;
  const { lockedBranchId, isBranchLocked } = useInventoryBranchScope();
  const [search, setSearch] = useState("");
  const [branchId, setBranchId] = useState(lockedBranchId ?? "");
  const [stockView, setStockView] = useState<"in_stock" | "all" | "sold_out" | "transferred">("in_stock");
  const { data, initialLoading, refetch } = useFaSrGoldAcInventories({
    search: search || undefined,
    branchId: (isBranchLocked ? lockedBranchId : branchId) || undefined,
    stockView,
  });
  const { data: branches } = useFaSrBranches();
  const { data: itemGroups, refetch: refetchItemGroups } = useFaSrItemGroups();
  const { data: itemTypes, refetch: refetchItemTypes } = useFaSrItemTypes();
  const { data: itemCategories, refetch: refetchItemCategories } = useFaSrItemCategories();
  const { data: densities, refetch: refetchDensities } = useFaSrDensities();
  const { createItemGroup } = useFaSrItemGroupMutations();
  const { createItemType } = useFaSrItemTypeMutations();
  const { createCategory } = useFaSrItemCategoryMutations();
  const { createDensity } = useFaSrDensityMutations();
  const mutations = useFaSrGoldAcInventoryMutations();
  const io = useFaSrGoldAcInventoryImportExport();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<FaSrGoldAcInventoryInput>(emptyDraft());
  const [viewRow, setViewRow] = useState<FaSrGoldAcInventory | null>(null);
  const [transferRow, setTransferRow] = useState<FaSrGoldAcInventory | null>(null);
  const [destBranchId, setDestBranchId] = useState("");
  const [sellRow, setSellRow] = useState<FaSrGoldAcInventory | null>(null);
  const [deleteRow, setDeleteRow] = useState<FaSrGoldAcInventory | null>(null);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const headerCheckRef = useRef<HTMLInputElement>(null);
  const authUser = useAuthStore((s) => s.user);
  const [inlineMasterKey, setInlineMasterKey] = useState<
    "item_group" | "item_type" | "item_category" | "density" | null
  >(null);
  const [inlineMasterForm, setInlineMasterForm] = useState({ name: "", prefix: "" });
  const [inlineMasterSaving, setInlineMasterSaving] = useState(false);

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
  const selectableIds = useMemo(
    () => new Set(rows.filter((row) => row.id && !row.deleted_at).map((row) => row.id)),
    [rows],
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
      const result = await bulkDeleteFaSrInventories("gold-ac", ids, force);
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

  const openEdit = (row: FaSrGoldAcInventory) => {
    setViewRow(null);
    setEditingId(row.id);
    setDraft({
      sort_order: row.sort_order,
      register_date: row.register_date ?? "",
      item_code: row.item_code ?? "",
      item_group: row.item_group ?? "",
      item_type: row.item_type ?? "",
      item_category: row.item_category ?? "",
      item_name: row.item_name ?? "",
      density: row.density ?? "",
      density_prefix: row.density_prefix ?? "",
      original_k: row.original_k ?? null,
      original_p: row.original_p ?? null,
      original_y: row.original_y ?? null,
      gold_price: row.gold_price ?? null,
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
    field: "item_group" | "item_type" | "item_category" | "density",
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
    };
    const ok = editingId
      ? await mutations.updateInventory(editingId, payload)
      : await mutations.createInventory(payload);
    if (ok) {
      closeEditor();
      await refetch();
    }
  };

  const setField = <K extends keyof FaSrGoldAcInventoryInput>(key: K, value: FaSrGoldAcInventoryInput[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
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
        title={t("faSr.goldAcInventoryTitle")}
        subtitle={t("faSr.goldAcInventoryDesc")}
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
          <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={t("common.search")} />
        </FilterField>
        {!isBranchLocked ? (
          <FilterField label="Branch">
            <Select value={branchId || ALL} onValueChange={(v) => setBranchId(v === ALL ? "" : v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL}>All Branches</SelectItem>
                {branchOptions.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FilterField>
        ) : null}
        <FilterField label="Stock view">
          <Select value={stockView} onValueChange={(v) => setStockView(v as typeof stockView)}>
            <SelectTrigger>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="in_stock">In stock</SelectItem>
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="sold_out">Sold out</SelectItem>
              <SelectItem value="transferred">Transferred</SelectItem>
            </SelectContent>
          </Select>
        </FilterField>
      </FilterBar>

      <div className="overflow-x-auto rounded-xl border border-border/80">
        <Table className="min-w-[96rem] border-separate border-spacing-0">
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
                "Item Group",
                "Item Type",
                "Item Category",
                "Item Name",
                "Density",
                "Density Prefix",
              ].map((h) => (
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
                <TableCell colSpan={24} className="py-16 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  {t("common.loading")}
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={24} className="py-16 text-center text-muted-foreground">
                  {t("common.noData")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => {
                const busy = mutations.loading || io.busy;
                const zeroClosing = row.closing_qty != null && Number(row.closing_qty) <= 0;
                const deleted = !!row.deleted_at;
                const selected = !!row.id && selectedIds.has(row.id);
                const rowBg = selected ? "bg-blue-50/70 dark:bg-blue-500/10" : "";
                const stickyBg = selected ? "bg-blue-50 dark:bg-blue-950" : "";
                return (
                  <TableRow key={row.id} className={cn("group", rowBg)}>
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
                    <TableCell>{row.item_group || "—"}</TableCell>
                    <TableCell>{row.item_type || "—"}</TableCell>
                    <TableCell>{row.item_category || "—"}</TableCell>
                    <TableCell>{row.item_name || "—"}</TableCell>
                    <TableCell>{row.density || "—"}</TableCell>
                    <TableCell>{row.density_prefix || "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.original_k ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.original_p ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.original_y ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.original_gram != null ? Number(row.original_gram).toFixed(2) : "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.gold_price ?? "—"}</TableCell>
                    <TableCell className="tabular-nums">{row.purchase_amount != null ? Number(row.purchase_amount).toFixed(2) : "—"}</TableCell>
                    <TableCell>{row.internal_purchase || "—"}</TableCell>
                    <TableCell>{row.branch_name || "—"}</TableCell>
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
                          disabled={busy || !row.id || Number(row.closing_qty ?? 0) < 1 || deleted}
                          onClick={() => {
                            setTransferRow(row);
                            setDestBranchId("");
                          }}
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
        onExport={() => io.exportInventories("xlsx", { ids: selectedVisible.join(",") })}
        onDelete={() => setBulkDeleteOpen(true)}
      />

      <InventoryBulkDeleteDialog
        open={bulkDeleteOpen}
        onOpenChange={setBulkDeleteOpen}
        ids={selectedVisible}
        busy={bulkBusy}
        canForce={!!authUser?.is_super_admin}
        check={(ids) => fetchFaSrInventoryBulkDeleteCheck("gold-ac", ids)}
        onConfirm={confirmBulkDelete}
      />

      <InventoryDrawer
        open={!!viewRow}
        onClose={() => setViewRow(null)}
        kicker={t("faSr.goldAcInventoryTitle")}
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
        kicker={t("faSr.goldAcInventoryTitle")}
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

      <Dialog open={!!transferRow} onOpenChange={(o) => { if (!o) setTransferRow(null); }}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Transfer AC Gold</DialogTitle>
          </DialogHeader>
          <Label>Destination Branch</Label>
          <Select value={destBranchId} onValueChange={setDestBranchId}>
            <SelectTrigger><SelectValue placeholder="Select" /></SelectTrigger>
            <SelectContent>
              {branchOptions.filter((b) => b.id !== transferRow?.branch_id).map((b) => (
                <SelectItem key={b.id} value={b.id}>{b.label}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setTransferRow(null)}>{t("common.cancel")}</Button>
            <Button
              type="button"
              disabled={!destBranchId || mutations.loading}
              onClick={async () => {
                if (!transferRow) return;
                const ok = await mutations.transferInventory(transferRow.id, { destination_branch_id: destBranchId });
                if (ok) {
                  setTransferRow(null);
                  await refetch();
                }
              }}
            >
              Transfer
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={!!sellRow}
        title="Mark as Sale"
        description="This will set closing quantity to zero for the selected AC Gold row."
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
