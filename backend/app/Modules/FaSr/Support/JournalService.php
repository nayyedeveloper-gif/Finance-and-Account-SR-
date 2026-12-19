<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\Journal;
use App\Modules\FaSr\Models\LedgerEntry;

/**
 * Journal support:
 *  - JR No generation (JR-S1 MMYY NNN)
 *  - journals are not posted to the Cash Book or Director Office Book
 */
class JournalService
{
    public const PREFIX = 'JR';

    /** JR-S1 1226 001 — per (org, prefix+MMYY) sequence. */
    public function nextJrNo(
        string $orgId,
        ?string $branchId,
        string $journalDate,
    ): string {
        $branchCode = 'S'.$this->branchDigit($orgId, $branchId);
        $monthPart = \Carbon\Carbon::parse($journalDate)->format('my');
        $base = self::PREFIX."-{$branchCode} {$monthPart} ";

        $count = Journal::withTrashed()
            ->where('organization_id', $orgId)
            ->where('jr_no', 'like', $base.'%')
            ->count();

        return $base.str_pad((string) ($count + 1), 3, '0', STR_PAD_LEFT);
    }

    /** Remove any ledger rows previously posted from this journal. */
    public function syncLedger(Journal $journal): void
    {
        $this->unsyncLedger($journal);
    }

    /** Drop journal-sourced ledger rows from both books. */
    public function unsyncLedger(Journal $journal): void
    {
        LedgerEntry::where('organization_id', $journal->organization_id)
            ->where('source_type', 'journal')
            ->where('source_id', $journal->id)
            ->forceDelete();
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
