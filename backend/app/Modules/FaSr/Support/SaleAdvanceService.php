<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Models\SaleAdvanceRefund;
use App\Modules\FaSr\Models\SaleAdvanceVoucher;
use App\Modules\FaSr\Models\SalesInvoice;
use App\Modules\FaSr\Models\SalesInvoicePayment;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Sale Advance Voucher bookkeeping:
 *  - voucher_no generation (SARC/SARD + S{branch} + DDMMYY + daily seq)
 *  - one ledger Receipt row per voucher line on create/update
 *  - one ledger Payment row per refund
 *  - advance redemption tracking on sales invoice payments
 */
class SaleAdvanceService
{
    /**
     * Build the next Advance Receipt No: "SARC S1 011226001".
     * Prefix SARC for COA 2003 (Cash Book), SARD for 2037 (Director Office).
     * Branch code S{n} derives from the branch's mtl_shop_no digits
     * (ဆိုင်အမှတ်-၁ → S1). Daily sequence is per prefix+branch+date.
     */
    public function nextVoucherNo(
        string $orgId,
        string $coaId,
        ?string $branchId,
        string $entryDate,
    ): string {
        $prefix = trim($coaId) === SaleAdvanceVoucher::COA_DIRECTOR_OFFICE ? 'SARD' : 'SARC';
        $branchCode = 'S'.$this->branchDigit($orgId, $branchId);
        $datePart = \Carbon\Carbon::parse($entryDate)->format('dmy');
        $base = "{$prefix} {$branchCode} {$datePart}";

        $count = SaleAdvanceVoucher::withTrashed()
            ->where('organization_id', $orgId)
            ->where('voucher_no', 'like', $base.'%')
            ->count();

        return $base.str_pad((string) ($count + 1), 3, '0', STR_PAD_LEFT);
    }

    /** PV-SARF S1 141226001 — per (org, branch, day) sequence. */
    public function nextPaymentVr(string $orgId, ?string $branchId, string $refundDate): string
    {
        $branchCode = 'S'.$this->branchDigit($orgId, $branchId);
        $datePart = \Carbon\Carbon::parse($refundDate)->format('dmY');
        $base = "PV-SARF {$branchCode} {$datePart}";

        // Count distinct VRs — a split refund shares one VR across lines.
        $count = SaleAdvanceRefund::query()
            ->where('payment_vr', 'like', $base.'%')
            ->whereHas('voucher', fn ($q) => $q->where('organization_id', $orgId))
            ->distinct()
            ->pluck('payment_vr')
            ->count();

        return $base.str_pad((string) ($count + 1), 3, '0', STR_PAD_LEFT);
    }

    /**
     * Delete an entire Payment Vr — every split refund line under that
     * voucher plus their synced Cash Book / Director Office Book rows.
     */
    public function deleteRefundVoucher(SaleAdvanceVoucher $voucher, ?string $vr): void
    {
        DB::transaction(function () use ($voucher, $vr) {
            $refunds = $voucher->refunds()
                ->when(
                    $vr !== null && $vr !== '',
                    fn ($q) => $q->where('payment_vr', $vr),
                    fn ($q) => $q->where(function ($w) {
                        $w->whereNull('payment_vr')->orWhere('payment_vr', '');
                    }),
                )
                ->get();

            LedgerEntry::where('organization_id', $voucher->organization_id)
                ->where('source_type', 'sale_advance')
                ->where('source_id', $voucher->id)
                ->where('descriptions', 'Sale Advance Refund')
                ->where('payment_amount', '>', 0)
                ->when(
                    $vr !== null && $vr !== '',
                    fn ($q) => $q->where('voucher_no', $vr),
                    // Legacy refund rows posted under the advance voucher_no:
                    // remove only those matching the deleted lines' dates.
                    fn ($q) => $q->whereIn('entry_date', $refunds->pluck('refund_date')),
                )
                ->delete();

            $refunds->each->delete();
            $voucher->refund_amount = round(
                (float) $voucher->refunds()->sum('refund_amount'), 2,
            );
            $voucher->refreshTotals();
            $voucher->save();
        });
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

    /**
     * Post one summary ledger Receipt row per voucher (per payment method —
     * a mixed Cash+Bank voucher still posts one row per method so the
     * Cash/Bank book pills stay accurate). Per-line detail lives on the
     * voucher itself; called inside the voucher's transaction.
     */
    public function syncLedger(SaleAdvanceVoucher $voucher): void
    {
        LedgerEntry::withTrashed()
            ->where('organization_id', $voucher->organization_id)
            ->where('source_type', 'sale_advance')
            ->where('source_id', $voucher->id)
            // Refund Payment rows belong to refund vouchers — syncLedger
            // only rebuilds the receipt rows, so never touch outflows.
            ->where('payment_amount', '<=', 0)
            ->forceDelete();

        // Go-live customer deposits are already inside the Cash opening balance.
        if ($voucher->is_opening) {
            return;
        }

        $lines = $voucher->lines()->get();
        foreach ($lines->groupBy(fn ($l) => $l->method ?: 'Cash') as $method => $group) {
            // Bank detail only fits the row when every line uses one account.
            $first = $group->first();
            $sameBank = $method === 'Bank'
                && $group->pluck('bank_code')->filter()->unique()->count() <= 1;

            LedgerEntry::create([
                'organization_id' => $voucher->organization_id,
                'book_type' => $voucher->book_target,
                'source_type' => 'sale_advance',
                'source_id' => $voucher->id,
                'entry_date' => $voucher->entry_date,
                'branch_id' => $voucher->branch_id,
                'voucher_no' => $voucher->voucher_no,
                'product_code_ref' => 'Advance '.$voucher->voucher_no,
                'customer_name' => $voucher->customer_name,
                'descriptions' => $group->pluck('descriptions')->filter()->unique()->implode(', ') ?: null,
                'coa_id' => $voucher->coa_id,
                'coa_name' => SaleAdvanceVoucher::COA_LABELS[$voucher->coa_id] ?? 'Sale Advance',
                'method' => $method,
                'bank_code' => $sameBank ? $first->bank_code : null,
                'bank_name' => $sameBank ? $first->bank_name : null,
                'holder_name' => $sameBank ? $first->holder_name : null,
                'bank_account' => $sameBank ? $first->bank_account : null,
                'receipt_amount' => round((float) $group->sum('receipt_amount'), 2),
                'payment_amount' => 0,
                'transaction_type' => 'အရောင်း',
                'for_cash_flow' => $method === 'Cash',
                'remark' => $group->pluck('remark')->filter()->unique()->implode(' / ') ?: null,
                'created_by' => $voucher->created_by,
            ]);
        }
    }

    /** Soft-delete all voucher-sourced ledger rows (on voucher void/delete). */
    public function unsyncLedger(SaleAdvanceVoucher $voucher): void
    {
        LedgerEntry::where('organization_id', $voucher->organization_id)
            ->where('source_type', 'sale_advance')
            ->where('source_id', $voucher->id)
            ->delete();
    }

    /**
     * Post a refund as a ledger Payment (outflow) row in the voucher's book.
     */
    public function postRefundLedger(
        SaleAdvanceVoucher $voucher,
        array $refund,
        float $amount,
    ): void {
        LedgerEntry::create([
            'organization_id' => $voucher->organization_id,
            'book_type' => $voucher->book_target,
            'source_type' => 'sale_advance',
            'source_id' => $voucher->id,
            'entry_date' => $refund['refund_date'],
            'branch_id' => $voucher->branch_id,
            'voucher_no' => $refund['payment_vr'] ?? $voucher->voucher_no,
            'product_code_ref' => $voucher->voucher_no,
            'customer_name' => $voucher->customer_name,
            'descriptions' => 'Sale Advance Refund',
            'coa_id' => $voucher->coa_id,
            'coa_name' => SaleAdvanceVoucher::COA_LABELS[$voucher->coa_id] ?? 'Sale Advance',
            'method' => $refund['method'] ?? null,
            'bank_code' => $refund['bank_code'] ?? null,
            'bank_name' => $refund['bank_name'] ?? null,
            'holder_name' => $refund['holder_name'] ?? null,
            'bank_account' => $refund['bank_account'] ?? null,
            'receipt_amount' => 0,
            'payment_amount' => $amount,
            'transaction_type' => 'အရောင်း',
            'for_cash_flow' => ($refund['method'] ?? '') === 'Cash',
            'remark' => $refund['remark'] ?? null,
            'created_by' => $voucher->created_by,
        ]);
    }

    /**
     * Recompute a voucher's used_amount/use_date/invoice_no from all live
     * sales-invoice payment lines that reference it. Called after invoice
     * payment replacement (and after release on edit/void).
     */
    public function recomputeUsage(string $orgId, string $voucherId): void
    {
        $voucher = SaleAdvanceVoucher::where('organization_id', $orgId)
            ->lockForUpdate()
            ->find($voucherId);
        if (! $voucher) {
            return;
        }

        $lines = SalesInvoicePayment::query()
            ->where('sale_advance_voucher_id', $voucher->id)
            ->whereHas('invoice', fn ($q) => $q
                ->whereNull('deleted_at')
                ->whereNotIn('status', ['void', 'cancelled']))
            ->with('invoice:id,invoice_no,invoice_date')
            ->get();

        $voucher->used_amount = round((float) $lines->sum('receipt'), 2);
        $latest = $lines->sortByDesc(fn ($l) => $l->invoice?->invoice_date ?? '')->first();
        $voucher->use_date = $latest?->invoice?->invoice_date;
        $voucher->invoice_no = $latest?->invoice?->invoice_no;
        $voucher->refreshTotals();

        $available = (float) $voucher->total_receipt_amount
            - (float) $voucher->refund_amount;
        if ($voucher->used_amount > $available + 0.005) {
            throw ValidationException::withMessages([
                'payments' => ["Advance redemption exceeds available balance on {$voucher->voucher_no} (requested ".number_format($voucher->used_amount, 2).", available ".number_format(max(0, $available), 2).")."],
            ]);
        }

        $voucher->save();
    }

    /** Recompute usage for a set of voucher ids (old ∪ new after payment swap). */
    public function recomputeUsageFor(string $orgId, iterable $voucherIds): void
    {
        foreach (collect($voucherIds)->filter()->unique() as $id) {
            $this->recomputeUsage($orgId, (string) $id);
        }
    }

    /**
     * Validate that every 'Advance' payment line names a live voucher with
     * enough balance (checked again during recompute inside the transaction).
     * Advances may only be spent at the branch where they were received.
     */
    public function validateAdvanceLines(
        string $orgId,
        array $payments,
        ?string $invoiceBranchId = null,
        ?string $invoiceMetal = null,
    ): void {
        $metal = SaleAdvanceVoucher::normalizeJewelleryType($invoiceMetal, false);
        foreach ($payments as $line) {
            if (($line['paid_type'] ?? null) !== 'Advance') {
                continue;
            }
            $voucherId = $line['sale_advance_voucher_id'] ?? null;
            if (! $voucherId) {
                throw ValidationException::withMessages([
                    'payments' => ['An Advance payment row needs a linked Sale Advance voucher.'],
                ]);
            }
            $voucher = SaleAdvanceVoucher::where('organization_id', $orgId)->find($voucherId);
            if (! $voucher) {
                throw ValidationException::withMessages([
                    'payments' => ['Linked Sale Advance voucher not found.'],
                ]);
            }
            if ($invoiceBranchId
                && (string) ($voucher->branch_id ?? '') !== (string) $invoiceBranchId) {
                throw ValidationException::withMessages([
                    'payments' => [
                        'Sale Advance can only be used at the branch where it was received ('
                        .($voucher->voucher_no ?? 'advance').').',
                    ],
                ]);
            }
            $advanceMetal = SaleAdvanceVoucher::normalizeJewelleryType($voucher->jewellery_type, false);
            if ($metal && $advanceMetal && $advanceMetal !== $metal) {
                throw ValidationException::withMessages([
                    'payments' => [
                        'Sale Advance '.($voucher->voucher_no ?? '')
                        .' is earmarked for '.SaleAdvanceVoucher::jewelleryTypeLabel($advanceMetal)
                        .' and cannot be used on a '.SaleAdvanceVoucher::jewelleryTypeLabel($metal)
                        .' invoice.',
                    ],
                ]);
            }
        }
    }
}
