"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  useFaSrAccountingMasters,
  useFaSrSaleAdvanceMutations,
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
import { Loader2, X } from "lucide-react";
import { trField, useI18n } from "@/lib/i18n/i18n-store";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface Props {
  voucher: FaSrSaleAdvanceVoucher | null;
  onClose: () => void;
  onSaved: () => void;
}

const inputCls = "h-9 text-sm";
const numCls = "h-9 text-sm text-right tabular-nums";

export function SaleAdvanceRefundDrawer({ voucher, onClose, onSaved }: Props) {
  useI18n();
  const rendered = voucher !== null;
  const [visible, setVisible] = useState(false);
  const [refundDate, setRefundDate] = useState(new Date().toISOString().slice(0, 10));
  const [amount, setAmount] = useState<number | null>(null);
  const [method, setMethod] = useState<"Cash" | "Bank">("Cash");
  const [bankCode, setBankCode] = useState<string | null>(null);
  const [bankName, setBankName] = useState<string | null>(null);
  const [holderName, setHolderName] = useState<string | null>(null);
  const [bankAccount, setBankAccount] = useState<string | null>(null);
  const [remark, setRemark] = useState("");
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const dirtyRef = useRef(false);

  const { refundVoucher, loading: saving } = useFaSrSaleAdvanceMutations();
  const { data: bankRows } = useFaSrAccountingMasters("bank-accounts");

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
    setAmount(voucher.balance_amount > 0 ? voucher.balance_amount : null);
    setMethod("Cash");
    setBankCode(null);
    setBankName(null);
    setHolderName(null);
    setBankAccount(null);
    setRemark("");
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
    const amt = amount ?? 0;
    if (amt <= 0) {
      toast.error(trField("Refund Amount is required"));
      return;
    }
    if (amt > voucher.balance_amount + 0.005) {
      toast.error(`${trField("Refund cannot exceed balance")} (${formatMoney(voucher.balance_amount)})`);
      return;
    }
    const payload: FaSrSaleAdvanceRefundInput = {
      refund_date: refundDate,
      refund_amount: amt,
      method,
      ...(method === "Bank"
        ? {
            bank_code: bankCode,
            bank_name: bankName,
            holder_name: holderName,
            bank_account: bankAccount,
          }
        : {}),
      remark: remark || null,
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

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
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
                {trField("Refund Amount")} <span className="text-destructive">*</span>
              </Label>
              <Input
                className={numCls}
                inputMode="decimal"
                value={amount ?? ""}
                onChange={(e) => { dirtyRef.current = true; setAmount(parseAmountInput(e.target.value)); }}
              />
            </div>
            <div className="col-span-2 space-y-1">
              <Label className="text-xs text-muted-foreground">{trField("Method")}</Label>
              <SegmentedPillToggle
                variant="wide"
                value={method}
                onChange={(v) => {
                  dirtyRef.current = true;
                  const m = v as "Cash" | "Bank";
                  setMethod(m);
                  if (m !== "Bank") {
                    setBankCode(null);
                    setBankName(null);
                    setHolderName(null);
                    setBankAccount(null);
                  }
                }}
                options={[
                  { value: "Cash", label: trField("Cash") },
                  { value: "Bank", label: trField("Bank") },
                ]}
              />
            </div>
            {method === "Bank" ? (
              <>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{trField("Bank Code")}</Label>
                  <SearchableSelect
                    value={bankCode ?? ""}
                    onChange={(v) => {
                      dirtyRef.current = true;
                      const bank = (bankRows ?? []).find((r) => r.bank_code === v);
                      setBankCode(v || null);
                      setBankName(bank?.bank_name ?? null);
                      setHolderName(bank?.holder_name ?? null);
                      setBankAccount(bank?.account_no ?? null);
                    }}
                    options={bankOptions}
                    placeholder="—"
                    searchThreshold={4}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{trField("Bank Name")}</Label>
                  <div className="flex h-9 items-center rounded-md border border-border/60 bg-muted/40 px-3 text-sm">
                    {bankName ?? "—"}
                  </div>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{trField("Holder Name")}</Label>
                  <Input
                    className={inputCls}
                    value={holderName ?? ""}
                    onChange={(e) => { dirtyRef.current = true; setHolderName(e.target.value || null); }}
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{trField("Bank Account")}</Label>
                  <Input
                    className={inputCls}
                    value={bankAccount ?? ""}
                    onChange={(e) => { dirtyRef.current = true; setBankAccount(e.target.value || null); }}
                  />
                </div>
              </>
            ) : null}
            <div className="col-span-2 space-y-1">
              <Label className="text-xs text-muted-foreground">{trField("Remark")}</Label>
              <Input
                className={inputCls}
                value={remark}
                onChange={(e) => { dirtyRef.current = true; setRemark(e.target.value); }}
              />
            </div>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-border/80 bg-card/60 px-5 py-3.5">
          <Button type="button" variant="outline" onClick={requestClose}>
            {trField("Cancel")}
          </Button>
          <Button type="button" onClick={save} disabled={saving}>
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
