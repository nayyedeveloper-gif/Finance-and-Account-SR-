"use client";

import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { tStatic } from "@/lib/i18n/i18n-store";
import { Download, FileDown, FileSpreadsheet, Info, Loader2, Upload } from "lucide-react";
import type {
  FaSrInventoryImportPreflight,
  FaSrInventoryImportUnknown,
  FaSrInventoryMasterResolution,
} from "@/modules/fa-sr/types";

/** Shared Branch-style import / export actions used across F&A (SR). */
export function ImportExportButtons({
  disabled = false,
  busy = false,
  onDownloadTemplate,
  onImportFile,
  onPreflightImport,
  onExport,
}: {
  disabled?: boolean;
  /** True while an import/export request is in flight. */
  busy?: boolean;
  onDownloadTemplate: () => void | Promise<void>;
  onImportFile: (
    file: File,
    resolutions?: FaSrInventoryMasterResolution[],
  ) => void | boolean | Promise<void | boolean>;
  onPreflightImport?: (file: File) => Promise<FaSrInventoryImportPreflight | null>;
  onExport: () => void | Promise<void>;
}) {
  const t = tStatic;
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const [unknowns, setUnknowns] = useState<FaSrInventoryImportUnknown[] | null>(null);
  const [choices, setChoices] = useState<Record<string, Partial<FaSrInventoryMasterResolution>>>({});
  const fileRef = useRef<HTMLInputElement>(null);

  const locked = disabled || busy || importing;

  const close = () => {
    if (importing) return;
    setOpen(false);
    setFile(null);
    setUnknowns(null);
    setChoices({});
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleImport = async () => {
    if (!file) return;
    setImporting(true);
    try {
      if (onPreflightImport && unknowns === null) {
        const result = await onPreflightImport(file);
        if (!result) return;
        if (result.unknown_values.length > 0) {
          setUnknowns(result.unknown_values);
          setChoices(
            Object.fromEntries(
              result.unknown_values.map((item) => [
                `${item.field}|${item.raw_value}`,
                {
                  field: item.field,
                  raw_value: item.raw_value,
                  name: item.raw_value,
                  prefix: item.suggested_prefix ?? "",
                },
              ]),
            ),
          );
          return;
        }
      }

      const resolutions =
        unknowns?.map((item) => {
          const choice = choices[`${item.field}|${item.raw_value}`] ?? {};
          return {
            field: item.field,
            raw_value: item.raw_value,
            action: choice.action,
            ...(choice.master_id ? { master_id: choice.master_id } : {}),
            ...(choice.name ? { name: choice.name } : {}),
            ...(choice.prefix ? { prefix: choice.prefix } : {}),
          } as FaSrInventoryMasterResolution;
        }) ?? [];
      if (
        unknowns?.some((item) => {
          const choice = choices[`${item.field}|${item.raw_value}`];
          return !choice?.action
            || (choice.action === "map" && !choice.master_id)
            || (choice.action === "create" && (!choice.name?.trim()
              || (item.field === "density" && !choice.prefix?.trim())));
        })
      ) {
        return;
      }

      const imported = await onImportFile(file, resolutions);
      if (imported === false) return;
      setOpen(false);
      setFile(null);
      setUnknowns(null);
      setChoices({});
      if (fileRef.current) fileRef.current.value = "";
    } finally {
      setImporting(false);
    }
  };

  const updateChoice = (
    item: FaSrInventoryImportUnknown,
    patch: Partial<FaSrInventoryMasterResolution>,
  ) => {
    const key = `${item.field}|${item.raw_value}`;
    setChoices((current) => ({ ...current, [key]: { ...current[key], ...patch } }));
  };

  const fieldLabel = (field: string) =>
    field.split("_").map((part) => part.charAt(0).toUpperCase() + part.slice(1)).join(" ");

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          className="whitespace-nowrap"
          disabled={locked}
          onClick={() => onDownloadTemplate()}
        >
          <FileDown className="mr-1.5 h-4 w-4" />
          {t("faSr.downloadTemplateXlsx")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="whitespace-nowrap"
          disabled={locked}
          onClick={() => setOpen(true)}
        >
          <Upload className="mr-1.5 h-4 w-4" />
          {t("faSr.importExcel")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          className="whitespace-nowrap"
          disabled={locked}
          onClick={() => onExport()}
        >
          <Download className="mr-1.5 h-4 w-4" />
          {t("faSr.exportExcel")}
        </Button>
      </div>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          if (!next) close();
          else setOpen(true);
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-2xl" showCloseButton>
          <DialogHeader>
            <DialogTitle>
              {unknowns ? "Resolve Missing Master Data" : t("faSr.importExcelFileTitle")}
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-4 py-1">
            <div className="space-y-1.5">
              <Label htmlFor="fa-sr-import-file">{t("faSr.selectExcelFile")}</Label>
              <input
                ref={fileRef}
                id="fa-sr-import-file"
                type="file"
                accept=".xlsx,.xls,.csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,text/csv"
                className="block w-full cursor-pointer rounded-md border border-input bg-background px-3 py-2 text-sm file:mr-3 file:rounded-md file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-sm file:font-medium"
                disabled={importing}
                onChange={(e) => {
                  setFile(e.target.files?.[0] ?? null);
                  setUnknowns(null);
                  setChoices({});
                }}
              />
              <p className="text-xs text-muted-foreground">
                {t("faSr.importFileHint")}
              </p>
            </div>

            {unknowns ? (
              <div className="max-h-[42vh] space-y-3 overflow-y-auto rounded-lg border border-amber-300/70 bg-amber-50/60 p-3 dark:border-amber-900 dark:bg-amber-950/20">
                <p className="text-sm text-muted-foreground">
                  These values are not in this organization&apos;s Master Data. Map each one or explicitly create a master record before importing.
                </p>
                {unknowns.map((item) => {
                  const key = `${item.field}|${item.raw_value}`;
                  const choice = choices[key] ?? {};
                  return (
                    <div key={key} className="grid gap-2 rounded-md border border-border/70 bg-background p-3 md:grid-cols-[minmax(0,1fr)_12rem]">
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium">
                          {fieldLabel(item.field)}: <span className="font-normal">{item.raw_value}</span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          Excel sheet row{item.rows.length === 1 ? "" : "s"}: {item.rows.join(", ")}
                        </p>
                      </div>
                      <select
                        className="h-9 rounded-md border border-input bg-background px-2 text-sm"
                        value={choice.action ?? ""}
                        onChange={(event) =>
                          updateChoice(item, {
                            action: (event.target.value || undefined) as "map" | "create" | undefined,
                            master_id: undefined,
                          })
                        }
                        disabled={importing}
                      >
                        <option value="">Choose an action…</option>
                        <option value="map">Map to existing</option>
                        <option value="create">Create new in Master Data</option>
                      </select>
                      {choice.action === "map" ? (
                        <select
                          className="h-9 rounded-md border border-input bg-background px-2 text-sm md:col-start-2"
                          value={choice.master_id ?? ""}
                          onChange={(event) => updateChoice(item, { master_id: event.target.value })}
                          disabled={importing}
                        >
                          <option value="">Select a master record…</option>
                          {item.options.map((option) => (
                            <option key={option.id} value={option.id}>
                              {option.name}{option.prefix ? ` (${option.prefix})` : ""}
                            </option>
                          ))}
                        </select>
                      ) : null}
                      {choice.action === "create" ? (
                        <div className="grid gap-2 md:col-span-2 md:grid-cols-2">
                          <input
                            className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                            aria-label={`New ${fieldLabel(item.field)} name`}
                            value={choice.name ?? ""}
                            onChange={(event) => updateChoice(item, { name: event.target.value })}
                            placeholder="Master Data name"
                            disabled={importing}
                          />
                          {item.field === "density" ? (
                            <input
                              className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                              aria-label="Density prefix"
                              value={choice.prefix ?? ""}
                              onChange={(event) => updateChoice(item, { prefix: event.target.value })}
                              placeholder="Density prefix"
                              disabled={importing}
                            />
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}

            <div className="rounded-lg border border-primary/20 bg-primary/5 px-3 py-3">
              <div className="flex gap-2">
                <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                <div className="min-w-0 space-y-1">
                  <p className="text-sm font-medium text-foreground">
                    {t("faSr.importTemplateHintTitle")}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {t("faSr.importTemplateHintBody")}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                className="mt-3 w-full sm:w-auto"
                disabled={importing}
                onClick={() => onDownloadTemplate()}
              >
                <FileSpreadsheet className="mr-1.5 h-4 w-4" />
                {t("faSr.downloadTemplate")}
              </Button>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={close} disabled={importing}>
              {t("common.cancel")}
            </Button>
            <Button onClick={handleImport} disabled={importing || !file}>
              {importing ? (
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Upload className="mr-1.5 h-4 w-4" />
              )}
              {unknowns ? "Resolve and Import" : t("faSr.importExcelAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
