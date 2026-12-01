"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  lookupDiamondInventoryItem,
  useFaSrBranches,
  useFaSrDiamondInventories,
  useFaSrDiamondInventoryImportExport,
  useFaSrDiamondInventoryMutations,
  useFaSrGiaPrices,
  useFaSrItemMasters,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrDiamondInventory,
  FaSrDiamondInventoryInput,
  FaSrGiaPrice,
} from "@/modules/fa-sr/types";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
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
import { Eye, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ALL_BRANCHES = "__all__";

type DraftRow = FaSrDiamondInventoryInput & {
  id?: string;
  clientKey: string;
  gia_price?: number | null;
  ready_to_sale_price?: number | null;
  closing_qty?: number | null;
  closing_amount?: number | null;
};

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
  const w = row.opening_qty;
  const x = row.purchase_qty;
  const z = row.out_qty;
  const closing =
    w == null && x == null && z == null
      ? null
      : Number(w ?? 0) + Number(x ?? 0) - Number(z ?? 0);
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
  return withFormulas({
    clientKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    sort_order: sortOrder,
    register_date: null,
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
    opening_qty: null,
    purchase_qty: null,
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
      opening_qty: row.opening_qty ?? null,
      purchase_qty: row.purchase_qty ?? null,
      out_of_date: row.out_of_date ?? null,
      out_qty: row.out_qty ?? null,
      out_type: row.out_type ?? null,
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
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 4 });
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
    opening_qty: row.opening_qty,
    purchase_qty: row.purchase_qty,
    out_of_date: row.out_of_date || null,
    out_qty: row.out_qty,
    out_type: row.out_type || null,
  };
}

const ACTIONS_COL_W = "w-[9.5rem] min-w-[9.5rem] max-w-[9.5rem]";
const ACTIONS_STICKY_HEAD =
  "sticky right-0 z-[30] border-l !bg-muted text-center text-xs uppercase tracking-wide " +
  ACTIONS_COL_W;
const ACTIONS_STICKY_CELL =
  "sticky right-0 z-[20] border-l !bg-card p-1.5 group-hover:!bg-muted hover:!bg-muted " +
  ACTIONS_COL_W;

function FieldLabel({ children }: { children: ReactNode }) {
  return (
    <Label className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
      {children}
    </Label>
  );
}

function displayText(value: string | null | undefined): string {
  const v = value?.trim();
  return v ? v : "—";
}

function ReadonlyText({ value }: { value: string | null | undefined }) {
  return (
    <div className="flex h-9 items-center rounded-md border border-transparent bg-muted/40 px-2 text-sm">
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
        "flex h-9 items-center justify-end rounded-md border border-transparent bg-muted/40 px-2 text-sm tabular-nums",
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

type TextKey =
  | "item_group"
  | "item_type"
  | "item_category"
  | "item_name"
  | "density"
  | "density_prefix"
  | "production_type"
  | "smith_name"
  | "every_long_string_ring"
  | "internal_purchase"
  | "out_type";

type NumKey =
  | "diamond_qty"
  | "gem_qty"
  | "diamond_carat"
  | "gem_carat"
  | "total_gram"
  | "original_price"
  | "adjustment"
  | "opening_qty"
  | "purchase_qty"
  | "out_qty";

const COL_COUNT = 30;

export function DiamondInventoryWorkbench() {
  const { t } = useI18n();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [branchKey, setBranchKey] = useState(ALL_BRANCHES);
  const [rows, setRows] = useState<DraftRow[]>([]);
  const [lookingUp, setLookingUp] = useState<string | null>(null);
  const [viewRow, setViewRow] = useState<DraftRow | null>(null);
  const [editRow, setEditRow] = useState<DraftRow | null>(null);
  const [editSaving, setEditSaving] = useState(false);
  const hydrated = useRef(false);

  const activeBranch = branchKey === ALL_BRANCHES ? "" : branchKey;
  const { data, loading, initialLoading, refetch } = useFaSrDiamondInventories({
    search,
    branch: activeBranch,
  });
  const { data: itemMasters } = useFaSrItemMasters();
  const { data: giaPrices } = useFaSrGiaPrices();
  const { data: masterBranches } = useFaSrBranches({ active: "yes" });
  const {
    createInventory,
    updateInventory,
    deleteInventory,
    loading: mutating,
  } = useFaSrDiamondInventoryMutations();
  const {
    downloadTemplate,
    exportInventories,
    importInventories,
    busy: ioBusy,
  } = useFaSrDiamondInventoryImportExport();

  useEffect(() => {
    if (!data) return;
    setRows(data.map((row) => fromApi(row, giaPrices ?? undefined)));
    hydrated.current = true;
  }, [data]);

  useEffect(() => {
    if (!giaPrices) return;
    setRows((prev) => prev.map((row) => withFormulas(row, giaPrices)));
  }, [giaPrices]);

  const busy = mutating || !!lookingUp || ioBusy || editSaving;

  const openEdit = (row: DraftRow) => {
    setViewRow(null);
    setEditRow(withFormulas({ ...row }, giaPrices ?? undefined));
  };

  const patchEdit = (patch: Partial<DraftRow>) => {
    setEditRow((prev) =>
      prev ? withFormulas({ ...prev, ...patch }, giaPrices ?? undefined) : prev,
    );
  };

  const applyEditLookup = async (itemCode: string) => {
    if (!editRow) return;
    const next = await applyLookup(editRow, itemCode);
    setEditRow(withFormulas(next, giaPrices ?? undefined));
  };

  const branchOptions = useMemo(() => {
    const fromMaster = (masterBranches ?? []).map((b) => b.name.trim()).filter(Boolean);
    const fromRows = rows
      .map((r) => r.internal_purchase?.trim())
      .filter((v): v is string => !!v);
    return Array.from(new Set([...fromMaster, ...fromRows])).sort((a, b) =>
      a.localeCompare(b),
    );
  }, [masterBranches, rows]);

  const branchSelectOptions = useMemo(
    () => [
      { value: "", label: "Select branch…", searchKeywords: "clear none blank" },
      ...branchOptions.map((name) => ({
        value: name,
        label: name,
        searchKeywords: name,
      })),
    ],
    [branchOptions],
  );

  const nextSort = useMemo(
    () => (rows.length ? Math.max(...rows.map((r) => r.sort_order || 0)) + 10 : 10),
    [rows],
  );

  const itemCodeOptions = useMemo(() => {
    const masters = itemMasters ?? [];
    const options = [
      { value: "", label: "Select item code…", searchKeywords: "clear none blank" },
      ...masters.map((item) => ({
        value: item.item_code,
        label: item.item_name?.trim()
          ? `${item.item_code} — ${item.item_name}`
          : item.item_code,
        searchKeywords: [
          item.item_code,
          item.item_name,
          item.item_category,
          item.item_group,
          item.item_type,
        ]
          .filter(Boolean)
          .join(" "),
      })),
    ];
    const usedCodes = new Set(masters.map((m) => m.item_code));
    for (const row of rows) {
      const code = row.item_code?.trim();
      if (code && !usedCodes.has(code)) {
        options.splice(1, 0, {
          value: code,
          label: `${code} (not in Item Master)`,
          searchKeywords: code,
        });
        usedCodes.add(code);
      }
    }
    return options;
  }, [itemMasters, rows]);

  const patchRow = (clientKey: string, patch: Partial<DraftRow>) => {
    setRows((prev) =>
      prev.map((row) =>
        row.clientKey === clientKey
          ? withFormulas({ ...row, ...patch }, giaPrices ?? undefined)
          : row,
      ),
    );
  };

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
        },
        giaPrices ?? undefined,
      );
      setRows((prev) => prev.map((r) => (r.clientKey === row.clientKey ? cleared : r)));
      return cleared;
    }

    setLookingUp(row.clientKey);
    try {
      const found = await lookupDiamondInventoryItem(code);
      if (!found) {
        toast.error(`Lookup failed for "${code}"`);
        const missing = withFormulas({ ...row, item_code: code }, giaPrices ?? undefined);
        setRows((prev) => prev.map((r) => (r.clientKey === row.clientKey ? missing : r)));
        return missing;
      }

      if (!found.found_in_item_master) {
        toast.error(`Item code "${code}" not found in Item Master`);
        const partial = withFormulas(
          {
            ...row,
            item_code: code,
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
            gia_price: found.gia_price ?? null,
          },
          giaPrices ?? undefined,
        );
        setRows((prev) => prev.map((r) => (r.clientKey === row.clientKey ? partial : r)));
        return partial;
      }

      const filled = withFormulas(
        {
          ...row,
          item_code: found.item_code,
          item_group: found.item_group ?? null,
          item_type: found.item_type ?? null,
          item_category: found.item_category ?? null,
          item_name: found.item_name ?? null,
          density: found.density ?? null,
          density_prefix: found.density_prefix ?? null,
          production_type: found.production_type ?? null,
          smith_name: found.smith_name ?? null,
          every_long_string_ring: found.every_long_string_ring ?? null,
          diamond_qty: found.diamond_qty ?? null,
          gem_qty: found.gem_qty ?? null,
          diamond_carat: found.diamond_carat ?? null,
          gem_carat: found.gem_carat ?? null,
          total_gram: found.total_gram ?? null,
          original_price: found.original_price ?? null,
          gia_price: found.gia_price ?? null,
        },
        giaPrices ?? undefined,
      );
      setRows((prev) => prev.map((r) => (r.clientKey === row.clientKey ? filled : r)));
      return filled;
    } finally {
      setLookingUp(null);
    }
  };

  const saveRow = async (row: DraftRow): Promise<boolean> => {
    const payload = payloadOf(row);
    if (row.id) {
      const saved = await updateInventory(row.id, payload);
      if (saved) {
        setRows((prev) =>
          prev.map((r) =>
            r.clientKey === row.clientKey ? fromApi(saved, giaPrices ?? undefined) : r,
          ),
        );
        return true;
      }
      return false;
    }
    const saved = await createInventory(payload);
    if (saved) {
      setRows((prev) =>
        prev.map((r) =>
          r.clientKey === row.clientKey ? fromApi(saved, giaPrices ?? undefined) : r,
        ),
      );
      return true;
    }
    return false;
  };

  const saveEditDialog = async () => {
    if (!editRow) return;
    setEditSaving(true);
    try {
      const ok = await saveRow(editRow);
      if (ok) setEditRow(null);
    } finally {
      setEditSaving(false);
    }
  };

  const addRow = async () => {
    const draft = emptyDraft(nextSort);
    setRows((prev) => [...prev, draft]);
    const saved = await createInventory(payloadOf(draft));
    if (saved) {
      setRows((prev) =>
        prev.map((r) =>
          r.clientKey === draft.clientKey ? fromApi(saved, giaPrices ?? undefined) : r,
        ),
      );
    } else {
      setRows((prev) => prev.filter((r) => r.clientKey !== draft.clientKey));
    }
  };

  const removeRow = async (row: DraftRow) => {
    if (row.id) {
      const ok = await deleteInventory(row.id);
      if (!ok) return;
    }
    setRows((prev) => prev.filter((r) => r.clientKey !== row.clientKey));
  };

  const saveText = (row: DraftRow, key: TextKey, value: string) => {
    const next = withFormulas({ ...row, [key]: value || null }, giaPrices ?? undefined);
    patchRow(row.clientKey, { [key]: value || null });
    void saveRow(next);
  };

  const saveNum = (row: DraftRow, key: NumKey, raw: string) => {
    const next = withFormulas({ ...row, [key]: parseNum(raw) }, giaPrices ?? undefined);
    patchRow(row.clientKey, { [key]: parseNum(raw) });
    void saveRow(next);
  };

  const head = (label: string, className?: string) => (
    <TableHead
      className={cn(
        "min-w-[7rem] border-r text-center text-[11px] uppercase tracking-wide",
        className,
      )}
    >
      {label}
    </TableHead>
  );

  const onImportFile = async (file: File) => {
    const result = await importInventories(file);
    if (result) await refetch();
  };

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
                activeBranch ? { branch: activeBranch } : {},
              )
            }
          />
          <Button onClick={() => void addRow()} disabled={busy}>
            <Plus className="mr-1 h-4 w-4" />
            {t("common.add")}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_16rem]">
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
                {branchOptions.map((branch) => (
                  <SelectItem key={branch} value={branch}>
                    {branch}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      </div>

      <Table
        className="min-w-[110rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-22rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader className="[&_th:not(:last-child)]:z-[1]">
          <TableRow className="hover:bg-transparent">
            {head("Register Date")}
            {head("Goldsmith Date")}
            {head("Item Code", "min-w-[12rem]")}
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
            {head("GIA Price", "bg-muted/40")}
            {head("Adjustment")}
            {head("Ready to Sale Price", "bg-muted/40 min-w-[8.5rem]")}
            {head("Internal Purchase")}
            {head("Opening Qty")}
            {head("Purchase Qty")}
            {head("Out Of Date")}
            {head("Out Qty")}
            {head("Out Type")}
            {head("Closing Qty", "bg-muted/40")}
            {head("Closing Amount", "bg-muted/40")}
            <TableHead className={ACTIONS_STICKY_HEAD}>{t("common.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {initialLoading && !hydrated.current ? (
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
            rows.map((row) => (
              <TableRow key={row.clientKey} className="group">
                <TableCell className="border-r p-1.5">
                  <Input
                    type="date"
                    className="h-9"
                    value={row.register_date ?? ""}
                    disabled={busy}
                    onChange={(e) =>
                      patchRow(row.clientKey, { register_date: e.target.value || null })
                    }
                    onBlur={(e) => {
                      const next = withFormulas(
                        { ...row, register_date: e.target.value || null },
                        giaPrices ?? undefined,
                      );
                      void saveRow(next);
                    }}
                  />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <Input
                    type="date"
                    className="h-9"
                    value={row.goldsmith_date ?? ""}
                    disabled={busy}
                    onChange={(e) =>
                      patchRow(row.clientKey, { goldsmith_date: e.target.value || null })
                    }
                    onBlur={(e) => {
                      const next = withFormulas(
                        { ...row, goldsmith_date: e.target.value || null },
                        giaPrices ?? undefined,
                      );
                      void saveRow(next);
                    }}
                  />
                </TableCell>
                <TableCell className="min-w-[12rem] border-r p-1.5">
                  <SearchableSelect
                    value={row.item_code ?? ""}
                    disabled={busy}
                    placeholder="Select item code…"
                    searchPlaceholder="Search item code / name…"
                    options={itemCodeOptions}
                    triggerClassName="h-9 font-medium"
                    onChange={(code) => {
                      void (async () => {
                        const next = await applyLookup(
                          { ...row, item_code: code || null },
                          code,
                        );
                        await saveRow(next);
                      })();
                    }}
                  />
                  {lookingUp === row.clientKey ? (
                    <p className="mt-1 flex items-center gap-1 text-[10px] text-muted-foreground">
                      <Loader2 className="h-3 w-3 animate-spin" />
                      Lookup…
                    </p>
                  ) : null}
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
                  <TableCell key={key} className="border-r p-1.5">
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
                  <TableCell key={key} className="border-r p-1.5">
                    <ReadonlyNum value={row[key]} />
                  </TableCell>
                ))}

                <TableCell className="border-r p-1.5">
                  <Input
                    className="h-9 text-right tabular-nums"
                    inputMode="decimal"
                    disabled={busy}
                    value={
                      row.original_price == null || Number.isNaN(Number(row.original_price))
                        ? ""
                        : String(row.original_price)
                    }
                    onChange={(e) =>
                      patchRow(row.clientKey, { original_price: parseNum(e.target.value) })
                    }
                    onBlur={(e) => saveNum(row, "original_price", e.target.value)}
                  />
                </TableCell>
                <TableCell className="border-r bg-muted/20 p-1.5">
                  <ReadonlyNum value={row.gia_price} money />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <Input
                    className="h-9 text-right tabular-nums"
                    inputMode="decimal"
                    disabled={busy}
                    value={
                      row.adjustment == null || Number.isNaN(Number(row.adjustment))
                        ? ""
                        : String(row.adjustment)
                    }
                    onChange={(e) =>
                      patchRow(row.clientKey, { adjustment: parseNum(e.target.value) })
                    }
                    onBlur={(e) => saveNum(row, "adjustment", e.target.value)}
                  />
                </TableCell>
                <TableCell className="border-r bg-muted/20 p-1.5">
                  <ReadonlyNum value={row.ready_to_sale_price} money />
                </TableCell>
                <TableCell className="min-w-[10rem] border-r p-1.5">
                  <SearchableSelect
                    value={row.internal_purchase ?? ""}
                    disabled={busy}
                    placeholder="Select branch…"
                    searchPlaceholder="Search branch…"
                    options={branchSelectOptions}
                    triggerClassName="h-9"
                    onChange={(value) => {
                      const next = withFormulas(
                        { ...row, internal_purchase: value || null },
                        giaPrices ?? undefined,
                      );
                      patchRow(row.clientKey, { internal_purchase: value || null });
                      void saveRow(next);
                    }}
                  />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <Input
                    className="h-9 text-right tabular-nums"
                    inputMode="decimal"
                    disabled={busy}
                    value={
                      row.opening_qty == null || Number.isNaN(Number(row.opening_qty))
                        ? ""
                        : String(row.opening_qty)
                    }
                    onChange={(e) =>
                      patchRow(row.clientKey, { opening_qty: parseNum(e.target.value) })
                    }
                    onBlur={(e) => saveNum(row, "opening_qty", e.target.value)}
                  />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <Input
                    className="h-9 text-right tabular-nums"
                    inputMode="decimal"
                    disabled={busy}
                    value={
                      row.purchase_qty == null || Number.isNaN(Number(row.purchase_qty))
                        ? ""
                        : String(row.purchase_qty)
                    }
                    onChange={(e) =>
                      patchRow(row.clientKey, { purchase_qty: parseNum(e.target.value) })
                    }
                    onBlur={(e) => saveNum(row, "purchase_qty", e.target.value)}
                  />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <Input
                    type="date"
                    className="h-9"
                    value={row.out_of_date ?? ""}
                    disabled={busy}
                    onChange={(e) =>
                      patchRow(row.clientKey, { out_of_date: e.target.value || null })
                    }
                    onBlur={(e) => {
                      const next = withFormulas(
                        { ...row, out_of_date: e.target.value || null },
                        giaPrices ?? undefined,
                      );
                      void saveRow(next);
                    }}
                  />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <Input
                    className="h-9 text-right tabular-nums"
                    inputMode="decimal"
                    disabled={busy}
                    value={
                      row.out_qty == null || Number.isNaN(Number(row.out_qty))
                        ? ""
                        : String(row.out_qty)
                    }
                    onChange={(e) =>
                      patchRow(row.clientKey, { out_qty: parseNum(e.target.value) })
                    }
                    onBlur={(e) => saveNum(row, "out_qty", e.target.value)}
                  />
                </TableCell>
                <TableCell className="border-r p-1.5">
                  <Input
                    className="h-9"
                    disabled={busy}
                    value={row.out_type ?? ""}
                    onChange={(e) => patchRow(row.clientKey, { out_type: e.target.value })}
                    onBlur={(e) => saveText(row, "out_type", e.target.value)}
                  />
                </TableCell>
                <TableCell className="border-r bg-muted/20 p-1.5">
                  <ReadonlyNum value={row.closing_qty} />
                </TableCell>
                <TableCell className="border-r bg-muted/20 p-1.5">
                  <ReadonlyNum value={row.closing_amount} money />
                </TableCell>
                <TableCell className={ACTIONS_STICKY_CELL}>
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
                      className="h-8 w-8 text-destructive"
                      disabled={busy}
                      onClick={() => void removeRow(row)}
                      title={t("common.delete")}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>

      <Dialog open={!!viewRow} onOpenChange={(open) => !open && setViewRow(null)}>
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {viewRow?.item_code?.trim() || t("faSr.diamondInventoryTitle")}
            </DialogTitle>
            <DialogDescription>{t("faSr.diamondInventoryDesc")}</DialogDescription>
          </DialogHeader>
          {viewRow ? (
            <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3">
              <ViewField label="Register Date" value={viewRow.register_date} />
              <ViewField label="Goldsmith Date" value={viewRow.goldsmith_date} />
              <ViewField label="Item Code" value={viewRow.item_code} />
              <ViewField label="Item Group" value={viewRow.item_group} />
              <ViewField label="Item Type" value={viewRow.item_type} />
              <ViewField label="Item Category" value={viewRow.item_category} />
              <ViewField label="Item Name" value={viewRow.item_name} />
              <ViewField label="Density" value={viewRow.density} />
              <ViewField label="Density Prefix" value={viewRow.density_prefix} />
              <ViewField label="Production Type" value={viewRow.production_type} />
              <ViewField label="Smith Name" value={viewRow.smith_name} />
              <ViewField label="Every long string/ring" value={viewRow.every_long_string_ring} />
              <ViewField label="Diamond Qty" value={viewRow.diamond_qty} />
              <ViewField label="Gem Qty" value={viewRow.gem_qty} />
              <ViewField label="Diamond Carat" value={viewRow.diamond_carat} />
              <ViewField label="Gem Carat" value={viewRow.gem_carat} />
              <ViewField label="Total Gram" value={viewRow.total_gram} />
              <ViewField label="Original Price" value={viewRow.original_price} money />
              <ViewField label="GIA Price (S)" value={viewRow.gia_price} money />
              <ViewField label="Adjustment" value={viewRow.adjustment} money />
              <ViewField label="Ready to Sale (U)" value={viewRow.ready_to_sale_price} money />
              <ViewField label="Internal Purchase" value={viewRow.internal_purchase} />
              <ViewField label="Opening Qty" value={viewRow.opening_qty} />
              <ViewField label="Purchase Qty" value={viewRow.purchase_qty} />
              <ViewField label="Out Of Date" value={viewRow.out_of_date} />
              <ViewField label="Out Qty" value={viewRow.out_qty} />
              <ViewField label="Out Type" value={viewRow.out_type} />
              <ViewField label="Closing Qty (AB)" value={viewRow.closing_qty} />
              <ViewField label="Closing Amount (AC)" value={viewRow.closing_amount} money />
            </div>
          ) : null}
          <DialogFooter>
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
        <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {t("common.edit")}{" "}
              {editRow?.item_code?.trim() || t("faSr.diamondInventoryTitle")}
            </DialogTitle>
            <DialogDescription>{t("faSr.diamondInventoryEditDesc")}</DialogDescription>
          </DialogHeader>

          {editRow ? (
            <div className="space-y-5">
              <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                <div className="space-y-1.5">
                  <FieldLabel>Register Date</FieldLabel>
                  <Input
                    type="date"
                    value={editRow.register_date ?? ""}
                    disabled={editSaving}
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
                    disabled={editSaving}
                    onChange={(e) =>
                      patchEdit({ goldsmith_date: e.target.value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Item Code</FieldLabel>
                  <SearchableSelect
                    value={editRow.item_code ?? ""}
                    disabled={editSaving || lookingUp === editRow.clientKey}
                    placeholder="Select item code…"
                    searchPlaceholder="Search item code / name…"
                    options={itemCodeOptions}
                    onChange={(code) => void applyEditLookup(code)}
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Internal Purchase</FieldLabel>
                  <SearchableSelect
                    value={editRow.internal_purchase ?? ""}
                    disabled={editSaving}
                    placeholder="Select branch…"
                    searchPlaceholder="Search branch…"
                    options={branchSelectOptions}
                    onChange={(value) =>
                      patchEdit({ internal_purchase: value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Original Price</FieldLabel>
                  <Input
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    disabled={editSaving}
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
                  <Input
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    disabled={editSaving}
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
                <div className="space-y-1.5">
                  <FieldLabel>Opening Qty</FieldLabel>
                  <Input
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    disabled={editSaving}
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
                  <FieldLabel>Purchase Qty</FieldLabel>
                  <Input
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    disabled={editSaving}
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
                <div className="space-y-1.5">
                  <FieldLabel>Out Of Date</FieldLabel>
                  <Input
                    type="date"
                    value={editRow.out_of_date ?? ""}
                    disabled={editSaving}
                    onChange={(e) =>
                      patchEdit({ out_of_date: e.target.value || null })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Out Qty</FieldLabel>
                  <Input
                    className="text-right tabular-nums"
                    inputMode="decimal"
                    disabled={editSaving}
                    value={
                      editRow.out_qty == null || Number.isNaN(Number(editRow.out_qty))
                        ? ""
                        : String(editRow.out_qty)
                    }
                    onChange={(e) => patchEdit({ out_qty: parseNum(e.target.value) })}
                  />
                </div>
                <div className="space-y-1.5">
                  <FieldLabel>Out Type</FieldLabel>
                  <Input
                    disabled={editSaving}
                    value={editRow.out_type ?? ""}
                    onChange={(e) => patchEdit({ out_type: e.target.value || null })}
                  />
                </div>
              </div>

              <div className="rounded-lg border border-border/70 bg-muted/20 p-3">
                <p className="mb-3 text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  Auto-filled / calculated
                </p>
                <div className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">
                  <ViewField label="Item Name" value={editRow.item_name} />
                  <ViewField label="Item Category" value={editRow.item_category} />
                  <ViewField label="Smith Name" value={editRow.smith_name} />
                  <ViewField label="Total Gram" value={editRow.total_gram} />
                  <ViewField label="GIA Price" value={editRow.gia_price} money />
                  <ViewField label="Ready to Sale" value={editRow.ready_to_sale_price} money />
                  <ViewField label="Closing Qty" value={editRow.closing_qty} />
                  <ViewField label="Closing Amount" value={editRow.closing_amount} money />
                </div>
              </div>
            </div>
          ) : null}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={editSaving}
              onClick={() => setEditRow(null)}
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              disabled={editSaving || !editRow}
              onClick={() => void saveEditDialog()}
            >
              {editSaving ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : null}
              {t("common.save")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
