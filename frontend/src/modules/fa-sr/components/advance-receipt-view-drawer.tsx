"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { FaSrAdvanceReceiptRow } from "@/modules/fa-sr/types";
import { printAdvanceReceiptVoucher } from "@/modules/fa-sr/components/advance-payment-print";
import { formatMoney } from "@/modules/fa-sr/components/sales-invoice-model";
import { Button } from "@/components/ui/button";
import { TruncatedText } from "@/components/ui/truncated-text";
import { ArrowLeft, Printer, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface Props {
  receipt: FaSrAdvanceReceiptRow | null;
  onClose: () => void;
}

/** Read-only ADVANCE RECEIPT VOUCHER — mirrors the Software.xlsx layout:
 *  voucher head (ဆိုင်အမှတ် / ပြေစာအမှတ် / ငွေသွင်းသူအမည် / ရက်စွဲ),
 *  line items, bank info block, 4-column signature footer. */
export function AdvanceReceiptViewDrawer({ receipt, onClose }: Props) {
  const rendered = receipt !== null;
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!receipt) return;
    const t = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(t);
  }, [receipt]);

  useEffect(() => {
    if (visible) return;
    const t = setTimeout(() => onClose(), 200);
    return () => clearTimeout(t);
  }, [visible, onClose]);

  if (!rendered || !receipt) return null;
  const a = receipt.advance;

  return createPortal(
    <div className="fixed inset-0 z-[90]">
      <div
        className={cn(
          "absolute inset-0 bg-black/40 transition-opacity duration-200",
          visible ? "opacity-100" : "opacity-0",
        )}
        onClick={() => setVisible(false)}
      />
      <aside
        className={cn(
          "fixed inset-y-0 right-0 flex h-dvh max-h-dvh w-full max-w-3xl flex-col overflow-hidden border-l border-border bg-background shadow-2xl transition-transform duration-200 ease-out",
          visible ? "translate-x-0" : "translate-x-full",
        )}
      >
        {/* Header */}
        <div className="shrink-0 flex items-center justify-between border-b border-border/80 px-5 py-4">
          <div className="flex min-w-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 shrink-0"
              title="Back to Advance Payment"
              onClick={() => setVisible(false)}
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
            <div className="min-w-0">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">
                Advance Receipt Vr
              </p>
              <h2 className="text-lg font-semibold text-foreground">
                {receipt.receipt_vr ?? "—"}
              </h2>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                a && printAdvanceReceiptVoucher(a, receipt)
              }
            >
              <Printer className="mr-1.5 h-3.5 w-3.5" />
              Print Voucher
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={() => setVisible(false)}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto overscroll-contain px-5 py-5">
          <div className="grid grid-cols-2 gap-x-6 gap-y-3 rounded-lg border border-border/70 p-4 text-sm sm:grid-cols-4">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">ဆိုင်အမှတ်</p>
              <p className="font-medium">{receipt.branch_name ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">ပြေစာအမှတ်</p>
              <p className="font-mono font-medium">{receipt.receipt_vr ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">ရက်စွဲ</p>
              <p className="font-medium">{receipt.receipt_date ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Book Type</p>
              <p className="font-medium">{receipt.book_type ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">ငွေသွင်းသူအမည်</p>
              <p className="font-medium">{receipt.name ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Reference</p>
              <p className="font-mono font-medium">{receipt.reference ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Paid Type</p>
              <p className="font-medium">{receipt.paid_type ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Advance Receipt Amount</p>
              <p className="font-semibold text-emerald-600 dark:text-emerald-400">
                {formatMoney(receipt.amount)}
              </p>
            </div>
          </div>

          {/* Line items */}
          <div className="overflow-x-auto rounded-lg border border-border/70">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border/70 bg-muted/40 text-left text-[11px] uppercase tracking-wide text-muted-foreground">
                  <th className="px-3 py-2">No</th>
                  <th className="px-3 py-2">Descriptions</th>
                  <th className="px-3 py-2">Reference</th>
                  <th className="px-3 py-2 text-right">Advance Receipt Amount</th>
                  <th className="px-3 py-2">Account</th>
                  <th className="px-3 py-2">Paid Type</th>
                  <th className="px-3 py-2">Bank</th>
                  <th className="px-3 py-2">Remark</th>
                </tr>
              </thead>
              <tbody>
                {(receipt.lines ?? []).map((l, i) => (
                  <tr key={l.id} className="border-b border-border/40 last:border-0">
                    <td className="px-3 py-2 text-muted-foreground">{i + 1}</td>
                    <td className="px-3 py-2"><TruncatedText>{l.descriptions ?? "—"}</TruncatedText></td>
                    <td className="px-3 py-2 font-mono text-xs">{l.reference ?? "—"}</td>
                    <td className="px-3 py-2 text-right font-medium text-emerald-600 dark:text-emerald-400">
                      {formatMoney(l.amount)}
                    </td>
                    <td className="px-3 py-2">{l.coa_id} — {l.coa_name}</td>
                    <td className="px-3 py-2">{l.paid_type}</td>
                    <td className="px-3 py-2">
                      {l.paid_type === "Bank"
                        ? [l.bank_code, l.bank_name, l.holder_name, l.bank_account].filter(Boolean).join(" · ")
                        : "—"}
                    </td>
                    <td className="px-3 py-2"><TruncatedText>{l.remark ?? "—"}</TruncatedText></td>
                  </tr>
                ))}
                <tr className="bg-muted/40 font-semibold">
                  <td className="px-3 py-2" colSpan={3}>Grand Total Amount</td>
                  <td className="px-3 py-2 text-right">{formatMoney(receipt.amount)}</td>
                  <td colSpan={4} />
                </tr>
              </tbody>
            </table>
          </div>

          {/* Signature block */}
          <div className="grid grid-cols-2 gap-3 rounded-lg border border-border/70 p-4 text-sm sm:grid-cols-4">
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Cashier</p>
              <p className="font-medium">{a?.cashier_name ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Paid By ( Name & Sign )</p>
              <p className="font-medium">{receipt.name ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Account By</p>
              <p className="font-medium">{a?.account_by ?? "—"}</p>
            </div>
            <div>
              <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Approving / Authority</p>
              <p className="font-medium">{a?.approving_authority ?? "—"}</p>
            </div>
          </div>
        </div>

        {/* Sticky footer — pinned outside the scroll body */}
        <div className="shrink-0 border-t border-border/80 bg-card/60 px-5 py-3.5">
          <div className="flex items-center justify-end">
            <Button type="button" variant="outline" onClick={() => setVisible(false)}>
              Close
            </Button>
          </div>
        </div>
      </aside>
    </div>,
    document.body,
  );
}
