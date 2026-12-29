<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\AdvancePayment;
use App\Modules\FaSr\Models\AdvanceReceiptVoucher;
use App\Modules\FaSr\Models\LedgerEntry;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Advance Payment support:
 *  - VR numbering — Advance Payment Vr: PV-ADVC-EXP / PV-ADVD-EXP
 *    S{branch} DDMMYYYYNNN; Advance Receipt Vr: PV-ADVC-REC /
 *    PV-ADVD-REC (same branch+day sequence style).
 *  - ledger posting: Advance Payment Vr lines post Payment rows into the
 *    voucher's book; Advance Receipt Vr lines post Receipt rows with
 *    Product Code/ Reference = parent Advance Payment Vr.
 *  - Advance Payment Balance = Advance Payment Amount − Advance Receipt
 *    Amount; parent claim/receipt state is refreshed on every posting.
 */
class AdvancePaymentService
{
    /**
     * PV-ADVC-EXP S1 15122026001 / PV-ADVD-REC S1 15122026001 —
     * per (org, prefix-base+day) sequence counting distinct VRs.
     *
     * @param  string $kind  'EXP' (payment) | 'REC' (receipt)
     */
    public function nextVr(
        string $orgId,
        string $kind,
        string $bookTarget,
        ?string $branchId,
        string $vrDate,
    ): string {
        $prefix = ($bookTarget === 'director_office_book' ? 'PV-ADVD' : 'PV-ADVC').'-'.$kind;
        $branchCode = 'S'.$this->branchDigit($orgId, $branchId);
        $datePart = \Carbon\Carbon::parse($vrDate)->format('dmY');
        $base = "{$prefix} {$branchCode} {$datePart}";

        $model = $kind === 'EXP' ? AdvancePayment::class : AdvanceReceiptVoucher::class;
        $column = $kind === 'EXP' ? 'advance_vr' : 'receipt_vr';
        $count = $model::withTrashed()
            ->where('organization_id', $orgId)
            ->where($column, 'like', $base.'%')
            ->distinct()
            ->pluck($column)
            ->count();

        return $base.str_pad((string) ($count + 1), 3, '0', STR_PAD_LEFT);
    }

    /**
     * Re-post the Advance Payment Vr's lines as Payment ledger rows in the
     * advance's book (Voucher No = Advance Payment Vr).
     */
    public function syncPaymentLedger(AdvancePayment $advance): void
    {
        LedgerEntry::where('organization_id', $advance->organization_id)
            ->where('source_type', 'advance_payment')
            ->where('source_id', $advance->id)
            ->forceDelete();

        // Go-live outstanding advances were paid before opening cash was counted.
        if ($advance->is_opening) {
            return;
        }

        foreach ($advance->lines as $line) {
            $amount = round((float) $line->amount, 2);
            if ($amount <= 0) {
                continue;
            }

            LedgerEntry::create([
                'organization_id' => $advance->organization_id,
                'book_type' => $advance->book_target,
                'source_type' => 'advance_payment',
                'source_id' => $advance->id,
                'advance_payment_line_id' => $line->id,
                'entry_date' => $advance->advance_date,
                'branch_id' => $advance->branch_id,
                'voucher_no' => $advance->advance_vr,
                'product_code_ref' => $advance->advance_vr,
                'customer_name' => $advance->name,
                'descriptions' => $line->descriptions,
                'coa_id' => $line->coa_id,
                'coa_name' => $line->coa_name,
                'method' => $line->paid_type,
                'bank_code' => $line->paid_type === 'Bank' ? $line->bank_code : null,
                'bank_name' => $line->paid_type === 'Bank' ? $line->bank_name : null,
                'holder_name' => $line->paid_type === 'Bank' ? $line->holder_name : null,
                'bank_account' => $line->paid_type === 'Bank' ? $line->bank_account : null,
                'receipt_amount' => 0,
                'payment_amount' => $amount,
                'transaction_type' => 'အဝယ်',
                'for_cash_flow' => $line->paid_type === 'Cash',
                'remark' => $line->remark,
                'created_by' => $advance->created_by,
            ]);
        }
    }

    /**
     * Post one Advance Receipt Vr against an advance: voucher + lines +
     * Receipt ledger rows (Reference = Advance Payment Vr). Total must not
     * exceed the outstanding Advance Payment Balance.
     */
    public function postReceiptVoucher(
        AdvancePayment $advance,
        array $header,
        array $lines,
        ?string $userId,
    ): AdvanceReceiptVoucher {
        return DB::transaction(function () use ($advance, $header, $lines, $userId) {
            $advance = AdvancePayment::whereKey($advance->id)->lockForUpdate()->firstOrFail();

            $total = round(collect($lines)->sum(fn ($l) => (float) ($l['amount'] ?? 0)), 2);
            if ($total <= 0) {
                throw ValidationException::withMessages([
                    'lines' => ['Advance Receipt Amount must be greater than zero.'],
                ]);
            }
            if ($total - (float) $advance->balance > 0.005) {
                throw ValidationException::withMessages([
                    'lines' => ['Total Advance Receipt Amount cannot exceed Advance Payment Balance ('
                        .number_format((float) $advance->balance, 2).').'],
                ]);
            }

            $voucher = AdvanceReceiptVoucher::create([
                'organization_id' => $advance->organization_id,
                'advance_payment_id' => $advance->id,
                'receipt_vr' => trim((string) ($header['receipt_vr'] ?? '')) !== ''
                    ? trim((string) $header['receipt_vr'])
                    : $this->nextVr(
                        $advance->organization_id, 'REC', $advance->book_target,
                        $advance->branch_id, $header['receipt_date'],
                    ),
                'receipt_date' => $header['receipt_date'],
                'name' => $header['name'] ?? $advance->name,
                'total_amount' => $total,
                'cashier_name' => $header['cashier_name'] ?? null,
                'account_by' => $header['account_by'] ?? null,
                'approving_authority' => $header['approving_authority'] ?? null,
                'created_by' => $userId,
            ]);

            $lineNo = 0;
            foreach ($lines as $line) {
                $amount = round((float) ($line['amount'] ?? 0), 2);
                if ($amount <= 0) {
                    continue;
                }
                $row = $voucher->lines()->create([
                    'line_no' => ++$lineNo,
                    'descriptions' => $line['descriptions'] ?? null,
                    'reference' => $line['reference'] ?? $advance->advance_vr,
                    'amount' => $amount,
                    'coa_id' => $line['coa_id'] ?? '1609',
                    'coa_name' => $line['coa_name'] ?? 'Advance Payment',
                    'paid_type' => $line['paid_type'],
                    'bank_code' => $line['paid_type'] === 'Bank' ? ($line['bank_code'] ?? null) : null,
                    'bank_name' => $line['paid_type'] === 'Bank' ? ($line['bank_name'] ?? null) : null,
                    'holder_name' => $line['paid_type'] === 'Bank' ? ($line['holder_name'] ?? null) : null,
                    'bank_account' => $line['paid_type'] === 'Bank' ? ($line['bank_account'] ?? null) : null,
                    'remark' => $line['remark'] ?? null,
                ]);

                LedgerEntry::create([
                    'organization_id' => $advance->organization_id,
                    'book_type' => $advance->book_target,
                    'source_type' => 'advance_receipt',
                    'source_id' => $advance->id,
                    'advance_receipt_line_id' => $row->id,
                    'entry_date' => $voucher->receipt_date,
                    'branch_id' => $advance->branch_id,
                    'voucher_no' => $voucher->receipt_vr,
                    'product_code_ref' => $advance->advance_vr,
                    'customer_name' => $voucher->name ?? $advance->name,
                    'descriptions' => $row->descriptions ?? 'Advance Settlement - '.$advance->advance_vr,
                    'coa_id' => $row->coa_id,
                    'coa_name' => $row->coa_name,
                    'method' => $row->paid_type,
                    'bank_code' => $row->bank_code,
                    'bank_name' => $row->bank_name,
                    'holder_name' => $row->holder_name,
                    'bank_account' => $row->bank_account,
                    'receipt_amount' => $amount,
                    'payment_amount' => 0,
                    'transaction_type' => 'အရောင်း',
                    'for_cash_flow' => $row->paid_type === 'Cash',
                    'remark' => $row->remark,
                    'created_by' => $userId,
                ]);
            }

            $advance->refreshReceiptState();

            return $voucher;
        });
    }

    /**
     * Delete one Advance Receipt Vr (all its lines + their ledger rows)
     * and restore the parent's balance.
     */
    public function deleteReceiptVoucher(AdvancePayment $advance, AdvanceReceiptVoucher $voucher): void
    {
        DB::transaction(function () use ($advance, $voucher) {
            LedgerEntry::where('organization_id', $advance->organization_id)
                ->where('source_type', 'advance_receipt')
                ->whereIn('advance_receipt_line_id', $voucher->lines->pluck('id'))
                ->delete();
            $voucher->lines()->delete();
            $voucher->delete();
            $advance->refreshReceiptState();
        });
    }

    /**
     * Delete the advance, its lines, its receipt vouchers, and every
     * synced ledger row.
     */
    public function deleteAdvance(AdvancePayment $advance): void
    {
        DB::transaction(function () use ($advance) {
            LedgerEntry::where('organization_id', $advance->organization_id)
                ->whereIn('source_type', ['advance_payment', 'advance_receipt'])
                ->where('source_id', $advance->id)
                ->delete();
            foreach ($advance->receiptVouchers()->with('lines')->get() as $voucher) {
                $voucher->lines()->delete();
                $voucher->delete();
            }
            $advance->lines()->delete();
            $advance->delete();
        });
    }

    /** Soft-delete only the payment-side ledger rows (edit re-sync). */
    public function unsyncPaymentLedger(AdvancePayment $advance): void
    {
        LedgerEntry::where('organization_id', $advance->organization_id)
            ->where('source_type', 'advance_payment')
            ->where('source_id', $advance->id)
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
