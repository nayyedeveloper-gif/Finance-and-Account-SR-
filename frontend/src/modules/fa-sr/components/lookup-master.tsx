"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import {
  useFaSrMasterLookupImportExport,
  useFaSrMasterLookupMutations,
  useFaSrMasterLookups,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrLookupKind,
  FaSrMasterLookup,
  FaSrMasterLookupInput,
} from "@/modules/fa-sr/types";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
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

type DialogMode = "create" | "edit" | "view";

const emptyForm = (): FaSrMasterLookupInput => ({
  code: "",
  name: "",
  name_en: "",
  sort_order: 0,
  status: "active",
});

function YesNoBadge({ yes, yesLabel, noLabel }: { yes: boolean; yesLabel: string; noLabel: string }) {
  return (
    <Badge variant={yes ? "success" : "secondary"} className="rounded-full px-2.5">
      {yes ? yesLabel : noLabel}
    </Badge>
  );
}

export function LookupMaster({
  kind,
  title,
  singular,
  caption,
}: {
  kind: FaSrLookupKind;
  title: string;
  singular: string;
  caption: string;
}) {
  const t = tStatic;
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);
  const [active, setActive] = useState<"all" | "yes" | "no">("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<DialogMode>("create");
  const [editing, setEditing] = useState<FaSrMasterLookup | null>(null);
  const [form, setForm] = useState<FaSrMasterLookupInput>(emptyForm);
  const [deleteTarget, setDeleteTarget] = useState<FaSrMasterLookup | null>(null);

  const { data, loading, initialLoading, refetch } = useFaSrMasterLookups(kind, {
    search,
    active,
  });
  const { createLookup, updateLookup, deleteLookup, loading: mutating } =
    useFaSrMasterLookupMutations(kind);
  const { downloadTemplate, exportLookups, importLookups, busy: ioBusy } =
    useFaSrMasterLookupImportExport(kind, singular);

  const rows = data ?? [];
  const busy = mutating || ioBusy;
  const readOnly = dialogMode === "view";

  const dialogTitle =
    dialogMode === "view"
      ? `${t("common.view")} ${editing?.code ?? singular}`
      : dialogMode === "edit"
        ? `${t("common.edit")} ${editing?.code ?? singular}`
        : `${t("common.add")} ${singular}`;

  const fillForm = (row: FaSrMasterLookup): FaSrMasterLookupInput => ({
    code: row.code,
    name: row.name,
    name_en: row.name_en ?? "",
    sort_order: row.sort_order ?? 0,
    status: row.status === "inactive" ? "inactive" : "active",
  });

  const openCreate = () => {
    setDialogMode("create");
    setEditing(null);
    setForm({
      ...emptyForm(),
      sort_order: rows.length ? Math.max(...rows.map((r) => r.sort_order)) + 10 : 10,
    });
    setDialogOpen(true);
  };

  const openEdit = (row: FaSrMasterLookup) => {
    setDialogMode("edit");
    setEditing(row);
    setForm(fillForm(row));
    setDialogOpen(true);
  };

  const openView = (row: FaSrMasterLookup) => {
    setDialogMode("view");
    setEditing(row);
    setForm(fillForm(row));
    setDialogOpen(true);
  };

  const save = async () => {
    const payload: FaSrMasterLookupInput = {
      code: form.code.trim().toUpperCase(),
      name: form.name.trim(),
      name_en: form.name_en?.trim() || null,
      sort_order: Number.isFinite(Number(form.sort_order)) ? Number(form.sort_order) : 0,
      status: form.status,
    };
    if (!payload.code || !payload.name) {
      toast.error(t("faSr.codeNameRequired"));
      return;
    }
    const saved = editing
      ? await updateLookup(editing.id, payload)
      : await createLookup(payload);
    if (saved) {
      setDialogOpen(false);
      await refetch();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await deleteLookup(deleteTarget.id);
    if (ok) {
      setDeleteTarget(null);
      await refetch();
    }
  };

  const onImportFile = async (file: File) => {
    const result = await importLookups(file);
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
          onExport={() => exportLookups("xlsx")}
        />
      </div>

      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
          <div className="space-y-1.5">
            <Label htmlFor={`${kind}-search`}>{t("common.search")}</Label>
            <Input
              id={`${kind}-search`}
              placeholder={t("faSr.branchFilterSearchPlaceholder")}
              value={draftSearch}
              onChange={(e) => setDraftSearch(e.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              {loading && !rows.length
                ? t("faSr.searching")
                : t("faSr.filterFoundCount", { count: rows.length })}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor={`${kind}-active`}>{t("common.active")}</Label>
            <NativeSelect
              id={`${kind}-active`}
              className="h-9 bg-card"
              value={active}
              onChange={(e) => setActive(e.target.value as "all" | "yes" | "no")}
            >
              <option value="all">{t("common.all")}</option>
              <option value="yes">{t("common.yes")}</option>
              <option value="no">{t("common.no")}</option>
            </NativeSelect>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">{title}</h1>
            <p className="text-sm text-muted-foreground">{caption}</p>
          </div>
          <Button onClick={openCreate} disabled={busy}>
            <Plus className="mr-1 h-4 w-4" />
            {t("common.add")}
          </Button>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/80">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-xs uppercase tracking-wide">{t("common.code")}</TableHead>
                <TableHead className="text-xs uppercase tracking-wide">{t("common.name")}</TableHead>
                <TableHead className="text-xs uppercase tracking-wide">{t("faSr.nameEn")}</TableHead>
                <TableHead className="text-xs uppercase tracking-wide">{t("faSr.sort")}</TableHead>
                <TableHead className="text-xs uppercase tracking-wide">{t("common.active")}</TableHead>
                <TableHead className="w-[8.5rem] text-xs uppercase tracking-wide">
                  {t("common.actions")}
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {initialLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    Loading…
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-muted-foreground">
                    No rows found. Click Add or import an Excel template.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.code}</TableCell>
                    <TableCell>{row.name}</TableCell>
                    <TableCell className="text-muted-foreground">
                      {row.name_en?.trim() ? row.name_en : "—"}
                    </TableCell>
                    <TableCell>{row.sort_order}</TableCell>
                    <TableCell>
                      <YesNoBadge
                        yes={row.status === "active"}
                        yesLabel={t("common.yes")}
                        noLabel={t("common.no")}
                      />
                    </TableCell>
                    <TableCell>
                      <CrudRowActions
                        permModule="fa_sr.master_data"
                        disabled={busy}
                        viewLabel={`${t("common.view")} ${row.code}`}
                        editLabel={`${t("common.edit")} ${row.code}`}
                        deleteLabel={`${t("common.delete")} ${row.code}`}
                        onView={() => openView(row)}
                        onEdit={() => openEdit(row)}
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
            <DialogTitle>{dialogTitle}</DialogTitle>
            <DialogDescription>
              {readOnly ? (
                `Read-only ${singular.toLowerCase()} details.`
              ) : (
                <>
                  <span className="font-medium text-foreground">Name</span> is stored on
                  stock rows. Code must be unique.
                </>
              )}
            </DialogDescription>
          </DialogHeader>
          <fieldset disabled={readOnly} className="grid gap-3 border-0 p-0 py-1">
            <div className="grid gap-1.5 sm:grid-cols-2 sm:gap-3">
              <div className="grid gap-1.5">
                <Label htmlFor={`${kind}-code`}>{t("common.code")} *</Label>
                <Input
                  id={`${kind}-code`}
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  placeholder="CODE"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${kind}-sort`}>{t("faSr.sortOrder")}</Label>
                <Input
                  id={`${kind}-sort`}
                  type="number"
                  value={form.sort_order}
                  onChange={(e) =>
                    setForm({ ...form, sort_order: Number(e.target.value) || 0 })
                  }
                />
              </div>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${kind}-name`}>{t("common.name")} *</Label>
              <Input
                id={`${kind}-name`}
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${kind}-name-en`}>{t("faSr.nameEn")}</Label>
              <Input
                id={`${kind}-name-en`}
                value={form.name_en ?? ""}
                onChange={(e) => setForm({ ...form, name_en: e.target.value })}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={`${kind}-status`}>{t("common.active")}</Label>
              <NativeSelect
                id={`${kind}-status`}
                className="h-9 bg-card"
                value={form.status}
                onChange={(e) =>
                  setForm({
                    ...form,
                    status: e.target.value === "inactive" ? "inactive" : "active",
                  })
                }
              >
                <option value="active">{t("common.yes")}</option>
                <option value="inactive">{t("common.no")}</option>
              </NativeSelect>
            </div>
          </fieldset>
          <DialogFooter>
            {readOnly ? (
              <>
                <Button variant="outline" onClick={() => setDialogOpen(false)}>
                  {t("common.close")}
                </Button>
                <Button
                  onClick={() => {
                    if (editing) openEdit(editing);
                  }}
                >
                  {t("common.edit")}
                </Button>
              </>
            ) : (
              <>
                <Button variant="outline" onClick={() => setDialogOpen(false)} disabled={busy}>
                  {t("common.cancel")}
                </Button>
                <Button onClick={save} disabled={busy}>
                  {mutating ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}
                  {dialogMode === "edit" ? t("common.save") : t("common.create")}
                </Button>
              </>
            )}
          </DialogFooter>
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
                {deleteTarget?.code} — {deleteTarget?.name}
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
