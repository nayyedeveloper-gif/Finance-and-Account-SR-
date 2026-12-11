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
import { useI18n } from "@/lib/i18n/i18n-store";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, Download, FileDown, FileSpreadsheet, Info, Loader2, Upload } from "lucide-react";

/** Shared Branch-style import / export actions used across F&A (SR). */
export function ImportExportButtons({
  disabled = false,
  busy = false,
  onDownloadTemplate,
  onImportFile,
  onExport,
}: {
  disabled?: boolean;
  /** True while an import/export request is in flight. */
  busy?: boolean;
  onDownloadTemplate: () => void | Promise<void>;
  onImportFile: (file: File) => void | Promise<void>;
  onExport: () => void | Promise<void>;
}) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [importing, setImporting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const locked = disabled || busy || importing;

  const close = () => {
    if (importing) return;
    setOpen(false);
    setFile(null);
    if (fileRef.current) fileRef.current.value = "";
  };

  const handleImport = async () => {
    if (!file) return;
    setImporting(true);
    try {
      await onImportFile(file);
      setOpen(false);
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
    } finally {
      setImporting(false);
    }
  };

  return (
    <>
      <div className="lg:hidden">
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button variant="outline" size="sm" disabled={locked}>
                <FileSpreadsheet className="mr-1.5 h-4 w-4" />
                Excel
                <ChevronDown className="ml-1.5 h-4 w-4" />
              </Button>
            }
          />
          <DropdownMenuContent align="end">
            <DropdownMenuItem onClick={() => void onDownloadTemplate()}>
              <FileDown className="mr-1.5 h-4 w-4" />
              {t("faSr.downloadTemplateXlsx")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => setOpen(true)}>
              <Upload className="mr-1.5 h-4 w-4" />
              {t("faSr.importExcel")}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={() => void onExport()}>
              <Download className="mr-1.5 h-4 w-4" />
              {t("faSr.exportExcel")}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="hidden flex-wrap items-center gap-2 lg:flex">
        <Button
          variant="outline"
          size="sm"
          disabled={locked}
          onClick={() => onDownloadTemplate()}
        >
          <FileDown className="mr-1.5 h-4 w-4" />
          {t("faSr.downloadTemplateXlsx")}
        </Button>
        <Button
          variant="outline"
          size="sm"
          disabled={locked}
          onClick={() => setOpen(true)}
        >
          <Upload className="mr-1.5 h-4 w-4" />
          {t("faSr.importExcel")}
        </Button>
        <Button
          variant="outline"
          size="sm"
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
        <DialogContent className="sm:max-w-lg" showCloseButton>
          <DialogHeader>
            <DialogTitle>{t("faSr.importExcelFileTitle")}</DialogTitle>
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
                onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              />
              <p className="text-xs text-muted-foreground">
                {t("faSr.importFileHint")}
              </p>
            </div>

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
              {t("faSr.importExcelAction")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
