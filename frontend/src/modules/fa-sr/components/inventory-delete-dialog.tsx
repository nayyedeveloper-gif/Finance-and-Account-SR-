"use client";

import { useEffect, useRef, useState } from "react";
import { AlertTriangle, Loader2, Trash2 } from "lucide-react";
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
import type { FaSrInventoryDeleteCheck } from "@/modules/fa-sr/hooks";

type InventoryDeleteDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Item code shown in the prompt and required for confirmation. */
  itemCode?: string | null;
  busy?: boolean;
  /** Backend dependency check — fired when the dialog opens. */
  check: () => Promise<FaSrInventoryDeleteCheck>;
  /** Super Admin: still allowed to delete when dependencies exist (type-to-confirm). */
  canForce?: boolean;
  onConfirm: () => void | Promise<void>;
};

/**
 * Smart delete confirmation:
 * - Case A (transfers/sales/adjustments/GIA exist) → amber block, delete disabled.
 * - Case B (clean mistake entry) → requires typing the item code to delete.
 */
export function InventoryDeleteDialog({
  open,
  onOpenChange,
  itemCode,
  busy = false,
  check,
  canForce = false,
  onConfirm,
}: InventoryDeleteDialogProps) {
  const { t } = useI18n();
  const [deps, setDeps] = useState<FaSrInventoryDeleteCheck | null>(null);
  const [checking, setChecking] = useState(false);
  const [confirmText, setConfirmText] = useState("");
  const checkRef = useRef(check);
  checkRef.current = check;
  const code = itemCode?.trim() ?? "";

  useEffect(() => {
    if (!open) return;
    setDeps(null);
    setConfirmText("");
    setChecking(true);
    checkRef.current()
      .then(setDeps)
      .catch(() => setDeps(null))
      .finally(() => setChecking(false));
  }, [open]);

  const parts: string[] = [];
  if (deps) {
    if (deps.extra_movements_count > 0) {
      parts.push(t("faSr.depMovements", { count: deps.extra_movements_count }));
    }
    if (deps.adjustments_count > 0) {
      parts.push(t("faSr.depAdjustments", { count: deps.adjustments_count }));
    }
    if (deps.gia_cards_count > 0) {
      parts.push(t("faSr.depGia", { count: deps.gia_cards_count }));
    }
  }
  const blocked = deps !== null && !deps.deletable;
  const hardBlocked = blocked && !canForce;
  const confirmMatch = code !== "" && confirmText.trim() === code;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy && !checking) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-sm" showCloseButton>
        <DialogHeader>
          <DialogTitle>
            {hardBlocked
              ? t("faSr.cannotDelete", { code })
              : t("common.confirmDelete")}
          </DialogTitle>
          {!hardBlocked ? (
            <DialogDescription>
              {blocked && canForce
                ? t("faSr.forceDeleteMsg")
                : t("faSr.delConfirmMsg")}{" "}
              <span className="font-medium text-foreground">{code}</span>
            </DialogDescription>
          ) : null}
        </DialogHeader>

        {checking ? (
          <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            {t("faSr.checkingDelete")}
          </div>
        ) : null}

        {blocked ? (
          <div className="flex items-start gap-2.5 rounded-md border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/10 dark:text-amber-300">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <p>{t("faSr.delBlockedMsg", { details: parts.join(", ") })}</p>
          </div>
        ) : null}

        {deps && !hardBlocked ? (
          <div className="space-y-2">
            {deps.is_last_row_for_code ? (
              <p className="text-xs text-muted-foreground">
                {t("faSr.lastRowWarn")}
              </p>
            ) : null}
            <Label className="text-xs">{t("faSr.typeToConfirm", { code })}</Label>
            <Input
              value={confirmText}
              onChange={(e) => setConfirmText(e.target.value)}
              placeholder={code}
              disabled={busy}
              autoComplete="off"
            />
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
            disabled={busy || checking || !deps || hardBlocked || !confirmMatch}
            onClick={() => void onConfirm()}
          >
            {busy ? (
              <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
            ) : (
              <Trash2 className="mr-1.5 h-4 w-4" />
            )}
            {t("faSr.permanentlyDelete")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
