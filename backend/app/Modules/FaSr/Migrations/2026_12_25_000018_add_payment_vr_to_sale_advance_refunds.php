<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * One refund submission = one Payment Vr (PV-SARF S1 141226001); the
 * submission's split lines (Cash + Bank) share that VR.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_sale_advance_refunds', function (Blueprint $table) {
            $table->string('payment_vr', 60)->nullable()->index()->after('refund_date');
        });

        // Backfill: group existing refund lines by (voucher, refund_date)
        // into one Payment Vr each, and retarget their synced ledger rows.
        $refunds = DB::table('fa_sr_sale_advance_refunds')
            ->whereNull('payment_vr')
            ->orderBy('refund_date')
            ->orderBy('created_at')
            ->get(['id', 'sale_advance_voucher_id', 'refund_date']);
        if ($refunds->isEmpty()) {
            return;
        }

        $grouped = $refunds->groupBy(
            fn ($r) => $r->sale_advance_voucher_id.'|'.$r->refund_date
        );
        $counters = [];

        foreach ($grouped as $key => $lines) {
            [$voucherId, $date] = explode('|', $key);
            $voucher = DB::table('fa_sr_sale_advance_vouchers')->find($voucherId);
            if (! $voucher) {
                continue;
            }
            $orgId = $voucher->organization_id;
            $branchCode = 'S'.$this->branchDigit($orgId, $voucher->branch_id);
            $datePart = \Carbon\Carbon::parse($date)->format('dmY');
            $base = "PV-SARF {$branchCode} {$datePart}";

            $existing = DB::table('fa_sr_sale_advance_refunds')
                ->where('payment_vr', 'like', $base.'%')
                ->distinct()
                ->pluck('payment_vr')
                ->count();
            $counters[$base] = max($counters[$base] ?? 0, $existing);
            $vr = $base.str_pad((string) (++$counters[$base]), 3, '0', STR_PAD_LEFT);

            DB::table('fa_sr_sale_advance_refunds')
                ->whereIn('id', $lines->pluck('id'))
                ->update(['payment_vr' => $vr]);

            // Synced ledger Payment rows for that voucher/date now carry the VR.
            DB::table('fa_sr_ledger_entries')
                ->where('source_type', 'sale_advance')
                ->where('source_id', $voucherId)
                ->where('entry_date', $date)
                ->where('descriptions', 'Sale Advance Refund')
                ->where('payment_amount', '>', 0)
                ->update([
                    'voucher_no' => $vr,
                    'product_code_ref' => $voucher->voucher_no,
                ]);
        }
    }

    public function down(): void
    {
        Schema::table('fa_sr_sale_advance_refunds', function (Blueprint $table) {
            $table->dropIndex(['payment_vr']);
            $table->dropColumn('payment_vr');
        });
    }

    private function branchDigit(string $orgId, ?string $branchId): string
    {
        if (! $branchId) {
            return '0';
        }
        $shopNo = DB::table('branches')
            ->where('organization_id', $orgId)
            ->where('id', $branchId)
            ->value('mtl_shop_no');

        $ascii = strtr((string) $shopNo, [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
        return preg_match('/\d+/', $ascii, $m) ? (string) (int) $m[0] : '0';
    }
};
