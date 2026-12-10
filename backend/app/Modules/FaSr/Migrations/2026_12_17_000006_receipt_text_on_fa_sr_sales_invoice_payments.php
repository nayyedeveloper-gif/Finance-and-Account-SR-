<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Receipt lines accept free text (receipt references like "RCP-001"),
 * not just money — widen the column from decimal to varchar.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_sales_invoice_payments', function (Blueprint $table) {
            $table->string('receipt', 120)->nullable()->default(null)->change();
        });

        DB::table('fa_sr_sales_invoice_payments')
            ->whereIn('receipt', ['0', '0.0', '0.00'])
            ->update(['receipt' => null]);
    }

    public function down(): void
    {
        Schema::table('fa_sr_sales_invoice_payments', function (Blueprint $table) {
            $table->decimal('receipt', 18, 2)->default(0)->change();
        });
    }
};
