<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Receipt goes back to a money amount — revert the varchar widening
 * from 2026_12_17_000006. Non-numeric text values cast to NULL → 0.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::statement(
            'ALTER TABLE fa_sr_sales_invoice_payments ALTER COLUMN receipt TYPE NUMERIC(18,2) '
            ."USING NULLIF(regexp_replace(receipt, '[^0-9.\\-]', '', 'g'), '')::numeric"
        );
        DB::table('fa_sr_sales_invoice_payments')->whereNull('receipt')->update(['receipt' => 0]);

        Schema::table('fa_sr_sales_invoice_payments', function (Blueprint $table) {
            $table->decimal('receipt', 18, 2)->default(0)->nullable(false)->change();
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_sales_invoice_payments', function (Blueprint $table) {
            $table->string('receipt', 120)->nullable()->default(null)->change();
        });
    }
};
