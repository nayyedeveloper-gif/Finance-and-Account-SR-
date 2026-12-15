"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import {
  useFaSrDensities,
  useFaSrDensityImportExport,
  useFaSrDensityMutations,
} from "@/modules/fa-sr/hooks";
import type { FaSrDensity } from "@/modules/fa-sr/types";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { tStatic } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";

type DialogMode = "create" | "edit" | "view";

const NAME_MAX = 120;
const PREFIX_MAX = 30;

export function DensityMaster() {
  const t = tStatic;
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<DialogMode>("create");
  const [editing, setEditing] = useState<FaSrDensity | null>(null);
  const [name, setName] = useState("");
  const [prefix, setPrefix] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [prefixError, setPrefixError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FaSrDensity | null>(null);

  const { data, loading, initialLoading, refetch } = useFaSrDensities({ search });
  const {
    createDensity,
    updateDensity,
    deleteDensity,
    loading: mutating,
  } = useFaSrDensityMutations();
  const { downloadTemplate, exportDensities, importDensities, busy: ioBusy } =
    useFaSrDensityImportExport();

  const rows = useMemo(() => data ?? [], [data]);
  const busy = mutating || ioBusy;
  const readOnly = dialogMode === "view";

  const subject = editing?.name ?? t("nav.faSrDensity");
  const title =
    dialogMode === "view"
      ? `${t("common.view")} ${subject}`
      : dialogMode === "edit"
        ? `${t("common.edit")} ${subject}`
        : `${t("common.add")} ${t("nav.faSrDensity")}`;

  const openWith = (mode: DialogMode, row: FaSrDensity | null) => {
    setDialogMode(mode);
    setEditing(row);
    setName(row?.name ?? "");
    setPrefix(row?.prefix ?? "");
    setNameError(null);
    setPrefixError(null);
    setDialogOpen(true);
  };

  const validateName = (value: string): string | null => {
    const field = t("faSr.density");
    if (!value) return t("faSr.vRequired", { field });
    if (value.length > NAME_MAX) return t("faSr.vMaxLength", { field, max: NAME_MAX });
    if (rows.some((r) => r.id !== editing?.id && r.name.trim() === value)) {
      return t("faSr.vDensityDuplicate", { value });
    }
    return null;
  };

  const validatePrefix = (value: string): string | null => {
    const field = t("faSr.densityPrefix");
    if (!value) return t("faSr.vRequired", { field });
    if (value.length > PREFIX_MAX) {
      return t("faSr.vMaxLength", { field, max: PREFIX_MAX });
    }
    return null;
  };

  const save = async () => {
    const nameValue = name.trim();
    const prefixValue = prefix.trim();
    const foundNameError = validateName(nameValue);
    const foundPrefixError = validatePrefix(prefixValue);
    setNameError(foundNameError);
    setPrefixError(foundPrefixError);
    if (foundNameError || foundPrefixError) return;
    const input = { name: nameValue, prefix: prefixValue };
    const saved = editing
      ? await updateDensity(editing.id, input)
      : await createDensity(input);
    if (saved) {
      setDialogOpen(false);
      await refetch();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await deleteDensity(deleteTarget.id);
    if (ok) {
      setDeleteTarget(null);
      await refetch();
    }
  };

  const onImportFile = async (file: File) => {
    const result = await importDensities(file);
    if (result) await refetch();
  };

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
          onExport={() => exportDensities("xlsx")}
        />
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="density-search">{t("common.search")}</Label>
          <Input
            id="density-search"
            placeholder={t("faSr.density")}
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

      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {t("faSr.densitiesTitle")}
            </h1>
            <p className="text-sm text-muted-foreground">{t("faSr.densityMasterDesc")}</p>
          </div>
          <Button onClick={() => openWith("create", null)} disabled={busy}>
            <Plus className="mr-1 h-4 w-4" />
            {t("common.add")}
          </Button>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/80">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-xs uppercase tracking-wide">{t("faSr.density")}</TableHead>
                <TableHead className="text-xs uppercase tracking-wide">
                  {t("faSr.densityPrefix")}
                </TableHead>
                <TableHead className="w-[8.5rem] text-xs uppercase tracking-wide">
                  {t("common.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {initialLoading ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-12 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    {t("common.loading")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={3} className="py-12 text-center text-muted-foreground">
                    {t("common.noData")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.name}</TableCell>
                    <TableCell>{row.prefix}</TableCell>
                    <TableCell>
                      <CrudRowActions
                        permModule="fa_sr.master_data"
                        disabled={busy}
                        viewLabel={`${t("common.view")} ${row.name}`}
                        editLabel={`${t("common.edit")} ${row.name}`}
                        deleteLabel={`${t("common.delete")} ${row.name}`}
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
        <DialogContent className="sm:max-w-md" showCloseButton>
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{t("faSr.densityMasterDesc")}</DialogDescription>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!readOnly) void save();
            }}
          >
            <fieldset disabled={readOnly} className="grid gap-3 border-0 p-0 py-1">
              <div className="grid gap-1.5">
                <Label htmlFor="density-name">
                  {t("faSr.density")}
                  <span className="text-destructive"> *</span>
                </Label>
                <Input
                  id="density-name"
                  value={name}
                  maxLength={NAME_MAX}
                  placeholder="၁၅ ပဲရည်"
                  aria-invalid={nameError ? true : undefined}
                  aria-describedby={nameError ? "density-name-error" : undefined}
                  className={cn(nameError && "border-destructive focus-visible:ring-destructive/40")}
                  onChange={(e) => {
                    setName(e.target.value);
                    setNameError(null);
                  }}
                />
                {nameError ? (
                  <p id="density-name-error" className="text-xs text-destructive">
                    {nameError}
                  </p>
                ) : null}
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="density-prefix">
                  {t("faSr.densityPrefix")}
                  <span className="text-destructive"> *</span>
                </Label>
                <Input
                  id="density-prefix"
                  value={prefix}
                  maxLength={PREFIX_MAX}
                  placeholder="15"
                  aria-invalid={prefixError ? true : undefined}
                  aria-describedby={prefixError ? "density-prefix-error" : undefined}
                  className={cn(prefixError && "border-destructive focus-visible:ring-destructive/40")}
                  onChange={(e) => {
                    setPrefix(e.target.value);
                    setPrefixError(null);
                  }}
                />
                {prefixError ? (
                  <p id="density-prefix-error" className="text-xs text-destructive">
                    {prefixError}
                  </p>
                ) : null}
              </div>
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
              <span className="font-medium text-foreground">{deleteTarget?.name}</span>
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
