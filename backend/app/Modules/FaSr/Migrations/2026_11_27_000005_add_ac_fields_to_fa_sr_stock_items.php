<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->string('purchase_vr', 80)->nullable()->after('voucher_no');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->dropColumn('purchase_vr');
        });
    }
};
