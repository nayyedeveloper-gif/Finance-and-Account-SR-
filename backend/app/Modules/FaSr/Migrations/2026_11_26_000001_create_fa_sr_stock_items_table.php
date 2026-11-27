<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_stock_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('stock_type', 40)->index(); // diamond | gold | platinum | ac | accessories

            $table->date('register_date')->nullable();
            $table->string('item_code', 100);
            $table->date('goldsmith_date')->nullable();
            $table->string('item_category', 120)->nullable();
            $table->string('item_name', 255)->nullable();
            $table->string('diamond_gem', 80)->nullable();
            $table->string('new_return', 80)->nullable();
            $table->string('smith_name', 120)->nullable();
            $table->string('item_type', 120)->nullable();
            $table->string('every_long_string_ring', 120)->nullable();
            $table->decimal('dia_qty', 14, 4)->nullable();
            $table->decimal('gems_qty', 14, 4)->nullable();
            $table->decimal('diamond_carat', 14, 6)->nullable();
            $table->decimal('gems_carat', 14, 6)->nullable();
            $table->decimal('gram', 14, 6)->nullable();
            $table->decimal('original_price', 18, 2)->nullable();
            $table->decimal('gia_price', 18, 2)->nullable();
            $table->decimal('ready_to_sale_price', 18, 2)->nullable();
            $table->string('branch', 180)->nullable();
            $table->string('branch_prefix', 80)->nullable();
            $table->decimal('opening', 14, 4)->nullable();
            $table->decimal('purchase', 14, 4)->nullable();
            $table->decimal('inventory_out', 14, 4)->nullable();
            $table->string('voucher_no', 80)->nullable();
            $table->string('customer_name', 180)->nullable();
            $table->string('nrc_no', 80)->nullable();
            $table->string('phone_number', 60)->nullable();
            $table->string('address', 255)->nullable();
            $table->decimal('closing_qty', 14, 4)->nullable();
            $table->decimal('closing_amount', 18, 2)->nullable();
            $table->text('remark')->nullable();
            $table->decimal('dial_box_fee', 18, 2)->nullable();
            $table->string('gender_wear', 80)->nullable();

            $table->timestamps();
            $table->softDeletes();

            $table->foreign('organization_id')->references('id')->on('organizations')->onDelete('cascade');
            $table->index(['organization_id', 'stock_type']);
            $table->index(['organization_id', 'stock_type', 'item_code']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_stock_items');
    }
};
