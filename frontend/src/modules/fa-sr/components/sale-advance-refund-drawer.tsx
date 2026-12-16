"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useFaSrAccountingMasters,
  useFaSrSaleAdvanceMutations,
  useFaSrSaleAdvanceRefundVr,
} from "@/modules/fa-sr/hooks";
import type {
  FaSrSaleAdvanceRefundInput,
  FaSrSaleAdvanceVoucher,
} from "@/modules/fa-sr/types";
import { SegmentedPillToggle } from "@/modules/fa-sr/components/segmented-pill-toggle";
import { formatMoney, parseAmountInput } from "@/modules/fa-sr/components/sales-invoice-model";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchableSelect } from "@/components/ui/searchable-select";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Loader2, Plus, Trash2, X } from "lucide-react";
import { trField } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface Props {
  voucher: FaSrSaleAdvanceVoucher | null;
  onClose: () => void;
  onSaved: () => void;
}

const inputCls = "h-9 text-sm";
const numCls = "h-9 text-sm text-right tabular-nums";

interface RefundLine {
  clientKey: string;
  amount: number | null;
  method: "Cash" | "Bank";
  bankCode: string | null;
  bankName: string | null;
  holderName: string | null;
  bankAccount: string | null;
  remark: string;
}

const emptyLine = (amount: number | null = null): RefundLine => ({
  clientKey: `r-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  amount,
  method: "Cash",
  bankCode: null,
  bankName: null,
  holderName: null,
  bankAccount: null,
  remark: "",
});

export function SaleAdvanceRefundDrawer({ voucher, onClose, onSaved }: Props) {
  const rendered = voucher !== null;
  const [visible, setVisible] = useState(false);
  const [refundDate, setRefundDate] = useState(new Date().toISOString().slice(0, 10));
  const [paymentVr, setPaymentVr] = useState("");
  const [lines, setLines] = useState<RefundLine[]>([emptyLine()]);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dirtyRef = useRef(false);

  const patchLine = (key: string, partial: Partial<RefundLine>) => {
    dirtyRef.current = true;
    setLines((ls) => ls.map((l) => (l.clientKey === key ? { ...l, ...partial } : l)));
  };

  const refundTotal = lines.reduce((s, l) => s + (l.amount ?? 0), 0);
  const balance = voucher?.balance_amount ?? 0;
  /** Refundable headroom left for a given line (its own amount excluded). */
  const lineAvailable = (key: string) =>
    Math.max(
      0,
      balance - lines.reduce((s, l) => s + (l.clientKey === key ? 0 : (l.amount ?? 0)), 0),
    );

  const { refundVoucher, loading: saving } = useFaSrSaleAdvanceMutations();
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");
  const { data: vrPreview } = useFaSrSaleAdvanceRefundVr(
    voucher?.branch_id ?? null,
    refundDate,
    rendered,
  );

  useEffect(() => {
    if (vrPreview?.payment_vr) {
      setPaymentVr(vrPreview.payment_vr);
    }
  }, [vrPreview]);

  const bankOptions = useMemo(
    () =>
      (bankRows ?? []).map((r) => ({
        value: r.bank_code!,
        label: `${r.bank_code} — ${r.bank_name ?? ""}`,
        searchKeywords: `${r.bank_code} ${r.bank_name ?? ""} ${r.holder_name ?? ""}`,
      })),
    [bankRows],
  );

  useEffect(() => {
    if (!voucher) return;
    setRefundDate(new Date().toISOString().slice(0, 10));
    setPaymentVr("");
    setLines([emptyLine(voucher.balance_amount > 0 ? voucher.balance_amount : null)]);
    dirtyRef.current = false;
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [voucher]);

  useEffect(() => {
    if (!visible) {
      const t = setTimeout(() => {
        if (!visible) onClose();
      }, 200);
      return () => clearTimeout(t);
    }
  }, [visible, onClose]);

  const save = async () => {
    if (!voucher) return;
    const total = lines.reduce((s, l) => s + (l.amount ?? 0), 0);
    if (lines.some((l) => !l.amount || l.amount <= 0)) {
      toast.error(trField("Refund Amount is required"));
      return;
    }
    if (total > voucher.balance_amount + 0.005) {
      toast.error(`${trField("Refund cannot exceed balance")} (${formatMoney(voucher.balance_amount)})`);
      return;
    }
    if (lines.some((l) => l.method === "Bank"
      && (!l.bankCode?.trim() || !l.bankName?.trim() || !l.holderName?.trim() || !l.bankAccount?.trim()))) {
      toast.error(trField(
        "Bank Code, Bank Name, Holder Name, and Bank Account are required when Method is Bank",
      ));
      return;
    }
    const payload: FaSrSaleAdvanceRefundInput = {
      refund_date: refundDate,
      payment_vr: paymentVr.trim() || null,
      lines: lines.map((l) => ({
        refund_amount: l.amount!,
        method: l.method,
        ...(l.method === "Bank"
          ? {
              bank_code: l.bankCode,
              bank_name: l.bankName,
              holder_name: l.holderName,
              bank_account: l.bankAccount,
            }
          : {}),
        remark: l.remark || null,
      })),
    };
    const res = await refundVoucher(voucher.id, payload);
    if (res) {
      dirtyRef.current = false;
      onSaved();
      setVisible(false);
    }
  };

  const requestClose = () => {
    if (dirtyRef.current) {
      setConfirmDiscard(true);
      return;
    }
    setVisible(false);
  };

  if (!rendered) return null;

  return (
    <div className="fixed inset-0 z-[60]">
      <div
        className={cn(
          "absolute inset-0 bg-black/40 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={requestClose}
      />
      <aside
        className={cn(
          "absolute inset-y-0 right-0 flex w-full max-w-md flex-col border-l border-border bg-background shadow-2xl transition-transform duration-200",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        <div className="flex items-center justify-between border-b border-border/80 px-5 py-4">
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">
              {trField("Refund Balance")}
            </p>
            <h2 className="text-lg font-semibold">{voucher.voucher_no}</h2>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={requestClose}
          >
            <X className="h-4 w-4" />
          </Button>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-3 gap-2 rounded-lg border border-border/70 bg-muted/30 p-3 text-sm">
            <div>
              <div className="text-[10px] text-muted-foreground">{trField("Receipt")}</div>
              <div className="font-medium tabular-nums">{formatMoney(voucher.total_receipt_amount)}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">{trField("Used")}</div>
              <div className="font-medium tabular-nums">{formatMoney(voucher.used_amount)}</div>
            </div>
            <div>
              <div className="text-[10px] text-muted-foreground">{trField("Balance")}</div>
              <div className="font-semibold tabular-nums text-emerald-600 dark:text-emerald-400">
                {formatMoney(voucher.balance_amount)}
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">
                {trField("Refund Date")} <span className="text-destructive">*</span>
              </Label>
              <Input
                type="date"
                className={inputCls}
                value={refundDate}
                onChange={(e) => { dirtyRef.current = true; setRefundDate(e.target.value); }}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">
                {trField("Payment Vr")} <span className="text-destructive">*</span>
              </Label>
              <div className="flex h-9 items-center rounded-md border border-border/60 bg-muted/40 px-3 font-mono text-sm">
                {paymentVr || "…"}
              </div>
            </div>
          </div>

          {lines.map((line, idx) => (
            <div
              key={line.clientKey}
              className="rounded-md border border-border/60 bg-card/40 p-3"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-semibold text-muted-foreground">
                  {trField("Payment")} #{idx + 1}
                </span>
                {lines.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground hover:text-destructive"
                    onClick={() =>
                      setLines((ls) => ls.filter((l) => l.clientKey !== line.clientKey))
                    }
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">
                    {trField("Refund Amount")} <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    className={numCls}
                    inputMode="decimal"
                    value={line.amount ?? ""}
                    onChange={(e) => {
                      const raw = parseAmountInput(e.target.value);
                      patchLine(line.clientKey, {
                        amount:
                          raw === null
                            ? null
                            : Math.min(raw, lineAvailable(line.clientKey)),
                      });
                    }}
                  />
                  <p className="text-[10px] text-muted-foreground">
                    {trField("Available")}: {formatMoney(lineAvailable(line.clientKey))}
                  </p>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{trField("Method")}</Label>
                  <SegmentedPillToggle
                    variant="wide"
                    value={line.method}
                    onChange={(v) => {
                      const m = v as "Cash" | "Bank";
                      patchLine(line.clientKey, {
                        method: m,
                        ...(m !== "Bank"
                          ? { bankCode: null, bankName: null, holderName: null, bankAccount: null }
                          : {}),
                      });
                    }}
                    options={[
                      { value: "Cash", label: trField("Cash") },
                      { value: "Bank", label: trField("Bank") },
                    ]}
                  />
                </div>
                {line.method === "Bank" ? (
                  <>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{trField("Bank Code")}</Label>
                      <SearchableSelect
                        value={line.bankCode ?? ""}
                        onChange={(v) => {
                          const bank = (bankRows ?? []).find((r) => r.bank_code === v);
                          patchLine(line.clientKey, {
                            bankCode: v || null,
                            bankName: bank?.bank_name ?? null,
                            holderName: bank?.holder_name ?? null,
                            bankAccount: bank?.account_no ?? null,
                          });
                        }}
                        options={bankOptions}
                        placeholder="—"
                        searchThreshold={4}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{trField("Bank Name")}</Label>
                      <div className="flex h-9 items-center rounded-md border border-border/60 bg-muted/40 px-3 text-sm">
                        {line.bankName ?? "—"}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{trField("Holder Name")}</Label>
                      <Input
                        className={inputCls}
                        value={line.holderName ?? ""}
                        onChange={(e) =>
                          patchLine(line.clientKey, { holderName: e.target.value || null })
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">{trField("Bank Account")}</Label>
                      <Input
                        className={inputCls}
                        value={line.bankAccount ?? ""}
                        onChange={(e) =>
                          patchLine(line.clientKey, { bankAccount: e.target.value || null })
                        }
                      />
                    </div>
                  </>
                ) : null}
                <div className="col-span-2 space-y-1">
                  <Label className="text-xs text-muted-foreground">{trField("Remark")}</Label>
                  <Input
                    className={inputCls}
                    value={line.remark}
                    onChange={(e) => patchLine(line.clientKey, { remark: e.target.value })}
                  />
                </div>
              </div>
            </div>
          ))}

          <div className="flex items-center justify-between">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                dirtyRef.current = true;
                setLines((ls) => [...ls, emptyLine()]);
              }}
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {trField("Add Line")}
            </Button>
            <div className="text-xs text-muted-foreground">
              {trField("Total")}:{" "}
              <span
                className={cn(
                  "font-semibold tabular-nums",
                  refundTotal > voucher.balance_amount + 0.005
                    ? "text-rose-600 dark:text-rose-400"
                    : "text-emerald-600 dark:text-emerald-400",
                )}
              >
                {formatMoney(refundTotal)}
              </span>
              {" / "}
              {trField("Balance")}:{" "}
              <span className="font-semibold tabular-nums text-foreground">
                {formatMoney(voucher.balance_amount)}
              </span>
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 shrink-0 border-t border-border/80 bg-card/60 px-5 py-3.5">
          <Button type="button" variant="outline" onClick={requestClose}>
            {trField("Cancel")}
          </Button>
          <Button
            type="button"
            onClick={save}
            disabled={saving || refundTotal > voucher.balance_amount + 0.005}
          >
            {saving ? <Loader2 className="mr-1.5 h-4 w-4 animate-spin" /> : null}
            {trField("Post Refund")}
          </Button>
        </div>
      </aside>
      <ConfirmDialog
        open={confirmDiscard}
        title={trField("Discard unsaved changes?")}
        description={trField("You have unsaved changes. Closing now will discard all entered information")}
        confirmText={trField("Discard Changes")}
        cancelText={trField("Keep Editing")}
        variant="warning"
        onConfirm={() => {
          setConfirmDiscard(false);
          dirtyRef.current = false;
          setVisible(false);
        }}
        onCancel={() => setConfirmDiscard(false)}
      />
    </div>
  );
}
