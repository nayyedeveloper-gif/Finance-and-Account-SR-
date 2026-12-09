"use client";

import { useState } from "react";
import {
  useFaSrSalesInvoiceMutations,
  useFaSrSalesInvoices,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrSalesInvoice,
  FaSrSalesInvoiceInput,
  FaSrSalesInvoiceStatus,
} from "@/modules/fa-sr/types";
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
import { Loader2, Plus, ReceiptText } from "lucide-react";
import { toast } from "sonner";
import { useI18n } from "@/lib/i18n/i18n-store";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";

const STATUSES: FaSrSalesInvoiceStatus[] = ["draft", "issued", "paid", "cancelled"];

const emptyForm = (): FaSrSalesInvoiceInput => ({
  invoice_no: "",
  invoice_date: new Date().toISOString().slice(0, 10),
  customer_name: "",
  customer_phone: "",
  total_amount: null,
  status: "draft",
  notes: "",
});

const fillForm = (row: FaSrSalesInvoice): FaSrSalesInvoiceInput => ({
  invoice_no: row.invoice_no,
  invoice_date: row.invoice_date?.slice(0, 10) ?? "",
  customer_name: row.customer_name ?? "",
  customer_phone: row.customer_phone ?? "",
  total_amount: row.total_amount ?? null,
  status: row.status,
  notes: row.notes ?? "",
});

function statusVariant(status: FaSrSalesInvoiceStatus) {
  switch (status) {
    case "paid":
      return "success" as const;
    case "issued":
      return "default" as const;
    case "cancelled":
      return "destructive" as const;
    default:
      return "secondary" as const;
  }
}

export function SalesInvoicesWorkbench() {
  const { t } = useI18n();
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [dialogMode, setDialogMode] = useState<"create" | "edit" | "view">("create");
  const [editing, setEditing] = useState<FaSrSalesInvoice | null>(null);
  const [form, setForm] = useState<FaSrSalesInvoiceInput>(emptyForm());
  const [deleteTarget, setDeleteTarget] = useState<FaSrSalesInvoice | null>(null);

  const { data, loading, initialLoading, refetch } = useFaSrSalesInvoices(search, status);
  const { createInvoice, updateInvoice, deleteInvoice, loading: mutating } =
    useFaSrSalesInvoiceMutations();

  const rows = data ?? [];
  const busy = mutating;
  const readOnly = dialogMode === "view";

  const openCreate = () => {
    setDialogMode("create");
    setEditing(null);
    setForm(emptyForm());
    setDialogOpen(true);
  };

  const openEdit = (row: FaSrSalesInvoice) => {
    setDialogMode("edit");
    setEditing(row);
    setForm(fillForm(row));
    setDialogOpen(true);
  };

  const openView = (row: FaSrSalesInvoice) => {
    setDialogMode("view");
    setEditing(row);
    setForm(fillForm(row));
    setDialogOpen(true);
  };

  const patch = (p: Partial<FaSrSalesInvoiceInput>) => setForm((prev) => ({ ...prev, ...p }));

  const save = async () => {
    const payload: FaSrSalesInvoiceInput = {
      invoice_no: form.invoice_no.trim(),
      invoice_date: form.invoice_date,
      customer_name: form.customer_name?.trim() || null,
      customer_phone: form.customer_phone?.trim() || null,
      total_amount: form.total_amount != null ? Number(form.total_amount) : null,
      status: form.status ?? "draft",
      notes: form.notes?.trim() || null,
    };
    if (!payload.invoice_no || !payload.invoice_date) {
      toast.error(t("vouchers.invoiceRequired"));
      return;
    }
    const saved = editing
      ? await updateInvoice(editing.id, payload)
      : await createInvoice(payload);
    if (saved) {
      setDialogOpen(false);
      await refetch();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const ok = await deleteInvoice(deleteTarget.id);
    if (ok) {
      setDeleteTarget(null);
      await refetch();
    }
  };

  const fmtAmount = (n: number | null | undefined) =>
    n == null ? "—" : Number(n).toLocaleString(undefined, { minimumFractionDigits: 2 });

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className="grid gap-4 sm:grid-cols-[1fr_11rem]">
          <div className="space-y-1.5">
            <Label htmlFor="vou-inv-search">{t("common.search")}</Label>
            <Input
              id="vou-inv-search"
              placeholder={t("vouchers.searchPlaceholder")}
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
            <Label htmlFor="vou-inv-status">{t("common.status")}</Label>
            <NativeSelect
              id="vou-inv-status"
              className="h-9 bg-card"
              value={status}
              onChange={(e) => setStatus(e.target.value)}
            >
              <option value="">{t("common.all")}</option>
              {STATUSES.map((s) => (
                <option key={s} value={s}>
                  {t(`vouchers.status.${s}`)}
                </option>
              ))}
            </NativeSelect>
          </div>
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="flex items-center gap-2 text-2xl font-semibold tracking-tight text-foreground">
              <ReceiptText className="h-6 w-6 text-primary" />
              {t("vouchers.salesInvoicesTitle")}
            </h1>
            <p className="text-sm text-muted-foreground">{t("vouchers.salesInvoicesDesc")}</p>
          </div>
          <Button onClick={openCreate} disabled={busy}>
            <Plus className="mr-1 h-4 w-4" />
            {t("vouchers.newInvoice")}
          </Button>
        </div>

        <div className="overflow-hidden rounded-xl border border-border/80">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="text-xs uppercase tracking-wide">{t("vouchers.invoiceNo")}</TableHead>
                <TableHead className="text-xs uppercase tracking-wide">{t("vouchers.invoiceDate")}</TableHead>
                <TableHead className="text-xs uppercase tracking-wide">{t("vouchers.customerName")}</TableHead>
                <TableHead className="text-xs uppercase tracking-wide">{t("vouchers.customerPhone")}</TableHead>
                <TableHead className="text-right text-xs uppercase tracking-wide">{t("vouchers.totalAmount")}</TableHead>
                <TableHead className="text-xs uppercase tracking-wide">{t("common.status")}</TableHead>
                <TableHead className="w-[8.5rem] text-xs uppercase tracking-wide">{t("common.actions")}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {initialLoading ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                    <Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />
                    {t("common.loading")}
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="py-12 text-center text-muted-foreground">
                    {t("vouchers.emptyInvoices")}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">{row.invoice_no}</TableCell>
                    <TableCell>{row.invoice_date?.slice(0, 10)}</TableCell>
                    <TableCell>{row.customer_name || "—"}</TableCell>
                    <TableCell>{row.customer_phone || "—"}</TableCell>
                    <TableCell className="text-right tabular-nums">{fmtAmount(row.total_amount)}</TableCell>
                    <TableCell>
                      <Badge variant={statusVariant(row.status)} className="rounded-full px-2.5 capitalize">
                        {t(`vouchers.status.${row.status}`)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <CrudRowActions
                        disabled={busy}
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
        <DialogContent className="sm:max-w-lg" showCloseButton>
          <DialogHeader>
            <DialogTitle>
              {dialogMode === "create"
                ? t("vouchers.newInvoice")
                : dialogMode === "edit"
                  ? t("vouchers.editInvoice")
                  : t("vouchers.viewInvoice")}
            </DialogTitle>
            <DialogDescription>{t("vouchers.invoiceDialogDesc")}</DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="vou-ino">{t("vouchers.invoiceNo")}</Label>
              <Input
                id="vou-ino"
                value={form.invoice_no}
                disabled={readOnly}
                onChange={(e) => patch({ invoice_no: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vou-idate">{t("vouchers.invoiceDate")}</Label>
              <Input
                id="vou-idate"
                type="date"
                value={form.invoice_date}
                disabled={readOnly}
                onChange={(e) => patch({ invoice_date: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vou-cname">{t("vouchers.customerName")}</Label>
              <Input
                id="vou-cname"
                value={form.customer_name ?? ""}
                disabled={readOnly}
                onChange={(e) => patch({ customer_name: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vou-cphone">{t("vouchers.customerPhone")}</Label>
              <Input
                id="vou-cphone"
                value={form.customer_phone ?? ""}
                disabled={readOnly}
                onChange={(e) => patch({ customer_phone: e.target.value })}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vou-total">{t("vouchers.totalAmount")}</Label>
              <Input
                id="vou-total"
                type="number"
                min="0"
                step="0.01"
                value={form.total_amount ?? ""}
                disabled={readOnly}
                onChange={(e) =>
                  patch({ total_amount: e.target.value === "" ? null : Number(e.target.value) })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="vou-status">{t("common.status")}</Label>
              <NativeSelect
                id="vou-status"
                className="h-9 bg-card"
                value={form.status ?? "draft"}
                disabled={readOnly}
                onChange={(e) => patch({ status: e.target.value as FaSrSalesInvoiceStatus })}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    {t(`vouchers.status.${s}`)}
                  </option>
                ))}
              </NativeSelect>
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="vou-notes">{t("common.notes")}</Label>
              <Input
                id="vou-notes"
                value={form.notes ?? ""}
                disabled={readOnly}
                onChange={(e) => patch({ notes: e.target.value })}
              />
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>
              {readOnly ? t("common.close") : t("common.cancel")}
            </Button>
            {!readOnly ? (
              <Button type="button" disabled={busy} onClick={() => void save()}>
                {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
                {t("common.save")}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!deleteTarget} onOpenChange={(open) => !open && setDeleteTarget(null)}>
        <DialogContent className="sm:max-w-md" showCloseButton>
          <DialogHeader>
            <DialogTitle>{t("vouchers.deleteTitle")}</DialogTitle>
            <DialogDescription>
              {t("vouchers.deleteMsg", { code: deleteTarget?.invoice_no ?? "" })}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setDeleteTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busy}
              onClick={() => void confirmDelete()}
            >
              {busy ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
              {t("common.delete")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
