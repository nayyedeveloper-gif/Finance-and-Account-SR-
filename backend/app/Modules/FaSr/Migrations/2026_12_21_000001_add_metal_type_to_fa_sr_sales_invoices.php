<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            // diamond | gold | platinum — existing rows are diamond invoices.
            $table->string('metal_type', 20)->default('diamond')->index()->after('book_type');

            // Gold Sale Invoice item block (Voucher123.xlsx — Gold Sale Invoice)
            $table->text('descriptions')->nullable()->after('goldsmith_date');
            $table->decimal('item_kyat', 14, 4)->nullable()->after('descriptions');
            $table->decimal('item_pe', 14, 4)->nullable()->after('item_kyat');
            $table->decimal('item_ywe', 14, 4)->nullable()->after('item_pe');
            $table->decimal('item_gram', 14, 4)->nullable()->after('item_ywe');
            $table->decimal('wastage_kyat', 14, 4)->nullable()->after('item_gram');
            $table->decimal('wastage_pe', 14, 4)->nullable()->after('wastage_kyat');
            $table->decimal('wastage_ywe', 14, 4)->nullable()->after('wastage_pe');
            $table->decimal('wastage_gram', 14, 4)->nullable()->after('wastage_ywe');
            $table->decimal('fee_other_amount', 18, 2)->nullable()->after('wastage_gram');
            $table->decimal('item_weight_update', 14, 4)->nullable()->after('fee_other_amount');
            $table->decimal('let_khar_wastage', 14, 4)->nullable()->after('item_weight_update');
            $table->decimal('let_lee_wastage', 14, 4)->nullable()->after('let_khar_wastage');
            $table->decimal('let_khar_fee', 18, 2)->nullable()->after('let_lee_wastage');
            $table->decimal('let_lee_fee', 18, 2)->nullable()->after('let_khar_fee');
            $table->decimal('kyauk_value', 18, 2)->nullable()->after('let_lee_fee');
            $table->decimal('nari_diamond_value', 18, 2)->nullable()->after('kyauk_value');
            $table->decimal('pe16_price', 18, 2)->nullable()->after('nari_diamond_value');
            $table->decimal('item_total_amount', 18, 2)->nullable()->after('pe16_price');

            // Platinum Sale Invoice item block
            $table->decimal('pe1_gram_price', 18, 2)->nullable()->after('item_total_amount');
            $table->decimal('ready_to_sale_gram', 14, 4)->nullable()->after('pe1_gram_price');
            $table->decimal('ready_to_sale_amount', 18, 2)->nullable()->after('ready_to_sale_gram');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->dropColumn([
                'metal_type',
                'descriptions',
                'item_kyat', 'item_pe', 'item_ywe', 'item_gram',
                'wastage_kyat', 'wastage_pe', 'wastage_ywe', 'wastage_gram',
                'fee_other_amount', 'item_weight_update',
                'let_khar_wastage', 'let_lee_wastage',
                'let_khar_fee', 'let_lee_fee',
                'kyauk_value', 'nari_diamond_value', 'pe16_price',
                'item_total_amount',
                'pe1_gram_price', 'ready_to_sale_gram', 'ready_to_sale_amount',
            ]);
        });
    }
};
