"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Plus } from "lucide-react";
import {
  useFaSrAccountingMasters,
  useFaSrAccountingMasterMutations,
  useFaSrAccountingMasterImportExport,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrAccountingMaster,
  FaSrAccountingMasterInput,
  FaSrAccountingMasterKind,
} from "@/modules/fa-sr/types";
import { CrudRowActions } from "@/modules/fa-sr/components/crud-row-actions";
import { ImportExportButtons } from "@/modules/fa-sr/components/import-export-buttons";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { tStatic } from "@/lib/i18n/i18n-store";

const ALL = "__all__";
const DR_CR_OPTIONS = ["Debit", "Credit"] as const;
const STATEMENT_OPTIONS = ["Balance Sheet", "P & L"] as const;

interface Field {
  key: keyof FaSrAccountingMasterInput;
  label: string;
  required?: boolean;
  max: number;
  options?: string[];
}

const CONFIG: Record<FaSrAccountingMasterKind, {
  title: string;
  description: string;
  unique: keyof FaSrAccountingMasterInput;
  fields: Field[];
}> = {
  "chart-of-accounts": {
    title: "nav.faSrChartOfAccounts",
    description: "faSr.chartOfAccountsDesc",
    unique: "account_id",
    fields: [
      { key: "dr_cr", label: "faSr.accountDrCr", required: true, max: 10, options: ["Debit", "Credit"] },
      { key: "statement", label: "faSr.accountStatement", required: true, max: 30, options: ["Balance Sheet", "P & L"] },
      { key: "account_type", label: "faSr.accountType", required: true, max: 120 },
      { key: "account_id", label: "faSr.accountId", required: true, max: 40 },
      { key: "account_name", label: "faSr.accountName", required: true, max: 255 },
      { key: "cash_flow", label: "faSr.accountCashFlow", max: 255 },
      { key: "remark", label: "faSr.accountRemark", max: 2000 },
    ],
  },
  "bank-accounts": {
    title: "nav.faSrBankAccounts",
    description: "faSr.bankAccountsDesc",
    unique: "bank_code",
    fields: [
      { key: "bank_code", label: "faSr.bankCode", required: true, max: 40 },
      { key: "bank_name", label: "faSr.bankName", required: true, max: 255 },
      { key: "holder_name", label: "faSr.bankHolderName", required: true, max: 255 },
      { key: "account_no", label: "faSr.bankAccountNo", max: 120 },
      { key: "remark", label: "faSr.accountRemark", max: 2000 },
    ],
  },
};

type Mode = "create" | "edit" | "view";

export function AccountingMaster({ kind }: { kind: FaSrAccountingMasterKind }) {
  const t = tStatic;
  const config = CONFIG[kind];
  const isCoa = kind === "chart-of-accounts";
  const isBank = kind === "bank-accounts";
  const [draftSearch, setDraftSearch] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    const timer = window.setTimeout(() => setSearch(draftSearch.trim()), 300);
    return () => window.clearTimeout(timer);
  }, [draftSearch]);
  const [drCr, setDrCr] = useState(ALL);
  const [statement, setStatement] = useState(ALL);
  const [accountType, setAccountType] = useState(ALL);
  const [accountTypeOptions, setAccountTypeOptions] = useState<string[]>([]);
  const [bankName, setBankName] = useState(ALL);
  const [bankNameOptions, setBankNameOptions] = useState<string[]>([]);
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<Mode>("create");
  const [editing, setEditing] = useState<FaSrAccountingMaster | null>(null);
  const [form, setForm] = useState<FaSrAccountingMasterInput>({});
  const [errors, setErrors] = useState<Partial<Record<keyof FaSrAccountingMasterInput, string>>>({});
  const [deleteTarget, setDeleteTarget] = useState<FaSrAccountingMaster | null>(null);
  const listParams = useMemo(() => {
    const params: {
      search?: string;
      dr_cr?: string;
      statement?: string;
      account_type?: string;
      bank_name?: string;
    } = {};
    if (search) params.search = search;
    if (isCoa) {
      if (drCr !== ALL) params.dr_cr = drCr;
      if (statement !== ALL) params.statement = statement;
      if (accountType !== ALL) params.account_type = accountType;
    }
    if (isBank && bankName !== ALL) params.bank_name = bankName;
    return params;
  }, [search, isCoa, isBank, drCr, statement, accountType, bankName]);
  const { data, initialLoading, error, refetch } = useFaSrAccountingMasters(kind, listParams);
  const { createAccount, updateAccount, deleteAccount, loading } = useFaSrAccountingMasterMutations(kind);
  const { downloadTemplate, exportFile, importFile, busy: ioBusy } = useFaSrAccountingMasterImportExport(kind);
  const rows = data ?? [];
  const busy = loading || ioBusy;
  const readOnly = mode === "view";
  const hasActiveFilters = Boolean(
    search
    || (isCoa && (drCr !== ALL || statement !== ALL || accountType !== ALL))
    || (isBank && bankName !== ALL),
  );

  useEffect(() => {
    if (!isCoa || !rows.length) return;
    setAccountTypeOptions((prev) => {
      const next = new Set(prev);
      for (const row of rows) {
        const value = row.account_type?.trim();
        if (value) next.add(value);
      }
      return [...next].sort((a, b) => a.localeCompare(b));
    });
  }, [isCoa, rows]);

  useEffect(() => {
    if (!isBank || !rows.length) return;
    setBankNameOptions((prev) => {
      const next = new Set(prev);
      for (const row of rows) {
        const value = row.bank_name?.trim();
        if (value) next.add(value);
      }
      return [...next].sort((a, b) => a.localeCompare(b));
    });
  }, [isBank, rows]);

  const clearFilters = () => {
    setDraftSearch("");
    setSearch("");
    setDrCr(ALL);
    setStatement(ALL);
    setAccountType(ALL);
    setBankName(ALL);
  };

  const exportQuery = useMemo(() => {
    const query: Record<string, string> = {};
    if (search) query.search = search;
    if (isCoa) {
      if (drCr !== ALL) query.dr_cr = drCr;
      if (statement !== ALL) query.statement = statement;
      if (accountType !== ALL) query.account_type = accountType;
    }
    if (isBank && bankName !== ALL) query.bank_name = bankName;
    return query;
  }, [search, isCoa, isBank, drCr, statement, accountType, bankName]);

  const openWith = (nextMode: Mode, row: FaSrAccountingMaster | null) => {
    setMode(nextMode);
    setEditing(row);
    setForm(Object.fromEntries(config.fields.map(({ key }) => [key, row?.[key] ?? ""])));
    setErrors({});
    setOpen(true);
  };

  const save = async () => {
    const input: FaSrAccountingMasterInput = {};
    const nextErrors: typeof errors = {};
    for (const field of config.fields) {
      const value = (form[field.key] ?? "").trim();
      input[field.key] = value;
      if (field.required && !value) {
        nextErrors[field.key] = t("faSr.vRequired", { field: t(field.label) });
      } else if (value.length > field.max) {
        nextErrors[field.key] = t("faSr.vMaxLength", { field: t(field.label), max: field.max });
      }
    }
    const code = input[config.unique];
    if (code && rows.some((row) => row.id !== editing?.id && row[config.unique] === code)) {
      nextErrors[config.unique] = t("faSr.vAccountingDuplicate", { value: code });
    }
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    const saved = editing ? await updateAccount(editing.id, input) : await createAccount(input);
    if (saved) {
      setOpen(false);
      await refetch();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    const deleted = await deleteAccount(deleteTarget.id);
    if (deleted) {
      setDeleteTarget(null);
      await refetch();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <Link href="/dashboard/fa-sr/master" className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="h-4 w-4" />
          {t("faSr.backToMasterData")}
        </Link>
        <ImportExportButtons
          disabled={busy}
          onDownloadTemplate={downloadTemplate}
          onImportFile={async (file) => { if (await importFile(file)) await refetch(); }}
          onExport={() => exportFile("xlsx", exportQuery)}
        />
      </div>
      <div className="rounded-xl border border-border/80 bg-card/40 p-4">
        <div className={`grid gap-3 ${isCoa ? "sm:grid-cols-2 lg:grid-cols-4" : isBank ? "sm:grid-cols-2" : ""}`}>
          <div className="space-y-1.5">
            <Label htmlFor={`${kind}-search`}>{t("common.search")}</Label>
            <Input
              id={`${kind}-search`}
              value={draftSearch}
              placeholder={isCoa ? t("faSr.filterSearchPlaceholder") : t(config.title)}
              onChange={(event) => setDraftSearch(event.target.value)}
            />
          </div>
          {isCoa ? (
            <>
              <div className="space-y-1.5">
                <Label htmlFor={`${kind}-dr-cr`}>{t("faSr.debitCredit")}</Label>
                <Select value={drCr} onValueChange={setDrCr} disabled={busy}>
                  <SelectTrigger id={`${kind}-dr-cr`} className="w-full bg-background">
                    <SelectValue placeholder={t("faSr.filterAll")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>{t("faSr.filterAll")}</SelectItem>
                    {DR_CR_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>{option}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${kind}-statement`}>{t("faSr.statementType")}</Label>
                <Select value={statement} onValueChange={setStatement} disabled={busy}>
                  <SelectTrigger id={`${kind}-statement`} className="w-full bg-background">
                    <SelectValue placeholder={t("faSr.filterAll")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>{t("faSr.filterAll")}</SelectItem>
                    {STATEMENT_OPTIONS.map((option) => (
                      <SelectItem key={option} value={option}>{option === "Balance Sheet" ? "BS" : "P&L"}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor={`${kind}-account-type`}>{t("faSr.accountType")}</Label>
                <Select value={accountType} onValueChange={setAccountType} disabled={busy}>
                  <SelectTrigger id={`${kind}-account-type`} className="w-full bg-background">
                    <SelectValue placeholder={t("faSr.filterAll")} />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL}>{t("faSr.filterAll")}</SelectItem>
                    {accountTypeOptions.map((option) => (
                      <SelectItem key={option} value={option}>{option}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </>
          ) : null}
          {isBank ? (
            <div className="space-y-1.5">
              <Label htmlFor={`${kind}-bank-name`}>{t("faSr.bankName")}</Label>
              <Select value={bankName} onValueChange={setBankName} disabled={busy}>
                <SelectTrigger id={`${kind}-bank-name`} className="w-full bg-background">
                  <SelectValue placeholder={t("faSr.filterAll")} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={ALL}>{t("faSr.filterAll")}</SelectItem>
                  {bankNameOptions.map((option) => (
                    <SelectItem key={option} value={option}>{option}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : null}
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{t("faSr.filterFoundCount", { count: rows.length })}</p>
          {hasActiveFilters ? (
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={clearFilters}>
              {t("faSr.clearFilters")}
            </Button>
          ) : null}
        </div>
      </div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t(config.title)}</h1>
          <p className="text-sm text-muted-foreground">{t(config.description)}</p>
        </div>
        <Button disabled={busy} onClick={() => openWith("create", null)}>
          <Plus className="mr-1 h-4 w-4" />{t("common.add")}
        </Button>
      </div>
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
      <div className="overflow-hidden rounded-xl border border-border/80">
        <Table>
          <TableHeader>
            <TableRow>
              {config.fields.map((field) => <TableHead key={field.key} className="whitespace-nowrap text-xs uppercase tracking-wide">{t(field.label)}</TableHead>)}
              <TableHead className="w-[8.5rem] text-xs uppercase tracking-wide">{t("common.actions")}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {initialLoading || !rows.length ? (
              <TableRow>
                <TableCell colSpan={config.fields.length + 1} className="py-12 text-center text-muted-foreground">
                  {initialLoading ? <><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />{t("common.loading")}</> : t("common.noData")}
                </TableCell>
              </TableRow>
            ) : rows.map((row) => (
              <TableRow key={row.id}>
                {config.fields.map((field) => <TableCell key={field.key} className="min-w-32 whitespace-pre-wrap">{row[field.key] ?? ""}</TableCell>)}
                <TableCell>
                  <CrudRowActions
                    permModule="fa_sr.master_data"
                    disabled={busy}
                    viewLabel={`${t("common.view")} ${row[config.unique]}`}
                    editLabel={`${t("common.edit")} ${row[config.unique]}`}
                    deleteLabel={`${t("common.delete")} ${row[config.unique]}`}
                    onView={() => openWith("view", row)}
                    onEdit={() => openWith("edit", row)}
                    onDelete={() => setDeleteTarget(row)}
                  />
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <Dialog open={open} onOpenChange={(next) => { if (!busy) setOpen(next); }}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl" showCloseButton>
          <DialogHeader>
            <DialogTitle>{t(mode === "create" ? "common.add" : mode === "edit" ? "common.edit" : "common.view")} {t(config.title)}</DialogTitle>
            <DialogDescription>{t(config.description)}</DialogDescription>
          </DialogHeader>
          <form noValidate onSubmit={(event) => { event.preventDefault(); if (!readOnly && !busy) void save(); }}>
            <fieldset disabled={readOnly || busy} className="grid gap-4 border-0 p-0 sm:grid-cols-2">
              {config.fields.map((field) => {
                const id = `${kind}-${field.key}`;
                return (
                  <div key={field.key} className={field.key === "remark" ? "space-y-1.5 sm:col-span-2" : "space-y-1.5"}>
                    <Label htmlFor={id}>{t(field.label)}{field.required ? <span className="text-destructive"> *</span> : null}</Label>
                    {field.options ? (
                      <select
                        id={id}
                        className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                        value={form[field.key] ?? ""}
                        aria-invalid={!!errors[field.key]}
                        aria-describedby={errors[field.key] ? `${id}-error` : undefined}
                        onChange={(event) => { setForm({ ...form, [field.key]: event.target.value }); setErrors({ ...errors, [field.key]: undefined }); }}
                      >
                        <option value="">—</option>
                        {field.options.map((option) => <option key={option} value={option}>{option}</option>)}
                      </select>
                    ) : (
                      <Input
                        id={id}
                        type="text"
                        maxLength={field.max}
                        value={form[field.key] ?? ""}
                        aria-invalid={!!errors[field.key]}
                        aria-describedby={errors[field.key] ? `${id}-error` : undefined}
                        onChange={(event) => { setForm({ ...form, [field.key]: event.target.value }); setErrors({ ...errors, [field.key]: undefined }); }}
                      />
                    )}
                    {errors[field.key] ? <p id={`${id}-error`} className="text-xs text-destructive">{errors[field.key]}</p> : null}
                  </div>
                );
              })}
            </fieldset>
            <DialogFooter className="mt-5">
              <Button type="button" variant="outline" disabled={busy} onClick={() => setOpen(false)}>{t(readOnly ? "common.close" : "common.cancel")}</Button>
              {readOnly ? <Button type="button" onClick={() => openWith("edit", editing)}>{t("common.edit")}</Button> : (
                <Button type="submit" disabled={busy}>{loading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}{t(mode === "create" ? "common.create" : "common.save")}</Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!deleteTarget} onOpenChange={(next) => { if (!next && !busy) setDeleteTarget(null); }}>
        <DialogContent className="sm:max-w-sm" showCloseButton>
          <DialogHeader>
            <DialogTitle>{t("common.confirmDelete")}</DialogTitle>
            <DialogDescription>{t("common.confirmDeleteMsg")} <span className="font-medium">{deleteTarget?.[config.unique]}</span></DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" disabled={busy} onClick={() => setDeleteTarget(null)}>{t("common.cancel")}</Button>
            <Button variant="destructive" disabled={busy} onClick={confirmDelete}>{loading ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : null}{t("common.delete")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
