<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            if (! Schema::hasColumn('fa_sr_sales_invoices', 'discount_percent')) {
                $table->decimal('discount_percent', 8, 2)->nullable()->after('discount_amount');
            }
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            if (Schema::hasColumn('fa_sr_sales_invoices', 'discount_percent')) {
                $table->dropColumn('discount_percent');
            }
        });
    }
};
