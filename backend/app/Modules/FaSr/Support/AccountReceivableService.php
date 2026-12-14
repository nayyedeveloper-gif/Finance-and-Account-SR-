<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\AccountReceivable;
use App\Modules\FaSr\Models\AccountReceivableReceipt;
use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Models\SalesInvoice;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Keeps one Account Receivable row per credit sale in sync with its
 * sales invoice, and posts debt-collection repayments as Receipt rows
 * into the target Cash Book / Director Office Book.
 *
 * AR Balance = Credit Sale − Receipt Amount (Voucher123.xlsx col R).
 */
class AccountReceivableService
{
    /**
     * Compute the receivable for an invoice and upsert/remove its AR row.
     * Called inside the invoice's DB transaction after payments+ledger sync.
     *
     * Credit Sale = sum of `Paid Type = Credit` rows when present, else the
     * uncollected remainder (Cash+Bank+Advance < total_due_voucher).
     */
    public function syncInvoice(SalesInvoice $invoice): void
    {
        $ar = AccountReceivable::withTrashed()
            ->where('organization_id', $invoice->organization_id)
            ->where('sales_invoice_id', $invoice->id)
            ->first();

        $credit = $this->creditSaleFor($invoice);

        if ($credit <= 0 || in_array($invoice->status, ['void', 'cancelled'], true)) {
            if ($ar) {
                $this->deleteReceivable($ar);
            }
            return;
        }

        if ($ar && $ar->trashed()) {
            $ar->restore();
        }

        $attrs = [
            'book_target' => LedgerEntry::bookTargetOf($invoice->book_target ?? $invoice->book_type),
            'branch_id' => $invoice->branch_id,
            'sale_date' => $invoice->invoice_date,
            'invoice_no' => $invoice->invoice_no,
            'item_code' => $invoice->item_code,
            'item_category' => $invoice->item_category,
            'inventory_type' => $invoice->metal_type,
            'customer_name' => $invoice->customer_name,
            'phone_no' => $invoice->customer_phone,
            'invoice_amount' => (float) ($invoice->total_due_voucher ?? 0),
            'credit_sale' => $credit,
            'sale_name' => $invoice->sale_name,
            'manager' => $invoice->branch_manager_name,
        ];

        if ($ar) {
            // Never let a shrunk credit_sale go below money already collected.
            if ($credit < (float) $ar->receipt_amount) {
                throw ValidationException::withMessages([
                    'payments' => ['Credit Sale cannot be less than Receipt Amount already collected ('.number_format((float) $ar->receipt_amount, 2).').'],
                ]);
            }
            $ar->update($attrs);
            $ar->refreshReceiptState();
        } else {
            AccountReceivable::create([
                ...$attrs,
                'organization_id' => $invoice->organization_id,
                'sales_invoice_id' => $invoice->id,
                'status' => 'open',
                'created_by' => $invoice->created_by,
            ]);
        }
    }

    /** Invoice deleted — drop its AR when no money was collected on it. */
    public function unsyncInvoice(SalesInvoice $invoice): void
    {
        $ar = AccountReceivable::query()
            ->where('organization_id', $invoice->organization_id)
            ->where('sales_invoice_id', $invoice->id)
            ->first();
        if (! $ar) {
            return;
        }
        if ((float) $ar->receipt_amount <= 0) {
            $this->deleteReceivable($ar);
        } else {
            $ar->update(['sales_invoice_id' => null]); // keep collected debt visible
        }
    }

    /**
     * Credit Sale for the invoice: explicit Credit payment rows win;
     * otherwise the uncollected remainder becomes the receivable.
     */
    private function creditSaleFor(SalesInvoice $invoice): float
    {
        $total = (float) ($invoice->total_due_voucher ?? 0);
        $collected = 0.0;
        $explicit = 0.0;
        foreach ($invoice->payments()->get() as $p) {
            if (($p->paid_type ?? '') === 'Credit') {
                $explicit += (float) ($p->receipt ?? $p->payment ?? 0);
            } else {
                $collected += (float) ($p->receipt ?? 0) - (float) ($p->payment ?? 0);
            }
        }
        $remainder = max(0.0, $total - $collected);
        if ($explicit > 0) {
            if ($explicit - $remainder > 0.005) {
                throw ValidationException::withMessages([
                    'payments' => ['Credit amount ('.number_format($explicit, 2).') exceeds the unpaid balance ('.number_format($remainder, 2).').'],
                ]);
            }
            return round($explicit, 2);
        }
        return round($remainder, 2);
    }

    /**
     * Record an installment repayment: AR receipt row + a Receipt entry in
     * the receivable's book (Voucher No = Receipt Vr, Reference = Invoice No).
     */
    public function receive(AccountReceivable $ar, array $data, ?string $userId): AccountReceivableReceipt
    {
        return DB::transaction(function () use ($ar, $data, $userId) {
            $ar = AccountReceivable::whereKey($ar->id)->lockForUpdate()->firstOrFail();
            $amount = round((float) $data['amount'], 2);
            if ($amount <= 0) {
                throw ValidationException::withMessages([
                    'amount' => ['Receipt Amount must be greater than zero.'],
                ]);
            }
            if ($amount - $ar->ar_balance > 0.005) {
                throw ValidationException::withMessages([
                    'amount' => ['Receipt Amount cannot exceed AR Balance ('.number_format($ar->ar_balance, 2).').'],
                ]);
            }

            $receipt = AccountReceivableReceipt::create([
                'organization_id' => $ar->organization_id,
                'account_receivable_id' => $ar->id,
                'receipt_date' => $data['receipt_date'],
                'receipt_vr' => trim((string) ($data['receipt_vr'] ?? '')) !== ''
                    ? $data['receipt_vr']
                    : $this->nextReceiptVr(
                        $ar->organization_id, $ar->branch_id, $data['receipt_date'],
                    ),
                'method' => $data['method'],
                'bank_code' => $data['bank_code'] ?? null,
                'bank_name' => $data['bank_name'] ?? null,
                'holder_name' => $data['holder_name'] ?? null,
                'bank_account' => $data['bank_account'] ?? null,
                'coa_id' => $data['coa_id'] ?? null,
                'coa_name' => $data['coa_name'] ?? null,
                'amount' => $amount,
                'remark' => $data['remark'] ?? null,
                'created_by' => $userId,
            ]);

            LedgerEntry::create([
                'organization_id' => $ar->organization_id,
                'book_type' => $ar->book_target,
                'source_type' => 'account_receivable',
                'source_id' => $ar->id,
                'ar_receipt_id' => $receipt->id,
                'entry_date' => $receipt->receipt_date,
                'branch_id' => $ar->branch_id,
                'voucher_no' => $receipt->receipt_vr ?? $ar->invoice_no,
                'product_code_ref' => $ar->invoice_no,
                'customer_name' => $ar->customer_name,
                'descriptions' => 'AR Collection - '.$ar->invoice_no,
                'coa_id' => $receipt->coa_id,
                'coa_name' => $receipt->coa_name,
                'method' => $receipt->method,
                'bank_code' => $receipt->bank_code,
                'bank_name' => $receipt->bank_name,
                'holder_name' => $receipt->holder_name,
                'bank_account' => $receipt->bank_account,
                'receipt_amount' => $amount,
                'payment_amount' => 0,
                'transaction_type' => 'အရောင်း',
                'for_cash_flow' => $receipt->method === 'Cash',
                'remark' => $receipt->remark,
                'created_by' => $userId,
            ]);

            $ar->refreshReceiptState();

            return $receipt;
        });
    }

    /** Soft-delete a repayment + its ledger row; caller refreshes state. */
    public function deleteReceipt(AccountReceivable $ar, AccountReceivableReceipt $receipt): void
    {
        DB::transaction(function () use ($ar, $receipt) {
            LedgerEntry::where('organization_id', $ar->organization_id)
                ->where('source_type', 'account_receivable')
                ->where('ar_receipt_id', $receipt->id)
                ->delete();
            $receipt->delete();
            $ar->refreshReceiptState();
        });
    }

    /**
     * Delete an entire Receipt Vr — every split payment line under that
     * voucher plus their synced Cash Book / Director Office Book rows.
     */
    public function deleteReceiptVoucher(AccountReceivable $ar, ?string $vr): void
    {
        DB::transaction(function () use ($ar, $vr) {
            $receipts = $ar->receipts()
                ->when(
                    $vr !== null && $vr !== '',
                    fn ($q) => $q->where('receipt_vr', $vr),
                    fn ($q) => $q->where(function ($w) {
                        $w->whereNull('receipt_vr')->orWhereIn('receipt_vr', ['', '—']);
                    }),
                )
                ->get();

            LedgerEntry::where('organization_id', $ar->organization_id)
                ->where('source_type', 'account_receivable')
                ->whereIn('ar_receipt_id', $receipts->pluck('id'))
                ->delete();
            $receipts->each->delete();
            $ar->refreshReceiptState();
        });
    }

    /** Delete the receivable, its receipts, and their ledger rows. */
    public function deleteReceivable(AccountReceivable $ar): void
    {
        LedgerEntry::where('organization_id', $ar->organization_id)
            ->where('source_type', 'account_receivable')
            ->where('source_id', $ar->id)
            ->delete();
        $ar->receipts()->delete();
        $ar->delete();
    }

    /** RV-AR S1 01122026001 — per (org, branch, day) sequence. */
    public function nextReceiptVr(string $orgId, ?string $branchId, string $receiptDate): string
    {
        $branchCode = 'S'.$this->branchDigit($orgId, $branchId);
        $datePart = \Carbon\Carbon::parse($receiptDate)->format('dmY');
        $base = "RV-AR {$branchCode} {$datePart}";

        // Count distinct VRs, not rows — a split payment shares one VR
        // across several payment-method lines.
        $count = AccountReceivableReceipt::query()
            ->where('organization_id', $orgId)
            ->where('receipt_vr', 'like', $base.'%')
            ->distinct()
            ->pluck('receipt_vr')
            ->count();

        return $base.str_pad((string) ($count + 1), 3, '0', STR_PAD_LEFT);
    }

    /** ဆိုင်အမှတ်-၁ / ဆိုင်အမှတ်-၂ … → 1, 2 … (Burmese or ASCII digits). */
    private function branchDigit(string $orgId, ?string $branchId): string
    {
        if (! $branchId) {
            return '0';
        }
        $shopNo = \App\Modules\Core\Models\Branch::query()
            ->where('organization_id', $orgId)
            ->whereKey($branchId)
            ->value('mtl_shop_no');

        $ascii = strtr((string) $shopNo, [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
        if (preg_match('/\d+/', $ascii, $m)) {
            return (string) (int) $m[0];
        }

        return '0';
    }
}
