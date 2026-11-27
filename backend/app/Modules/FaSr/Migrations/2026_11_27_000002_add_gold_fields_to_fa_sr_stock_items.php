<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->string('original_density', 120)->nullable()->after('smith_name');
            $table->string('density', 120)->nullable()->after('original_density');
            $table->decimal('gem_pieces', 14, 4)->nullable()->after('density');
            $table->decimal('gem_value', 18, 2)->nullable()->after('gem_pieces');

            $table->decimal('w_k', 14, 6)->nullable();
            $table->decimal('w_p', 14, 6)->nullable();
            $table->decimal('w_y', 14, 6)->nullable();
            $table->decimal('w_gram', 14, 6)->nullable();

            $table->decimal('gs_k', 14, 6)->nullable();
            $table->decimal('gs_p', 14, 6)->nullable();
            $table->decimal('gs_y', 14, 6)->nullable();
            $table->decimal('gs_gram', 14, 6)->nullable();

            $table->decimal('ws_k', 14, 6)->nullable();
            $table->decimal('ws_p', 14, 6)->nullable();
            $table->decimal('ws_y', 14, 6)->nullable();
            $table->decimal('ws_gram', 14, 6)->nullable();

            $table->decimal('sa_k', 14, 6)->nullable();
            $table->decimal('sa_p', 14, 6)->nullable();
            $table->decimal('sa_y', 14, 6)->nullable();
            $table->decimal('sa_gram', 14, 6)->nullable();

            $table->decimal('sa2_k', 14, 6)->nullable();
            $table->decimal('sa2_p', 14, 6)->nullable();
            $table->decimal('sa2_y', 14, 6)->nullable();
            $table->decimal('sa2_gram', 14, 6)->nullable();

            $table->decimal('goldsmith_fee', 18, 2)->nullable();
            $table->decimal('lakka_fee', 18, 2)->nullable();
            $table->decimal('sales_fee', 18, 2)->nullable();
            $table->decimal('purchase_gold_price', 18, 2)->nullable();
            $table->decimal('purchase_amount', 18, 2)->nullable();

            $table->decimal('closing_gram', 14, 6)->nullable();
            $table->string('purchase_supplier', 180)->nullable();
            $table->date('gs_date')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->dropColumn([
                'original_density',
                'density',
                'gem_pieces',
                'gem_value',
                'w_k', 'w_p', 'w_y', 'w_gram',
                'gs_k', 'gs_p', 'gs_y', 'gs_gram',
                'ws_k', 'ws_p', 'ws_y', 'ws_gram',
                'sa_k', 'sa_p', 'sa_y', 'sa_gram',
                'sa2_k', 'sa2_p', 'sa2_y', 'sa2_gram',
                'goldsmith_fee',
                'lakka_fee',
                'sales_fee',
                'purchase_gold_price',
                'purchase_amount',
                'closing_gram',
                'purchase_supplier',
                'gs_date',
            ]);
        });
    }
};
