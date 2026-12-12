<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Models\SaleAdvanceVoucher;
use App\Modules\FaSr\Models\SalesInvoice;

/**
 * 1-to-many posting: each sale invoice payment row becomes one ledger
 * entry in the invoice's target book. Kept in sync on every
 * create/update, soft-deleted on void/delete.
 */
class SaleInvoiceLedgerService
{
    /** Revenue COA per invoice metal — matches the sales invoice layout. */
    private const SALE_COA = [
        'diamond' => ['4001', 'Sale - Diamond (F.G)'],
        'platinum' => ['4003', 'Sale - PT'],
        'gold' => ['4004', 'Sale - Gold (AC)'],
    ];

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

        $bookTarget = LedgerEntry::bookTargetOf($invoice->book_target ?? $invoice->book_type);

        foreach ($invoice->payments()->get() as $payment) {
            if (($payment->paid_type ?? '') === 'Advance') {
                $this->postAdvanceRedemption($invoice, $payment, $bookTarget);
                continue;
            }
            // Credit rows are receivables, not cash — they post nothing until
            // an AR repayment is received.
            if (($payment->paid_type ?? '') === 'Credit') {
                continue;
            }
            LedgerEntry::create([
                'organization_id' => $invoice->organization_id,
                'book_type' => $bookTarget,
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

    /**
     * An Advance payment row redeems a deposit already receipted on the
     * Sale Advance voucher, so it posts two net-zero entries instead of a
     * fresh cash receipt:
     *  - Payment in the voucher's own book (COA 2003 / 2037) consuming the
     *    advance balance — Product Code/Reference = advance voucher no.
     *  - Matching Receipt in this invoice's book under the metal's sales
     *    COA recording the revenue.
     */
    private function postAdvanceRedemption(
        SalesInvoice $invoice,
        \App\Modules\FaSr\Models\SalesInvoicePayment $payment,
        string $bookTarget,
    ): void {
        $amount = (float) ($payment->receipt ?? $payment->payment ?? 0);
        if ($amount <= 0) {
            return;
        }
        $voucher = $payment->saleAdvanceVoucher;
        $base = [
            'organization_id' => $invoice->organization_id,
            'source_type' => 'sale_invoice',
            'source_id' => $invoice->id,
            'sale_invoice_payment_id' => $payment->id,
            'entry_date' => $invoice->invoice_date,
            'branch_id' => $invoice->branch_id,
            'voucher_no' => $invoice->invoice_no,
            'product_code_ref' => $voucher->voucher_no ?? 'Sale Advance',
            'customer_name' => $invoice->customer_name,
            'descriptions' => $invoice->item_name,
            'method' => 'Advance',
            'transaction_type' => 'အရောင်း',
            'for_cash_flow' => false,
            'remark' => $payment->remark,
            'created_by' => $invoice->created_by,
        ];

        if ($voucher) {
            LedgerEntry::create($base + [
                'book_type' => $voucher->book_target,
                'coa_id' => $voucher->coa_id,
                'coa_name' => SaleAdvanceVoucher::COA_LABELS[$voucher->coa_id] ?? 'Sale Advance',
                'receipt_amount' => 0,
                'payment_amount' => $amount,
            ]);
        }

        [$saleCoaId, $saleCoaName] = self::SALE_COA[$invoice->metal_type] ?? self::SALE_COA['diamond'];
        LedgerEntry::create($base + [
            'book_type' => $bookTarget,
            'coa_id' => $saleCoaId,
            'coa_name' => $saleCoaName,
            'receipt_amount' => $amount,
            'payment_amount' => 0,
        ]);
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
