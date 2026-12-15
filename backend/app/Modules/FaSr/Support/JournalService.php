<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\Journal;
use App\Modules\FaSr\Models\LedgerEntry;

/**
 * Journal support:
 *  - JR No generation (JRC-S1 MMYY NNN on Cash Book · JRD-… on
 *    Director Office Book)
 *  - double-entry posting: each journal line becomes one ledger row in
 *    the journal's book (Debit → Receipt, Credit → Payment, CF →
 *    For Cash Flow). Lines are re-posted inside the caller's transaction.
 */
class JournalService
{
    /** 'JRC' on Cash Book, 'JRD' on Director Office Book. */
    public const PREFIXES = [
        'cash_book' => 'JRC',
        'director_office_book' => 'JRD',
    ];

    /** JRC-S1 1226 001 — per (org, prefix+MMYY) sequence. */
    public function nextJrNo(
        string $orgId,
        string $bookTarget,
        ?string $branchId,
        string $journalDate,
    ): string {
        $prefix = self::PREFIXES[$bookTarget] ?? 'JRX';
        $branchCode = 'S'.$this->branchDigit($orgId, $branchId);
        $monthPart = \Carbon\Carbon::parse($journalDate)->format('my');
        $base = "{$prefix}-{$branchCode} {$monthPart} ";

        $count = Journal::withTrashed()
            ->where('organization_id', $orgId)
            ->where('jr_no', 'like', $base.'%')
            ->count();

        return $base.str_pad((string) ($count + 1), 3, '0', STR_PAD_LEFT);
    }

    /**
     * Re-post all lines of the journal as ledger rows — Voucher No = JR No,
     * Debit → Receipt column, Credit → Payment column, CF → for_cash_flow.
     */
    public function syncLedger(Journal $journal): void
    {
        LedgerEntry::where('organization_id', $journal->organization_id)
            ->where('source_type', 'journal')
            ->where('source_id', $journal->id)
            ->forceDelete();

        foreach ($journal->lines as $line) {
            $debit = round((float) $line->debit, 2);
            $credit = round((float) $line->credit, 2);
            if ($debit <= 0 && $credit <= 0) {
                continue;
            }

            LedgerEntry::create([
                'organization_id' => $journal->organization_id,
                'book_type' => $journal->book_target,
                'source_type' => 'journal',
                'source_id' => $journal->id,
                'journal_line_id' => $line->id,
                'entry_date' => $journal->journal_date,
                'branch_id' => $journal->branch_id,
                'voucher_no' => $journal->jr_no,
                'product_code_ref' => $line->product_code_ref,
                'descriptions' => $line->description,
                'coa_id' => $line->coa_id,
                'coa_name' => $line->coa_name,
                'receipt_amount' => $debit,
                'payment_amount' => $credit,
                'transaction_type' => $debit > 0 ? 'အရောင်း' : 'အဝယ်',
                'for_cash_flow' => (bool) $line->cf,
                'remark' => $line->remark,
                'created_by' => $journal->created_by,
            ]);
        }
    }

    /** Soft-delete all journal-sourced ledger rows (on journal delete). */
    public function unsyncLedger(Journal $journal): void
    {
        LedgerEntry::where('organization_id', $journal->organization_id)
            ->where('source_type', 'journal')
            ->where('source_id', $journal->id)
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
