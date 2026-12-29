"use client";

import { useMemo, useState, useEffect } from "react";
import {
  useFaSrDensities,
  useFaSrItemCategories,
  useFaSrItemGroups,
  useFaSrItemMasterImportExport,
  useFaSrItemMasterMutations,
  useFaSrItemMasters,
  useFaSrItemTypes,
  useFaSrProductionTypes,
  useFaSrSmithNames,
} from "@/modules/fa-sr/hooks";
import type { FaSrItemMaster, FaSrItemMasterInput } from "@/modules/fa-sr/types";
import { densitySelectOptions } from "@/modules/fa-sr/density-options";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DecimalTextInput } from "@/modules/fa-sr/components/decimal-input";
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
import { TruncatedText } from "@/components/ui/truncated-text";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, Plus } from "lucide-react";
import { trField, tStatic } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

type DialogMode = "create" | "edit" | "view";

type FormState = {
  item_code: string;
  item_group: string;
  item_type: string;
  item_category: string;
  item_name: string;
  density: string;
  density_prefix: string;
  production_type: string;
  smith_name: string;
  every_long_string_ring: string;
  dia_qty: string;
  gems_qty: string;
  diamond_carat: string;
  gems_carat: string;
  total_gram: string;
  original_price: string;
  ready_to_sale_price: string;
};

const emptyForm = (): FormState => ({
  item_code: "",
  item_group: "",
  item_type: "",
  item_category: "",
  item_name: "",
  density: "",
  density_prefix: "",
  production_type: "",
  smith_name: "",
  every_long_string_ring: "",
  dia_qty: "",
  gems_qty: "",
  diamond_carat: "",
  gems_carat: "",
  total_gram: "",
  original_price: "",
  ready_to_sale_price: "",
});

function fromRow(row: FaSrItemMaster): FormState {
  const num = (v: number | null | undefined) =>
    v == null || Number.isNaN(Number(v)) ? "" : String(v);
  return {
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
    dia_qty: num(row.dia_qty),
    gems_qty: num(row.gems_qty),
    diamond_carat: num(row.diamond_carat),
    gems_carat: num(row.gems_carat),
    total_gram: num(row.total_gram),
    original_price: num(row.original_price),
    ready_to_sale_price: num(row.ready_to_sale_price),
  };
}

function parseOptionalNum(raw: string): number | null {
  const v = raw.trim().replace(/,/g, "");
  if (v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function toPayload(form: FormState): FaSrItemMasterInput {
  const text = (v: string) => {
    const t = v.trim();
    return t === "" ? null : t;
  };
  return {
    item_code: form.item_code.trim(),
    item_group: text(form.item_group),
    item_type: text(form.item_type),
    item_category: text(form.item_category),
    item_name: text(form.item_name),
    density: text(form.density),
    density_prefix: text(form.density_prefix),
    production_type: text(form.production_type),
    smith_name: text(form.smith_name),
    every_long_string_ring: text(form.every_long_string_ring),
    dia_qty: parseOptionalNum(form.dia_qty),
    gems_qty: parseOptionalNum(form.gems_qty),
    diamond_carat: parseOptionalNum(form.diamond_carat),
    gems_carat: parseOptionalNum(form.gems_carat),
    total_gram: parseOptionalNum(form.total_gram),
    original_price: parseOptionalNum(form.original_price),
    ready_to_sale_price: parseOptionalNum(form.ready_to_sale_price),
  };
}

function formatNum(value: number | null | undefined, money = false): string {
  if (value == null || Number.isNaN(Number(value))) return "—";
  if (money) {
    return Number(value).toLocaleString("en-US", {
      minimumFractionDigits: 0,
      maximumFractionDigits: 2,
    });
  }
  return Number(value).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

function nameOptions(
  rows: Array<{ name: string }> | null | undefined,
  current: string,
) {
  const names = (rows ?? []).map((r) => r.name).filter(Boolean);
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

export function ItemMasterWorkbench() {
  const t = tStatic;
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<DialogMode>("create");
  const [editing, setEditing] = useState<FaSrItemMaster | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FaSrItemMaster | null>(null);

  const { data, loading, initialLoading, refetch } = useFaSrItemMasters({ search });
  const {
    createItemMaster,
    updateItemMaster,
    deleteItemMaster,
    loading: mutating,
  } = useFaSrItemMasterMutations();
  const {
    downloadTemplate,
    exportItemMasters,
    importItemMasters,
    busy: ioBusy,
  } = useFaSrItemMasterImportExport();

  const { data: groups } = useFaSrItemGroups();
  const { data: types } = useFaSrItemTypes();
  const { data: categories } = useFaSrItemCategories();
  const { data: densities } = useFaSrDensities();
  const { data: productionTypes } = useFaSrProductionTypes();
  const { data: smiths } = useFaSrSmithNames();

  const rows = useMemo(() => data ?? [], [data]);
  const busy = mutating || ioBusy;
  const readOnly = dialogMode === "view";

  const subject = editing?.item_code ?? t("nav.faSrItemMaster");
  const title =
    dialogMode === "view"
      ? `${t("common.view")} ${subject}`
      : dialogMode === "edit"
        ? `${t("common.edit")} ${subject}`
        : `${t("common.add")} ${t("nav.faSrItemMaster")}`;

  const setField = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const openWith = (mode: DialogMode, row: FaSrItemMaster | null) => {
    setDialogMode(mode);
    setEditing(row);
    setForm(row ? fromRow(row) : emptyForm());
    setCodeError(null);
    setDialogOpen(true);
  };

  const validate = (): boolean => {
    const code = form.item_code.trim();
    if (!code) {
      setCodeError(t("faSr.vRequired", { field: "Item Code" }));
      return false;
    }
    if (code.length > 120) {
      setCodeError(t("faSr.vMaxLength", { field: "Item Code", max: 120 }));
      return false;
    }
    if (rows.some((r) => r.id !== editing?.id && r.item_code.trim() === code)) {
      setCodeError(t("faSr.vItemMasterDuplicate", { value: code }));
      return false;
    }
    setCodeError(null);
    return true;
  };

  const save = async () => {
    if (!validate()) return;
    const payload = toPayload(form);
    const saved = editing
      ? await updateItemMaster(editing.id, payload)
      : await createItemMaster(payload);
    if (saved) {
      setDialogOpen(false);
      await refetch();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await deleteItemMaster(deleteTarget.id);
    if (ok) {
      setDeleteTarget(null);
      await refetch();
    }
  };

  const onImportFile = async (file: File) => {
    const result = await importItemMasters(file);
    if (result) await refetch();
  };

  const onDensityChange = (name: string) => {
    const match = (densities ?? []).find((d) => d.name === name);
    setForm((prev) => ({
      ...prev,
      density: name,
      density_prefix: match?.prefix ?? (name ? prev.density_prefix : ""),
    }));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <p className="text-sm text-muted-foreground">{t("nav.faSr")}</p>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            {t("faSr.itemMasterTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("faSr.itemMasterDesc")}</p>
        </div>
        <div className="flex flex-col items-stretch gap-2 sm:items-end">
          <ImportExportButtons
            disabled={busy}
            busy={ioBusy}
            onDownloadTemplate={() => downloadTemplate()}
            onImportFile={onImportFile}
            onExport={() => exportItemMasters("xlsx")}
          />
          <Button onClick={() => openWith("create", null)} disabled={busy}>
            <Plus className="mr-1 h-4 w-4" />
            {t("common.add")}
          </Button>
        </div>
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="item-master-search">{t("common.search")}</Label>
          <Input
            id="item-master-search"
            placeholder={t("faSr.imSearchPh")}
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {loading && !rows.length
              ? t("faSr.searching")
              : t("faSr.filterFoundCount", { count: rows.length })}
          </p>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-border/80">
        <Table className="min-w-[72rem]">
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              {[
                "Item Code",
                "Item Group",
                "Item Type",
                "Item Category",
                "Item Name",
                "Density",
                "Prefix",
                "Production Type",
                "Smith Name",
                "String/Ring",
                "Dia Qty",
                "Gem Qty",
                "Dia Carat",
                "Gem Carat",
                "Total Gram",
                "Original Price",
                "Ready to Sale",
                t("common.actions"),
              ].map((label) => (
                <TableHead
                  key={label}
                  className="text-xs uppercase tracking-wide whitespace-nowrap"
                >
                  {label}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialLoading ? (
              <TableRow>
                <TableCell colSpan={18} className="py-12 text-center text-muted-foreground">
                  <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                  {t("common.loading")}
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell colSpan={18} className="py-12 text-center text-muted-foreground">
                  {t("common.noData")}
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => (
                <TableRow key={row.id}>
                  <TableCell className="font-medium">{row.item_code}</TableCell>
                  <TableCell>{row.item_group || "—"}</TableCell>
                  <TableCell>{row.item_type || "—"}</TableCell>
                  <TableCell>{row.item_category || "—"}</TableCell>
                  <TableCell className="max-w-[12rem]">
                    <TruncatedText>{row.item_name || "—"}</TruncatedText>
                  </TableCell>
                  <TableCell>{row.density || "—"}</TableCell>
                  <TableCell>{row.density_prefix || "—"}</TableCell>
                  <TableCell>{row.production_type || "—"}</TableCell>
                  <TableCell>{row.smith_name || "—"}</TableCell>
                  <TableCell className="max-w-[10rem]">
                    <TruncatedText>{row.every_long_string_ring || "—"}</TruncatedText>
                  </TableCell>
                  <TableCell className="tabular-nums">{formatNum(row.dia_qty)}</TableCell>
                  <TableCell className="tabular-nums">{formatNum(row.gems_qty)}</TableCell>
                  <TableCell className="tabular-nums">
                    {formatNum(row.diamond_carat)}
                  </TableCell>
                  <TableCell className="tabular-nums">{formatNum(row.gems_carat)}</TableCell>
                  <TableCell className="tabular-nums">{formatNum(row.total_gram)}</TableCell>
                  <TableCell className="tabular-nums">
                    {formatNum(row.original_price, true)}
                  </TableCell>
                  <TableCell className="tabular-nums">
                    {formatNum(row.ready_to_sale_price, true)}
                  </TableCell>
                  <TableCell>
                    <CrudRowActions
                      disabled={busy}
                      viewLabel={`${t("common.view")} ${row.item_code}`}
                      editLabel={`${t("common.edit")} ${row.item_code}`}
                      deleteLabel={`${t("common.delete")} ${row.item_code}`}
                      onView={() => openWith("view", row)}
                      onEdit={() => openWith("edit", row)}
                      onDelete={() => setDeleteTarget(row)}
                    />
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-3xl" showCloseButton>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{t("faSr.itemMasterDesc")}</DialogDescription>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!readOnly) void save();
            }}
          >
            <fieldset disabled={readOnly} className="grid gap-4 border-0 p-0 py-1 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="im-code">
                  Item Code<span className="text-destructive"> *</span>
                </Label>
                <Input
                  id="im-code"
                  value={form.item_code}
                  maxLength={120}
                  aria-invalid={codeError ? true : undefined}
                  className={cn(codeError && "border-destructive")}
                  onChange={(e) => {
                    setField("item_code", e.target.value);
                    setCodeError(null);
                  }}
                />
                {codeError ? <p className="text-xs text-destructive">{codeError}</p> : null}
              </div>

              <div className="space-y-1.5">
                <Label>{trField("Item Group")}</Label>
                <SearchableSelect
                  value={form.item_group}
                  options={nameOptions(groups, form.item_group)}
                  placeholder={t("faSr.imGroupPh")}
                  onChange={(v) => setField("item_group", v)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{trField("Item Type")}</Label>
                <SearchableSelect
                  value={form.item_type}
                  options={nameOptions(types, form.item_type)}
                  placeholder={t("faSr.imTypePh")}
                  onChange={(v) => setField("item_type", v)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{trField("Item Category")}</Label>
                <SearchableSelect
                  value={form.item_category}
                  options={nameOptions(categories, form.item_category)}
                  placeholder={t("faSr.imCategoryPh")}
                  onChange={(v) => setField("item_category", v)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="im-name">{trField("Item Name")}</Label>
                <Input
                  id="im-name"
                  value={form.item_name}
                  maxLength={255}
                  onChange={(e) => setField("item_name", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{trField("Density")}</Label>
                <SearchableSelect
                  value={form.density}
                  options={densitySelectOptions(densities, form.density)}
                  placeholder={t("faSr.imDensityPh")}
                  onChange={onDensityChange}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="im-prefix">{trField("Density Prefix")}</Label>
                <Input
                  id="im-prefix"
                  value={form.density_prefix}
                  maxLength={30}
                  onChange={(e) => setField("density_prefix", e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{trField("Production Type")}</Label>
                <SearchableSelect
                  value={form.production_type}
                  options={nameOptions(productionTypes, form.production_type)}
                  placeholder={t("faSr.imProdPh")}
                  onChange={(v) => setField("production_type", v)}
                />
              </div>
              <div className="space-y-1.5">
                <Label>{trField("Smith Name")}</Label>
                <SearchableSelect
                  value={form.smith_name}
                  options={nameOptions(
                    (smiths ?? []).map((s) => ({ name: s.name })),
                    form.smith_name,
                  )}
                  placeholder={t("faSr.imSmithPh")}
                  onChange={(v) => setField("smith_name", v)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="im-string">{trField("Every long string/ring")}</Label>
                <Input
                  id="im-string"
                  value={form.every_long_string_ring}
                  maxLength={255}
                  onChange={(e) => setField("every_long_string_ring", e.target.value)}
                />
              </div>

              {(
                [
                  ["dia_qty", "Diamond Qty"],
                  ["gems_qty", "Gem Qty"],
                  ["diamond_carat", "Diamond Carat"],
                  ["gems_carat", "Gem Carat"],
                  ["total_gram", "Total Gram"],
                  ["original_price", "Original Price"],
                  ["ready_to_sale_price", "Ready to Sale Price"],
                ] as const
              ).map(([key, label]) => (
                <div key={key} className="space-y-1.5">
                  <Label htmlFor={`im-${key}`}>{label}</Label>
                  <DecimalTextInput
                    integer={key === "dia_qty" || key === "gems_qty"}
                    className="tabular-nums"
                    value={form[key]}
                    onValue={(v) => setField(key, v)}
                  />
                </div>
              ))}
            </fieldset>

            <DialogFooter className="mt-4">
              {readOnly ? (
                <>
                  <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
                    {t("common.close")}
                  </Button>
                  <Button
                    type="button"
                    onClick={() => {
                      if (editing) openWith("edit", editing);
                    }}
                  >
                    {t("common.edit")}
                  </Button>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setDialogOpen(false)}
                    disabled={busy}
                  >
                    {t("common.cancel")}
                  </Button>
                  <Button type="submit" disabled={busy}>
                    {mutating ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                    {dialogMode === "edit" ? t("common.save") : t("common.create")}
                  </Button>
                </>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog
        open={!!deleteTarget}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
      >
        <DialogContent className="sm:max-w-sm" showCloseButton>
          <DialogHeader>
            <DialogTitle>{t("common.confirmDelete")}</DialogTitle>
            <DialogDescription>
              {t("common.confirmDeleteMsg")}{" "}
              <span className="font-medium text-foreground">{deleteTarget?.item_code}</span>
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)} disabled={busy}>
              {t("common.cancel")}
            </Button>
            <Button variant="destructive" onClick={confirmDelete} disabled={busy}>
              {mutating ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
