<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

return new class extends Migration
{
    /**
     * Safety net: any receivable carrying a cumulative receipt_amount but
     * no installment rows gets an initial fa_sr_ar_receipts line so its
     * Receipt Date / Vr / Amount history is preserved and auditable.
     */
    public function up(): void
    {
        DB::table('fa_sr_account_receivables')
            ->whereNull('deleted_at')
            ->where('receipt_amount', '>', 0)
            ->whereNotExists(function ($q) {
                $q->select(DB::raw(1))
                    ->from('fa_sr_ar_receipts')
                    ->whereColumn('fa_sr_ar_receipts.account_receivable_id', 'fa_sr_account_receivables.id')
                    ->whereNull('fa_sr_ar_receipts.deleted_at');
            })
            ->orderBy('created_at')
            ->chunkById(200, function ($rows) {
                $now = now();
                $insert = $rows->map(fn ($ar) => [
                    'id' => (string) Str::uuid(),
                    'organization_id' => $ar->organization_id,
                    'account_receivable_id' => $ar->id,
                    'receipt_date' => $ar->receipt_date ?? $ar->sale_date ?? $now->toDateString(),
                    'receipt_vr' => $ar->receipt_vr,
                    'method' => 'Cash',
                    'bank_code' => null,
                    'bank_name' => null,
                    'holder_name' => null,
                    'bank_account' => null,
                    'coa_id' => null,
                    'coa_name' => null,
                    'amount' => $ar->receipt_amount,
                    'remark' => 'Migrated opening receipt',
                    'created_by' => $ar->created_by,
                    'created_at' => $now,
                    'updated_at' => $now,
                    'deleted_at' => null,
                ])->all();

                if ($insert) {
                    DB::table('fa_sr_ar_receipts')->insert($insert);
                }
            }, 'id');
    }

    public function down(): void
    {
        DB::table('fa_sr_ar_receipts')
            ->where('remark', 'Migrated opening receipt')
            ->delete();
    }
};
