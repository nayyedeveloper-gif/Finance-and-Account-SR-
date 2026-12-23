"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  lookupGoldAdjustmentOriginal,
  useFaSrGoldAdjustment,
  useFaSrGoldAdjustmentMutations,
  useInStockItemCodes,
} from "@/modules/fa-sr/hooks";
import {
  type DraftRow,
  adjustmentDetailPath,
  emptyDraft,
  formatNum,
  fromApi,
  parseNum,
  payloadOf,
  withFormulas,
} from "@/modules/fa-sr/components/gold-adjustment-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchableSelect } from "@/components/ui/searchable-select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ArrowLeft, Loader2, Pencil } from "lucide-react";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
import { useInventoryBranchScope } from "@/modules/fa-sr/use-inventory-branch-scope";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

const ADJUSTMENT_LIST_PATH = "/dashboard/fa-sr/adjustment?metal=gold";

function FormulaCell({
  value,
}: {
  value: number | null | undefined;
}) {
  const text = formatNum(value);
  return (
    <div
      className={cn(
        "flex h-9 items-center rounded-md border border-transparent bg-muted/50 px-2 text-right text-sm tabular-nums",
        value != null && value < 0 && "text-destructive",
      )}
      title={trField("Calculated")}
    >
      {text || <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function TextCell({ value }: { value: string | null | undefined }) {
  const text = value?.trim();
  return (
    <div className="flex min-h-9 items-center rounded-md border border-transparent bg-muted/40 px-2 text-sm">
      {text ? text : <span className="text-muted-foreground">—</span>}
    </div>
  );
}

function formatNumericInput(value: string): string {
  const [integer, fraction] = value.replace(/,/g, "").split(".");
  const grouped = integer.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return fraction === undefined ? grouped : `${grouped}.${fraction}`;
}

function DecimalInput({
  value,
  disabled,
  onChange,
}: {
  value: number | null | undefined;
  disabled?: boolean;
  onChange: (n: number | null) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const formattedValue = formatNumericInput(
    value == null || Number.isNaN(Number(value)) ? "" : String(value),
  );

  return (
    <Input
      type="text"
      inputMode="decimal"
      className="h-9 text-right tabular-nums"
      disabled={disabled}
      value={draft ?? formattedValue}
      onFocus={() => setDraft(formattedValue)}
      onChange={(event) => {
        const input = event.target;
        const raw = input.value.replace(/,/g, "");
        if (!/^-?\d*(\.\d*)?$/.test(raw)) return;
        const position = input.selectionStart ?? input.value.length;
        const charactersBeforeCursor = input.value
          .slice(0, position)
          .replace(/,/g, "").length;
        const formatted = formatNumericInput(raw);
        let cursor = 0;
        let characters = 0;
        while (cursor < formatted.length && characters < charactersBeforeCursor) {
          if (formatted[cursor] !== ",") characters++;
          cursor++;
        }
        input.value = formatted;
        setDraft(formatted);
        onChange(parseNum(raw));
        requestAnimationFrame(() => input.setSelectionRange(cursor, cursor));
      }}
      onBlur={() => setDraft(null)}
    />
  );
}

const HEAD = "border-r text-center text-xs uppercase tracking-wide";
const HEAD_CALC = "border-r bg-muted/30 text-center text-xs font-semibold uppercase tracking-wide";

export function GoldAdjustmentSheet({
  id,
  mode,
}: {
  id: string | null;
  mode: "view" | "edit";
}) {
  const t = tStatic;
  const router = useRouter();
  const isNew = !id;
  const editable = mode === "edit" || isNew;

  const { data, initialLoading, error } = useFaSrGoldAdjustment(id);
  const inStockCodes = useInStockItemCodes("gold");
  const { isBranchLocked } = useInventoryBranchScope();
  const {
    createAdjustment,
    updateAdjustment,
    loading: mutating,
  } = useFaSrGoldAdjustmentMutations();

  const [row, setRow] = useState<DraftRow | null>(isNew ? emptyDraft() : null);
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [stockRows, setStockRows] = useState<{ id: string; branch: string }[]>([]);

  useEffect(() => {
    if (isNew) return;
    if (!data) return;
    setRow(fromApi(data));
  }, [data, isNew]);

  // Fetch the live stock rows for the chosen item code — each row is a
  // separate branch stint, and the adjustment binds to one of them.
  useEffect(() => {
    const code = row?.item_code?.trim();
    if (!code) {
      setStockRows([]);
      return;
    }
    let live = true;
    void lookupGoldAdjustmentOriginal(code).then((found) => {
      if (live) setStockRows(found?.rows ?? []);
    });
    return () => {
      live = false;
    };
  }, [row?.item_code]);

  const busy = mutating || lookingUp || saving;

  const itemCodeOptions = useMemo(() => {
    const selected = row?.item_code?.trim() || "";
    const codes = [...inStockCodes].sort((a, b) => a.localeCompare(b));
    if (selected && !inStockCodes.has(selected)) codes.unshift(selected);
    return [
      { value: "", label: t("faSr.selectItemCodePh"), searchKeywords: "clear none blank" },
      ...codes.map((code) => ({
        value: code,
        label: code,
        searchKeywords: code,
      })),
    ];
  }, [inStockCodes, row?.item_code]);

  const stockRowOptions = useMemo(() => {
    const opts = stockRows.map((r) => ({
      value: r.id,
      label: r.branch,
      searchKeywords: r.branch,
    }));
    const bound = row?.inventory_id;
    if (bound && !opts.some((o) => o.value === bound)) {
      opts.unshift({
        value: bound,
        label: row?.inventory_branch || "—",
        searchKeywords: row?.inventory_branch ?? "",
      });
    }
    return opts;
  }, [stockRows, row?.inventory_id, row?.inventory_branch]);

  const boundBranch =
    stockRows.find((r) => r.id === row?.inventory_id)?.branch ??
    row?.inventory_branch ??
    null;

  const patch = (partial: Partial<DraftRow>) => {
    setRow((prev) => (prev ? withFormulas({ ...prev, ...partial }) : prev));
  };

  const applyLookup = async (itemCode: string) => {
    if (!row) return;
    const code = itemCode.trim();
    if (!code) {
      patch({
        item_code: null,
        inventory_id: null,
        item_category: null,
        original_kyat: null,
        original_pe: null,
        original_ywe: null,
      });
      return;
    }
    setLookingUp(true);
    try {
      const found = await lookupGoldAdjustmentOriginal(code);
      if (!found) {
        toast.error(t("faSr.itemNotFoundStock", { code, source: t("faSr.goldInventoryTitle") }));
        patch({
          item_code: code,
          inventory_id: null,
          item_category: null,
          original_kyat: null,
          original_pe: null,
          original_ywe: null,
        });
        return;
      }
      patch({
        item_code: found.item_code ?? code,
        inventory_id: found.rows?.length === 1 ? found.rows[0].id : null,
        item_category: found.item_category ?? null,
        original_kyat: found.original_kyat ?? null,
        original_pe: found.original_pe ?? null,
        original_ywe: found.original_ywe ?? null,
      });
    } finally {
      setLookingUp(false);
    }
  };

  const save = async () => {
    if (!row || saving) return;
    if (!row.inventory_id) {
      toast.error(t("faSr.branchRequired"));
      return;
    }
    setSaving(true);
    try {
      const payload = payloadOf(row);
      if (row.id) {
        const saved = await updateAdjustment(row.id, payload);
        if (!saved) return;
        setRow(fromApi(saved));
        toast.success(t("faSr.adjSaved"));
        return;
      }
      const saved = await createAdjustment(payload);
      if (!saved) return;
      toast.success(t("faSr.adjCreated"));
      router.replace(adjustmentDetailPath(saved.id, "edit"));
    } finally {
      setSaving(false);
    }
  };

  const titleCode = row?.item_code?.trim() || "—";
  const heading =
    mode === "view" && !isNew
      ? `View adjustment for "${titleCode}"`
      : `Edit adjustment for "${titleCode}"`;

  if (!isNew && initialLoading && !row) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 h-5 w-5 animate-spin" />
        {t("common.loading")}
      </div>
    );
  }

  if (!isNew && error && !row) {
    return (
      <div className="rounded-xl border border-border/80 bg-card p-8 text-center text-muted-foreground">
        Could not load this adjustment row.
      </div>
    );
  }

  if (!row) return null;

  const weightFields = (
    prefix: "original" | "finish",
  ) => {
    const keys = [`${prefix}_kyat`, `${prefix}_pe`, `${prefix}_ywe`] as const;
    return keys.map((key) => (
      <TableCell key={key} className="border-r p-1.5">
        {editable ? (
          <DecimalInput
            disabled={busy}
            value={row[key]}
            onChange={(n) => patch({ [key]: n })}
          />
        ) : (
          <FormulaCell value={row[key]} />
        )}
      </TableCell>
    ));
  };

  return (
    <div className="space-y-5">
      <Link
        href={ADJUSTMENT_LIST_PATH}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Return to {t("faSr.goldAdjustmentTitle")}
      </Link>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">
            {t("faSr.goldAdjustmentTitle")}
          </p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {heading}
          </h1>
          <p className="text-sm text-muted-foreground">
            Excel-style sheet — Original weight comes from Gold Inventory lookup;
            Adjustment = Repair Finish − Original.
            {editable ? " Edit weights, then Save." : " Read-only view."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {editable ? (
            <Button type="button" disabled={busy} onClick={() => void save()}>
              {saving ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              {t("common.save")}
            </Button>
          ) : row.id ? (
            <Button
              type="button"
              onClick={() => router.push(adjustmentDetailPath(row.id!, "edit"))}
            >
              <Pencil className="mr-1.5 h-4 w-4" />
              {t("common.edit")}
            </Button>
          ) : null}
        </div>
      </div>

      <Table
        className="min-w-[120rem] border-separate border-spacing-0"
        containerClassName="max-h-[calc(100vh-14rem)] rounded-xl border border-border/80 bg-card"
      >
        <TableHeader className="[&_th]:z-[1]">
          <TableRow className="hover:bg-transparent">
            <TableHead className={`min-w-[9rem] ${HEAD}`}>{trField("Adjustment Date")}</TableHead>
            <TableHead className={`min-w-[9rem] ${HEAD}`}>{trField("Repair Invoice")}</TableHead>
            <TableHead className={`min-w-[12rem] ${HEAD}`}>{trField("Item Code")}</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD}`}>{trField("Branch")}</TableHead>
            <TableHead className={`min-w-[9rem] ${HEAD}`}>{trField("Item Category")}</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD}`}>Original ကျပ်</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD}`}>Original ပဲ</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD}`}>Original ရွေး</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD_CALC}`}>{trField("Original Gram")}</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD}`}>Finish ကျပ်</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD}`}>Finish ပဲ</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD}`}>Finish ရွေး</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD_CALC}`}>{trField("Finish Gram")}</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD_CALC}`}>Adjustment ကျပ်</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD_CALC}`}>Adjustment ပဲ</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD_CALC}`}>Adjustment ရွေး</TableHead>
            <TableHead className={`min-w-[7rem] ${HEAD_CALC}`}>{trField("Adjustment Gram")}</TableHead>
            <TableHead className={`min-w-[10rem] ${HEAD}`}>{trField("Remark")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow>
            <TableCell className="border-r p-1.5">
              {editable ? (
                <Input
                  type="date"
                  className="h-9"
                  disabled={busy}
                  value={row.adjustment_date ?? ""}
                  onChange={(e) =>
                    patch({ adjustment_date: e.target.value || null })
                  }
                />
              ) : (
                <TextCell value={row.adjustment_date} />
              )}
            </TableCell>
            <TableCell className="border-r p-1.5">
              {editable ? (
                <Input
                  className="h-9"
                  disabled={busy}
                  value={row.repair_invoice ?? ""}
                  onChange={(e) =>
                    patch({ repair_invoice: e.target.value || null })
                  }
                />
              ) : (
                <TextCell value={row.repair_invoice} />
              )}
            </TableCell>
            <TableCell className="min-w-[12rem] border-r p-1.5">
              {editable ? (
                <SearchableSelect
                  value={row.item_code ?? ""}
                  disabled={busy}
                  placeholder={t("faSr.selectItemCodePh")}
                  searchPlaceholder="Search item code…"
                  options={itemCodeOptions}
                  triggerClassName="h-9 font-medium"
                  onChange={(code) => void applyLookup(code)}
                />
              ) : (
                <TextCell value={row.item_code} />
              )}
            </TableCell>
            <TableCell className="min-w-[7rem] border-r p-1.5">
              {editable ? (
                <SearchableSelect
                  value={row.inventory_id ?? ""}
                  disabled={
                    busy ||
                    !row.item_code ||
                    (isBranchLocked && stockRowOptions.length <= 1)
                  }
                  placeholder={trField("Select branch")}
                  searchPlaceholder="Search branch…"
                  options={stockRowOptions}
                  triggerClassName="h-9"
                  onChange={(v) => patch({ inventory_id: v || null })}
                />
              ) : (
                <TextCell value={boundBranch} />
              )}
            </TableCell>
            <TableCell className="border-r p-1.5">
              <TextCell value={row.item_category} />
            </TableCell>
            {weightFields("original")}
            <TableCell className="border-r p-1.5">
              <FormulaCell value={row.original_gram} />
            </TableCell>
            {weightFields("finish")}
            <TableCell className="border-r p-1.5">
              <FormulaCell value={row.finish_gram} />
            </TableCell>
            <TableCell className="border-r p-1.5">
              <FormulaCell value={row.adj_kyat} />
            </TableCell>
            <TableCell className="border-r p-1.5">
              <FormulaCell value={row.adj_pe} />
            </TableCell>
            <TableCell className="border-r p-1.5">
              <FormulaCell value={row.adj_ywe} />
            </TableCell>
            <TableCell className="border-r p-1.5">
              <FormulaCell value={row.adj_gram} />
            </TableCell>
            <TableCell className="border-r p-1.5">
              {editable ? (
                <Input
                  className="h-9"
                  disabled={busy}
                  value={row.remark ?? ""}
                  onChange={(e) => patch({ remark: e.target.value || null })}
                />
              ) : (
                <TextCell value={row.remark} />
              )}
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </div>
  );
}
