<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Models\PaymentVoucher;
use App\Modules\FaSr\Models\ReceiptVoucher;

/**
 * Receipt / Payment Voucher support:
 *  - voucher_no generation (RVC/RVD · PVC/PVD + S{branch} + DDMMYYYY + daily seq)
 *  - sync the voucher's line items into Cash Book / Director Office Book
 *    ledger rows (receipt → Receipt column, payment → Payment column).
 */
class VoucherService
{
    /** 'RVC' / 'RVD' / 'PVC' / 'PVD' per voucher type + book target. */
    public const PREFIXES = [
        'receipt_voucher' => [
            'cash_book' => 'RVC',
            'director_office_book' => 'RVD',
        ],
        'payment_voucher' => [
            'cash_book' => 'PVC',
            'director_office_book' => 'PVD',
        ],
    ];

    /** RVC S1 01122026001 / PVD S1 01122026001 — per (org, prefix-date) seq. */
    public function nextVoucherNo(
        string $orgId,
        string $voucherType,
        string $bookTarget,
        ?string $branchId,
        string $voucherDate,
    ): string {
        $prefix = self::PREFIXES[$voucherType][$bookTarget] ?? 'RVX';
        $branchCode = 'S'.$this->branchDigit($orgId, $branchId);
        $datePart = \Carbon\Carbon::parse($voucherDate)->format('dmY');
        $base = "{$prefix} {$branchCode} {$datePart}";

        $count = $this->modelFor($voucherType)::withTrashed()
            ->where('organization_id', $orgId)
            ->where('voucher_no', 'like', $base.'%')
            ->count();

        return $base.str_pad((string) ($count + 1), 3, '0', STR_PAD_LEFT);
    }

    /** 'receipt_voucher' → ReceiptVoucher, 'payment_voucher' → PaymentVoucher. */
    public function modelFor(string $voucherType): string
    {
        return $voucherType === 'payment_voucher' ? PaymentVoucher::class : ReceiptVoucher::class;
    }

    /**
     * Re-post the voucher's line items as ledger rows. One row per item:
     * receipt vouchers fill the Receipt column, payment vouchers the
     * Payment column. Called inside the voucher's transaction.
     */
    public function syncLedger($voucher): void
    {
        $voucherType = $voucher::VOUCHER_TYPE;
        $isReceipt = $voucherType === 'receipt_voucher';

        LedgerEntry::where('organization_id', $voucher->organization_id)
            ->where('source_type', $voucherType)
            ->where('source_id', $voucher->id)
            ->forceDelete();

        foreach ($voucher->items as $item) {
            $amount = round((float) $item->amount, 2);
            if ($amount <= 0) {
                continue;
            }

            LedgerEntry::create([
                'organization_id' => $voucher->organization_id,
                'book_type' => $voucher->book_target,
                'source_type' => $voucherType,
                'source_id' => $voucher->id,
                'entry_date' => $voucher->voucher_date,
                'branch_id' => $voucher->branch_id,
                'voucher_no' => $voucher->voucher_no,
                'product_code_ref' => $item->reference_code,
                'customer_name' => $voucher->party_name,
                'descriptions' => $item->descriptions,
                'coa_id' => $item->coa_id,
                'coa_name' => $item->coa_name,
                'method' => $item->paid_type,
                'bank_code' => $item->paid_type === 'Bank' ? $item->bank_code : null,
                'bank_name' => $item->paid_type === 'Bank' ? $item->bank_name : null,
                'holder_name' => $item->paid_type === 'Bank' ? $item->holder_name : null,
                'bank_account' => $item->paid_type === 'Bank' ? $item->bank_account : null,
                'receipt_amount' => $isReceipt ? $amount : 0,
                'payment_amount' => $isReceipt ? 0 : $amount,
                'transaction_type' => $isReceipt ? 'အရောင်း' : 'အဝယ်',
                'for_cash_flow' => $item->paid_type === 'Cash',
                'remark' => $item->remark,
                'created_by' => $voucher->created_by,
            ]);
        }
    }

    /** Soft-delete all voucher-sourced ledger rows (on voucher delete). */
    public function unsyncLedger($voucher): void
    {
        LedgerEntry::where('organization_id', $voucher->organization_id)
            ->where('source_type', $voucher::VOUCHER_TYPE)
            ->where('source_id', $voucher->id)
            ->delete();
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
