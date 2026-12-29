<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('fa_sr_advance_payments') && ! Schema::hasColumn('fa_sr_advance_payments', 'is_opening')) {
            Schema::table('fa_sr_advance_payments', function (Blueprint $table) {
                $table->boolean('is_opening')->default(false)->after('status');
            });
        }

        if (Schema::hasTable('fa_sr_sale_advance_vouchers') && ! Schema::hasColumn('fa_sr_sale_advance_vouchers', 'is_opening')) {
            Schema::table('fa_sr_sale_advance_vouchers', function (Blueprint $table) {
                $table->boolean('is_opening')->default(false)->after('status');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('fa_sr_advance_payments') && Schema::hasColumn('fa_sr_advance_payments', 'is_opening')) {
            Schema::table('fa_sr_advance_payments', function (Blueprint $table) {
                $table->dropColumn('is_opening');
            });
        }

        if (Schema::hasTable('fa_sr_sale_advance_vouchers') && Schema::hasColumn('fa_sr_sale_advance_vouchers', 'is_opening')) {
            Schema::table('fa_sr_sale_advance_vouchers', function (Blueprint $table) {
                $table->dropColumn('is_opening');
            });
        }
    }
};
