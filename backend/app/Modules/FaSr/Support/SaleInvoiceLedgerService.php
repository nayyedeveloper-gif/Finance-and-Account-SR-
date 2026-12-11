<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Models\SalesInvoice;

/**
 * 1-to-many posting: each sale invoice payment row becomes one ledger
 * entry in the invoice's target book. Kept in sync on every
 * create/update, soft-deleted on void/delete.
 */
class SaleInvoiceLedgerService
{
    /** Replace all ledger rows for this invoice (called inside the invoice's DB transaction). */
    public function sync(SalesInvoice $invoice): void
    {
        LedgerEntry::withTrashed()
            ->where('organization_id', $invoice->organization_id)
            ->where('source_type', 'sale_invoice')
            ->where('source_id', $invoice->id)
            ->forceDelete();

        if (in_array($invoice->status, ['void', 'cancelled'], true)) {
            return;
        }

        foreach ($invoice->payments()->get() as $payment) {
            // Advance lines redeem an earlier deposit — the cash already hit
            // the book on the advance voucher, so no fresh receipt is posted.
            if (($payment->paid_type ?? '') === 'Advance') {
                continue;
            }
            LedgerEntry::create([
                'organization_id' => $invoice->organization_id,
                'book_type' => LedgerEntry::bookTargetOf($invoice->book_target ?? $invoice->book_type),
                'source_type' => 'sale_invoice',
                'source_id' => $invoice->id,
                'sale_invoice_payment_id' => $payment->id,
                'entry_date' => $invoice->invoice_date,
                'branch_id' => $invoice->branch_id,
                'voucher_no' => $invoice->invoice_no,
                'product_code_ref' => $invoice->item_code,
                'customer_name' => $invoice->customer_name,
                'descriptions' => $invoice->item_name,
                'coa_id' => $payment->account_id,
                'coa_name' => $payment->account_name,
                'method' => $payment->paid_type,
                'bank_code' => $payment->bank_code,
                'bank_name' => $payment->bank_name,
                'holder_name' => $payment->holder_name,
                'bank_account' => $payment->bank_account,
                'receipt_amount' => (float) ($payment->receipt ?? 0),
                'payment_amount' => (float) ($payment->payment ?? 0),
                'transaction_type' => 'အရောင်း',
                'for_cash_flow' => ($payment->paid_type ?? '') === 'Cash',
                'remark' => $payment->remark,
                'created_by' => $invoice->created_by,
            ]);
        }
    }

    /** Soft-delete the invoice's ledger rows (void/delete/bulk-delete). */
    public function unsync(SalesInvoice $invoice): void
    {
        LedgerEntry::where('organization_id', $invoice->organization_id)
            ->where('source_type', 'sale_invoice')
            ->where('source_id', $invoice->id)
            ->delete();
    }
}
