"use client";

import { useMemo, useState, type ReactNode, useEffect } from "react";
import Link from "next/link";
import {
  useFaSrBranchImportExport,
  useFaSrBranchMutations,
  useFaSrBranches,
} from "@/modules/fa-sr/hooks";
import type { FaSrBranch, FaSrBranchInput } from "@/modules/fa-sr/types";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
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
import { ArrowLeft, Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { tStatic } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

type DialogMode = "create" | "edit" | "view";

const LICENSE_TO_APPLY = "လျှောက်ရန်";
const LICENSE_ADDRESS_CHANGE = "လိပ်စာပြောင်း လျှောက်ထားဆဲ";
const LICENSE_NUMBER_RE = /^[A-Z]{2,4}-\d{3,5}\/\d{4}$/;

const LICENSE_KEYS = ["license_form_1a", "license_form_2a", "license_form_4a"] as const;
type LicenseKey = (typeof LICENSE_KEYS)[number];
type LicenseMode = "" | "issued" | typeof LICENSE_TO_APPLY | typeof LICENSE_ADDRESS_CHANGE;

type BranchForm = {
  name: string;
  mtl_shop_no: string;
  address: string;
  township: string;
  license_form_1a: string;
  license_form_2a: string;
  license_form_4a: string;
};
type LicenseModes = Record<LicenseKey, LicenseMode>;
type FormErrors = Partial<Record<keyof BranchForm, string>>;

const COLUMNS: { key: keyof BranchForm; labelKey: string }[] = [
  { key: "name", labelKey: "faSr.branchShopNo" },
  { key: "mtl_shop_no", labelKey: "faSr.branchMtlShopNo" },
  { key: "address", labelKey: "faSr.branchAddress" },
  { key: "township", labelKey: "faSr.branchTownship" },
  { key: "license_form_1a", labelKey: "faSr.branchLicense1a" },
  { key: "license_form_2a", labelKey: "faSr.branchLicense2a" },
  { key: "license_form_4a", labelKey: "faSr.branchLicense4a" },
];

const REQUIRED: (keyof BranchForm)[] = ["name", "mtl_shop_no", "address", "township"];

const MAX_LENGTH: Record<keyof BranchForm, number> = {
  name: 180,
  mtl_shop_no: 80,
  address: 400,
  township: 120,
  license_form_1a: 20,
  license_form_2a: 20,
  license_form_4a: 20,
};

const emptyForm = (): BranchForm => ({
  name: "",
  mtl_shop_no: "",
  address: "",
  township: "",
  license_form_1a: "",
  license_form_2a: "",
  license_form_4a: "",
});

const emptyModes = (): LicenseModes => ({
  license_form_1a: "",
  license_form_2a: "",
  license_form_4a: "",
});

function licenseModeOf(value?: string | null): LicenseMode {
  const v = value?.trim() ?? "";
  if (!v) return "";
  if (v === LICENSE_TO_APPLY || v === LICENSE_ADDRESS_CHANGE) return v;
  return "issued";
}

function licenseValue(mode: LicenseMode, number: string): string | null {
  if (mode === "issued") return number.trim().toUpperCase() || null;
  return mode || null;
}

function LicenseCell({ value }: { value?: string | null }) {
  const v = value?.trim();
  if (!v) return <span className="text-muted-foreground">—</span>;
  if (licenseModeOf(v) !== "issued") {
    return (
      <Badge variant="secondary" className="whitespace-nowrap rounded-full px-2.5">
        {v}
      </Badge>
    );
  }
  return <span className="whitespace-nowrap font-mono text-xs">{v}</span>;
}

function FieldError({ id, message }: { id: string; message?: string }) {
  if (!message) return null;
  return (
    <p id={id} className="text-xs text-destructive">
      {message}
    </p>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <p className="border-b border-border/60 pb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </p>
  );
}

export function BranchMaster() {
  const t = tStatic;
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<DialogMode>("create");
  const [editing, setEditing] = useState<FaSrBranch | null>(null);
  const [form, setForm] = useState<BranchForm>(emptyForm);
  const [licenseModes, setLicenseModes] = useState<LicenseModes>(emptyModes);
  const [errors, setErrors] = useState<FormErrors>({});
  const [deleteTarget, setDeleteTarget] = useState<FaSrBranch | null>(null);

  const { data, loading, initialLoading, refetch } = useFaSrBranches({ search });
  const { createBranch, updateBranch, deleteBranch, loading: mutating } = useFaSrBranchMutations();
  const { downloadTemplate, exportBranches, importBranches, busy: ioBusy } =
    useFaSrBranchImportExport();

  const rows = useMemo(() => data ?? [], [data]);
  const busy = mutating || ioBusy;
  const readOnly = dialogMode === "view";

  const townships = useMemo(
    () =>
      Array.from(
        new Set(rows.map((r) => r.township?.trim()).filter((v): v is string => !!v)),
      ).sort(),
    [rows],
  );

  const title = useMemo(() => {
    const subject = editing?.mtl_shop_no || editing?.name || t("nav.faSrBranch");
    if (dialogMode === "view") return `${t("common.view")} ${subject}`;
    if (dialogMode === "edit") return `${t("common.edit")} ${subject}`;
    return `${t("common.add")} ${t("nav.faSrBranch")}`;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dialogMode, editing, t]);

  const label = (key: keyof BranchForm) =>
    t(COLUMNS.find((c) => c.key === key)?.labelKey ?? key);

  const openWith = (mode: DialogMode, row: FaSrBranch | null) => {
    setDialogMode(mode);
    setEditing(row);
    setErrors({});
    if (!row) {
      setForm(emptyForm());
      setLicenseModes(emptyModes());
    } else {
      const modes = emptyModes();
      const licenses = {} as Record<LicenseKey, string>;
      for (const key of LICENSE_KEYS) {
        modes[key] = licenseModeOf(row[key]);
        licenses[key] = modes[key] === "issued" ? (row[key] ?? "").trim() : "";
      }
      setLicenseModes(modes);
      setForm({
        name: row.name,
        mtl_shop_no: row.mtl_shop_no ?? "",
        address: row.address ?? "",
        township: row.township ?? "",
        ...licenses,
      });
    }
    setDialogOpen(true);
  };

  const clearError = (key: keyof BranchForm) => {
    setErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const setField = (key: keyof BranchForm, value: string) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    clearError(key);
  };

  const setLicenseMode = (key: LicenseKey, mode: LicenseMode) => {
    setLicenseModes((prev) => ({ ...prev, [key]: mode }));
    if (mode !== "issued") setForm((prev) => ({ ...prev, [key]: "" }));
    clearError(key);
  };

  const validate = (): FormErrors => {
    const next: FormErrors = {};
    for (const key of REQUIRED) {
      if (!form[key].trim()) next[key] = t("faSr.vRequired", { field: label(key) });
    }
    for (const key of REQUIRED) {
      if (!next[key] && form[key].trim().length > MAX_LENGTH[key]) {
        next[key] = t("faSr.vMaxLength", { field: label(key), max: MAX_LENGTH[key] });
      }
    }

    const mtl = form.mtl_shop_no.trim();
    if (!next.mtl_shop_no && rows.some((r) => r.id !== editing?.id && r.mtl_shop_no?.trim() === mtl)) {
      next.mtl_shop_no = t("faSr.vMtlDuplicate", { value: mtl });
    }

    for (const key of LICENSE_KEYS) {
      if (licenseModes[key] !== "issued") continue;
      const number = form[key].trim().toUpperCase();
      if (!number) next[key] = t("faSr.vRequired", { field: label(key) });
      else if (!LICENSE_NUMBER_RE.test(number)) next[key] = t("faSr.vLicenseFormat");
    }
    return next;
  };

  const save = async () => {
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      toast.error(t("faSr.vFixErrors"));
      return;
    }
    const payload: FaSrBranchInput = {
      name: form.name.trim(),
      mtl_shop_no: form.mtl_shop_no.trim(),
      address: form.address.trim(),
      township: form.township.trim(),
      license_form_1a: licenseValue(licenseModes.license_form_1a, form.license_form_1a),
      license_form_2a: licenseValue(licenseModes.license_form_2a, form.license_form_2a),
      license_form_4a: licenseValue(licenseModes.license_form_4a, form.license_form_4a),
    };
    const saved = editing
      ? await updateBranch(editing.id, payload)
      : await createBranch(payload);
    if (saved) {
      setDialogOpen(false);
      await refetch();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await deleteBranch(deleteTarget.id);
    if (ok) {
      setDeleteTarget(null);
      await refetch();
    }
  };

  const onImportFile = async (file: File) => {
    const result = await importBranches(file);
    if (result) await refetch();
  };

  const invalidProps = (key: keyof BranchForm) => ({
    "aria-invalid": errors[key] ? true : undefined,
    "aria-describedby": errors[key] ? `br-${key}-error` : undefined,
    className: cn(errors[key] && "border-destructive focus-visible:ring-destructive/40"),
  });

  const requiredMark = <span className="text-destructive"> *</span>;

  const textField = (
    key: "name" | "mtl_shop_no" | "township",
    opts: { placeholder?: string; list?: string } = {},
  ) => (
    <div className="grid gap-1.5">
      <Label htmlFor={`br-${key}`}>
        {label(key)}
        {requiredMark}
      </Label>
      <Input
        id={`br-${key}`}
        list={opts.list}
        value={form[key]}
        maxLength={MAX_LENGTH[key]}
        placeholder={opts.placeholder}
        onChange={(e) => setField(key, e.target.value)}
        {...invalidProps(key)}
      />
      <FieldError id={`br-${key}-error`} message={errors[key]} />
    </div>
  );

  const rowLabel = (row: FaSrBranch) => row.mtl_shop_no || row.name;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link
          href="/dashboard/fa-sr/master"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="h-4 w-4" />
          {t("faSr.backToMasterData")}
        </Link>
        <ImportExportButtons
          disabled={busy}
          onDownloadTemplate={() => downloadTemplate()}
          onImportFile={onImportFile}
          onExport={() => exportBranches("xlsx")}
        />
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="branch-search">{t("common.search")}</Label>
          <Input
            id="branch-search"
            placeholder={t("faSr.branchFilterSearchPlaceholder")}
            value={draftSearch}
            onChange={(e) => setDraftSearch(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            {loading && !rows.length
              ? t("faSr.searching")
              : t("faSr.branchFilterResultCount", { count: rows.length })}
          </p>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {t("faSr.branchesTitle")}
            </h1>
            <p className="text-sm text-muted-foreground">{t("faSr.branchMasterDesc")}</p>
          </div>
          <Button onClick={() => openWith("create", null)} disabled={busy}>
            <Plus className="mr-1 h-4 w-4" />
            {t("common.add")}
          </Button>
        </div>

        <div className="overflow-x-auto rounded-xl border border-border/80">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                {COLUMNS.map((c) => (
                  <TableHead key={c.key} className="text-xs tracking-wide">
                    {t(c.labelKey)}
                  </TableHead>
                ))}
                <TableHead className="w-[8.5rem] text-xs uppercase tracking-wide">
                  {t("common.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {initialLoading ? (
                <TableRow>
                  <TableCell colSpan={COLUMNS.length + 1} className="py-12 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    {t("common.loading")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={COLUMNS.length + 1} className="py-12 text-center text-muted-foreground">
                    {t("common.noData")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap font-medium">{row.name}</TableCell>
                    <TableCell className="whitespace-nowrap">{row.mtl_shop_no || "—"}</TableCell>
                    <TableCell className="min-w-[16rem] max-w-[24rem] whitespace-normal text-muted-foreground">
                      {row.address || "—"}
                    </TableCell>
                    <TableCell className="whitespace-nowrap">{row.township || "—"}</TableCell>
                    {LICENSE_KEYS.map((key) => (
                      <TableCell key={key}>
                        <LicenseCell value={row[key]} />
                      </TableCell>
                    ))}
                    <TableCell>
                      <CrudRowActions
                        permModule="fa_sr.master_data"
                        disabled={busy}
                        viewLabel={`${t("common.view")} ${rowLabel(row)}`}
                        editLabel={`${t("common.edit")} ${rowLabel(row)}`}
                        deleteLabel={`${t("common.delete")} ${rowLabel(row)}`}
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
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" showCloseButton>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {readOnly ? t("faSr.branchReadOnlyDesc") : t("faSr.branchFormDesc")}
            </DialogDescription>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!readOnly) void save();
            }}
          >
            <fieldset disabled={readOnly} className="grid gap-4 border-0 p-0 py-1">
              <SectionTitle>{t("faSr.branchSectionShop")}</SectionTitle>
              <div className="grid gap-3 sm:grid-cols-2">
                {textField("name", { placeholder: "ဆိုင်အမှတ်-၁" })}
                {textField("mtl_shop_no", { placeholder: "ဆိုင်အမှတ်-၁" })}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="br-address">
                  {label("address")}
                  {requiredMark}
                </Label>
                <Textarea
                  id="br-address"
                  rows={2}
                  value={form.address}
                  maxLength={MAX_LENGTH.address}
                  onChange={(e) => setField("address", e.target.value)}
                  {...invalidProps("address")}
                />
                <FieldError id="br-address-error" message={errors.address} />
              </div>
              {textField("township", { list: "br-township-options" })}
              <datalist id="br-township-options">
                {townships.map((tw) => (
                  <option key={tw} value={tw} />
                ))}
              </datalist>

              <SectionTitle>{t("faSr.branchSectionLicense")}</SectionTitle>
              {LICENSE_KEYS.map((key) => (
                <div key={key} className="grid gap-1.5">
                  <Label htmlFor={`br-${key}-mode`}>{label(key)}</Label>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <NativeSelect
                      id={`br-${key}-mode`}
                      className="h-9 bg-card"
                      value={licenseModes[key]}
                      onChange={(e) => setLicenseMode(key, e.target.value as LicenseMode)}
                    >
                      <option value="">{t("faSr.licenseNone")}</option>
                      <option value="issued">{t("faSr.licenseIssued")}</option>
                      <option value={LICENSE_TO_APPLY}>{t("faSr.licenseToApply")}</option>
                      <option value={LICENSE_ADDRESS_CHANGE}>{t("faSr.licenseAddressChange")}</option>
                    </NativeSelect>
                    {licenseModes[key] === "issued" ? (
                      <Input
                        id={`br-${key}`}
                        aria-label={label(key)}
                        value={form[key]}
                        placeholder="YGN-0051/2025"
                        maxLength={MAX_LENGTH[key]}
                        onChange={(e) => setField(key, e.target.value.toUpperCase())}
                        {...invalidProps(key)}
                      />
                    ) : null}
                  </div>
                  <FieldError id={`br-${key}-error`} message={errors[key]} />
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
              <span className="font-medium text-foreground">
                {deleteTarget?.name} — {deleteTarget?.mtl_shop_no}
              </span>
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
