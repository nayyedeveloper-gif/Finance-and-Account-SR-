<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->string('transaction_type', 80)->nullable()->after('address');
            $table->string('sale_prefix', 80)->nullable()->after('transaction_type');
            $table->string('sale_name', 180)->nullable()->after('sale_prefix');
            $table->string('on_off', 40)->nullable()->after('sale_name');
            $table->decimal('change_percent', 10, 4)->nullable()->after('on_off');
            $table->decimal('return_percent', 10, 4)->nullable()->after('change_percent');
            $table->decimal('ready_to_sale_amount', 18, 2)->nullable()->after('return_percent');
            $table->decimal('amount_different', 18, 2)->nullable()->after('ready_to_sale_amount');
            $table->decimal('discount', 18, 2)->nullable()->after('amount_different');
            $table->text('sale_note')->nullable()->after('discount');
            $table->string('old_new', 40)->nullable()->after('sale_note');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->dropColumn([
                'transaction_type',
                'sale_prefix',
                'sale_name',
                'on_off',
                'change_percent',
                'return_percent',
                'ready_to_sale_amount',
                'amount_different',
                'discount',
                'sale_note',
                'old_new',
            ]);
        });
    }
};
