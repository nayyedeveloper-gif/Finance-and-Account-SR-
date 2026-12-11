<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_sale_advance_vouchers', function (Blueprint $table) {
            // diamond | platinum | gold — which metal the deposit is earmarked for.
            // Existing vouchers predate the column and are all diamond invoices.
            $table->string('jewellery_type', 20)->default('diamond')->index();
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_sale_advance_vouchers', function (Blueprint $table) {
            $table->dropIndex(['jewellery_type']);
            $table->dropColumn('jewellery_type');
        });
    }
};
