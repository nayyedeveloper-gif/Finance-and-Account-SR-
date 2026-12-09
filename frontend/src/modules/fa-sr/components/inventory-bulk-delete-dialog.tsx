"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/lib/i18n/i18n-store";
import type { FaSrInventoryBulkCheckItem } from "@/modules/fa-sr/hooks";

/**
 * Floating bulk-action pill — appears once at least one table row is checked.
 * Rendered fixed near the bottom-center of the viewport.
 */
export function InventoryBulkActionBar({
  count,
  busy = false,
  onClear,
  onExport,
  onDelete,
  onRestore,
  onPermanentDelete,
}: {
  count: number;
  busy?: boolean;
  onClear: () => void;
  onExport?: () => void | Promise<void>;
  /** Omit for read-only tables (e.g. transfer history) — no delete affordance. */
  onDelete?: () => void;
  /** Deleted view: restore the selected archived rows. */
  onRestore?: () => void;
  /** Deleted view, super admin: purge the selected rows forever. */
  onPermanentDelete?: () => void;
}) {
  const { t } = useI18n();
  if (count === 0) return null;

  return (
    <div className="fixed bottom-6 left-1/2 z-50 -translate-x-1/2">
      <div className="flex items-center gap-1 rounded-full border border-border/70 bg-card/95 px-4 py-2 shadow-xl backdrop-blur">
        <span className="px-1 text-sm font-medium tabular-nums">
          {t("faSr.selectedCount", { count })}
        </span>
        <span className="mx-1 h-4 w-px bg-border" />
        <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClear}>
          {t("faSr.clearSelection")}
        </Button>
        {onExport ? (
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={() => void onExport()}>
            <Download className="mr-1.5 h-4 w-4" />
            {t("faSr.exportSelected")}
          </Button>
        ) : null}
        {onRestore ? (
          <Button type="button" variant="outline" size="sm" disabled={busy} onClick={onRestore}>
            <RotateCcw className="mr-1.5 h-4 w-4" />
            {t("faSr.restoreSelected", { count })}
          </Button>
        ) : null}
        {onPermanentDelete ? (
          <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={onPermanentDelete}>
            <Trash2 className="mr-1.5 h-4 w-4" />
            {t("faSr.purgeSelected", { count })}
          </Button>
        ) : null}
        {onDelete ? (
          <Button type="button" variant="destructive" size="sm" disabled={busy} onClick={onDelete}>
            <Trash2 className="mr-1.5 h-4 w-4" />
            {t("faSr.deleteSelected")}
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function reasonParts(item: FaSrInventoryBulkCheckItem, t: (k: string, p?: Record<string, string | number>) => string): string[] {
  const parts: string[] = [];
  const mt = item.movement_types ?? {};
  const transfers = (mt.transfer_out ?? 0) + (mt.transfer_in ?? 0);
  const sales = mt.sale ?? 0;
  if (transfers > 0) parts.push(t("faSr.reasonTransfer", { count: transfers }));
  if (sales > 0) parts.push(t("faSr.reasonSale"));
  const other = item.extra_movements_count - transfers - sales;
  if (other > 0) parts.push(t("faSr.reasonMovements", { count: other }));
  if (item.adjustments_count > 0) parts.push(t("faSr.reasonAdjustment", { count: item.adjustments_count }));
  if (item.gia_cards_count > 0) parts.push(t("faSr.reasonGia", { count: item.gia_cards_count }));
  return parts;
}

type InventoryBulkDeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Currently selected row ids (snapshot when the dialog opens). */
  ids: string[];
  busy?: boolean;
  /** Super Admin: may force-include protected rows. */
  canForce?: boolean;
  /** Backend bulk dependency check — fired when the dialog opens. */
  check: (ids: string[]) => Promise<FaSrInventoryBulkCheckItem[]>;
  onConfirm: (ids: string[], force: boolean) => void | Promise<void>;
};

/**
 * Two-bucket bulk delete confirmation:
 * - "Ready to delete" rows (no linked transfers/sales/adjustments/GIA).
 * - "Skipped — Protected" rows with per-row reasons; never silently dropped.
 * Type DELETE to enable the red button; disabled entirely when 0 eligible.
 */
export function InventoryBulkDeleteDialog({
  open,
  onOpenChange,
  ids,
  busy = false,
  canForce = false,
  check,
  onConfirm,
}: InventoryBulkDeleteDialogProps) {
  const { t } = useI18n();
  const [items, setItems] = useState<FaSrInventoryBulkCheckItem[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const [includeProtected, setIncludeProtected] = useState(false);
  const checkRef = useRef(check);
  checkRef.current = check;
  const idsRef = useRef(ids);
  idsRef.current = ids;

  useEffect(() => {
    if (!open) return;
    setItems(null);
    setConfirmText("");
    setIncludeProtected(false);
    setChecking(true);
    checkRef.current(idsRef.current)
      .then(setItems)
      .catch(() => setItems([]))
      .finally(() => setChecking(false));
  }, [open]);

  const eligible = (items ?? []).filter((i) => i.deletable);
  const protectedRows = (items ?? []).filter((i) => !i.deletable);
  const forced = canForce && includeProtected;
  const targetIds = forced
    ? (items ?? []).map((i) => i.id)
    : eligible.map((i) => i.id);
  const targetCount = targetIds.length;
  const total = items?.length ?? ids.length;
  const confirmMatch = confirmText.trim() === "DELETE";

  const codePreview = eligible
    .map((i) => i.item_code?.trim())
    .filter((c): c is string => !!c);
  const preview = codePreview.slice(0, 4).join(", ");
  const moreCount = codePreview.length - 4;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy && !checking) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton>
        <DialogHeader>
          <DialogTitle>
            {t("faSr.bulkDeleteTitle", { count: targetCount, total })}
          </DialogTitle>
          <DialogDescription>{t("faSr.bulkDeleteDesc")}</DialogDescription>
        </DialogHeader>

        {checking ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("faSr.checkingDelete")}
          </div>
        ) : null}

        {!checking && items !== null ? (
          <div className="space-y-3">
            {eligible.length > 0 ? (
              <div className="rounded-md border border-emerald-300 bg-emerald-50 px-3 py-2.5 text-sm text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/10 dark:text-emerald-300">
                <div className="flex items-start gap-2.5">
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <p className="font-medium">{t("faSr.bulkReadyTitle", { count: forced ? total : eligible.length })}</p>
                    <p className="mt-0.5 text-xs opacity-80">{t("faSr.bulkReadyMsg")}</p>
                    {preview ? (
                      <p className="mt-1 text-xs">
                        {t("faSr.bulkCodes")} {preview}
                        {moreCount > 0 ? ` ${t("faSr.moreCount", { count: moreCount })}` : ""}
                      </p>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {protectedRows.length > 0 && !forced ? (
              <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div className="min-w-0">
                    <p className="font-medium">{t("faSr.bulkSkippedTitle", { count: protectedRows.length })}</p>
                    <ul className="mt-1 space-y-1 text-xs">
                      {protectedRows.map((row) => (
                        <li key={row.id} className="break-words">
                          <span className="font-medium">{row.item_code?.trim() || row.id}</span>
                          {" — "}
                          {reasonParts(row, t).join(", ") || t("faSr.reasonGeneric")}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>
            ) : null}

            {canForce && protectedRows.length > 0 ? (
              <label className="flex items-start gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-slate-600"
                  checked={includeProtected}
                  disabled={busy}
                  onChange={(e) => setIncludeProtected(e.target.checked)}
                />
                <span>{t("faSr.forceIncludeProtected", { count: protectedRows.length })}</span>
              </label>
            ) : null}

            {eligible.length === 0 && !forced ? (
              <p className="text-xs text-muted-foreground">{t("faSr.bulkNoneEligible")}</p>
            ) : null}

            {targetCount > 0 ? (
              <div className="space-y-2">
                <Label className="text-xs">
                  {t("faSr.bulkTypeDelete", { count: targetCount })}
                </Label>
                <Input
                  value={confirmText}
                  onChange={(e) => setConfirmText(e.target.value)}
                  placeholder="DELETE"
                  disabled={busy}
                  autoComplete="off"
                />
              </div>
            ) : null}
          </div>
        ) : null}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy || checking || targetCount === 0 || !confirmMatch}
            onClick={() => void onConfirm(targetIds, forced)}
          >
            {busy ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="mr-1.5 h-4 w-4" />
            )}
            {t("faSr.deleteNRows", { count: targetCount })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

type InventoryPermanentDeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Item codes (or ids as fallback) of the rows about to be purged. */
  labels: string[];
  count: number;
  busy?: boolean;
  onConfirm: () => void | Promise<void>;
};

/**
 * Irreversible purge confirmation for archived rows — type DELETE to enable.
 * No dependency check: archived rows are already isolated, and purging takes
 * their cascade-stamped code records (adjustments/GIA) with them.
 */
export function InventoryPermanentDeleteDialog({
  open,
  onOpenChange,
  labels,
  count,
  busy = false,
  onConfirm,
}: InventoryPermanentDeleteDialogProps) {
  const { t } = useI18n();
  const [confirmText, setConfirmText] = useState("");

  useEffect(() => {
    if (open) setConfirmText("");
  }, [open]);

  const confirmMatch = confirmText.trim() === "DELETE";
  const preview = labels.slice(0, 5).join(", ");
  const moreCount = labels.length - 5;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md" showCloseButton>
        <DialogHeader>
          <DialogTitle>{t("faSr.purgeTitle", { count })}</DialogTitle>
          <DialogDescription>{t("faSr.purgeDesc")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-3">
          <div className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-sm">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
              <div className="min-w-0">
                <p className="font-medium text-destructive">
                  {t("faSr.purgeWarning", { count })}
                </p>
                {preview ? (
                  <p className="mt-1 break-words text-xs text-muted-foreground">
                    {t("faSr.bulkCodes")} {preview}
                    {moreCount > 0 ? ` ${t("faSr.moreCount", { count: moreCount })}` : ""}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-xs">{t("faSr.bulkTypeDelete", { count })}</Label>
            <Input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder="DELETE"
              disabled={busy}
              autoComplete="off"
            />
          </div>
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {t("common.cancel")}
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={busy || count === 0 || !confirmMatch}
            onClick={() => void onConfirm()}
          >
            {busy ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="mr-1.5 h-4 w-4" />
            )}
            {t("faSr.purgeNRows", { count })}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
