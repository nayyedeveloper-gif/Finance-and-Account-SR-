<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            // အကြောင်းအရာ — per-row { on, exchange_pct, sale_pct, remark } for
            // ပုံမှန်အရောင်း / Promotion အရောင်း (percent-only middle columns).
            $table->jsonb('sale_reason')->nullable()->after('sale_type');
        });

        // Backfill checked rows from the legacy single-value sale_type.
        DB::table('fa_sr_sales_invoices')
            ->whereIn('sale_type', ['normal', 'promotion'])
            ->update([
                'sale_reason' => DB::raw("jsonb_build_object(sale_type, jsonb_build_object('on', true, 'exchange_pct', null, 'sale_pct', null, 'remark', null))"),
            ]);
    }

    public function down(): void
    {
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->dropColumn('sale_reason');
        });
    }
};
