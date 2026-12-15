"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import {
  useFaSrProductionTypes,
  useFaSrProductionTypeImportExport,
  useFaSrProductionTypeMutations,
} from "@/modules/fa-sr/hooks";
import type { FaSrProductionType } from "@/modules/fa-sr/types";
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

export function ProductionTypeMaster() {
  const t = tStatic;
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<DialogMode>("create");
  const [editing, setEditing] = useState<FaSrProductionType | null>(null);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<FaSrProductionType | null>(null);

  const { data, loading, initialLoading, refetch } = useFaSrProductionTypes({ search });
  const {
    createProductionType,
    updateProductionType,
    deleteProductionType,
    loading: mutating,
  } = useFaSrProductionTypeMutations();
  const { downloadTemplate, exportProductionTypes, importProductionTypes, busy: ioBusy } =
    useFaSrProductionTypeImportExport();

  const rows = useMemo(() => data ?? [], [data]);
  const busy = mutating || ioBusy;
  const readOnly = dialogMode === "view";

  const subject = editing?.name ?? t("nav.faSrProductionType");
  const title =
    dialogMode === "view"
      ? `${t("common.view")} ${subject}`
      : dialogMode === "edit"
        ? `${t("common.edit")} ${subject}`
        : `${t("common.add")} ${t("nav.faSrProductionType")}`;

  const openWith = (mode: DialogMode, row: FaSrProductionType | null) => {
    setDialogMode(mode);
    setEditing(row);
    setName(row?.name ?? "");
    setError(null);
    setDialogOpen(true);
  };

  const validate = (value: string): string | null => {
    const field = t("common.name");
    if (!value) return t("faSr.vRequired", { field });
    if (value.length > NAME_MAX) return t("faSr.vMaxLength", { field, max: NAME_MAX });
    if (rows.some((r) => r.id !== editing?.id && r.name.trim() === value)) {
      return t("faSr.vProductionTypeDuplicate", { value });
    }
    return null;
  };

  const save = async () => {
    const value = name.trim();
    const found = validate(value);
    setError(found);
    if (found) return;
    const saved = editing
      ? await updateProductionType(editing.id, { name: value })
      : await createProductionType({ name: value });
    if (saved) {
      setDialogOpen(false);
      await refetch();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await deleteProductionType(deleteTarget.id);
    if (ok) {
      setDeleteTarget(null);
      await refetch();
    }
  };

  const onImportFile = async (file: File) => {
    const result = await importProductionTypes(file);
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
          onExport={() => exportProductionTypes("xlsx")}
        />
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="space-y-1.5">
          <Label htmlFor="production-type-search">{t("common.search")}</Label>
          <Input
            id="production-type-search"
            placeholder={t("common.name")}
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
              {t("faSr.productionTypesTitle")}
            </h1>
            <p className="text-sm text-muted-foreground">{t("faSr.productionTypeMasterDesc")}</p>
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
                <TableHead className="text-xs uppercase tracking-wide">{t("common.name")}</TableHead>
                <TableHead className="w-[8.5rem] text-xs uppercase tracking-wide">
                  {t("common.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {initialLoading ? (
                <TableRow>
                  <TableCell colSpan={2} className="py-12 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    {t("common.loading")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={2} className="py-12 text-center text-muted-foreground">
                    {t("common.noData")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.name}</TableCell>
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
            <DialogDescription>{t("faSr.productionTypeMasterDesc")}</DialogDescription>
          </DialogHeader>
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!readOnly) void save();
            }}
          >
            <fieldset disabled={readOnly} className="grid gap-1.5 border-0 p-0 py-1">
              <Label htmlFor="production-type-name">
                {t("common.name")}
                <span className="text-destructive"> *</span>
              </Label>
              <Input
                id="production-type-name"
                value={name}
                maxLength={NAME_MAX}
                placeholder="Internal - New"
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "production-type-name-error" : undefined}
                className={cn(error && "border-destructive focus-visible:ring-destructive/40")}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
              />
              {error ? (
                <p id="production-type-name-error" className="text-xs text-destructive">
                  {error}
                </p>
              ) : null}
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
