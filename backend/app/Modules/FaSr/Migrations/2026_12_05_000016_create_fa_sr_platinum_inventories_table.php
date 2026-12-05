<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_platinum_inventories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);

            // A..B dates
            $table->date('register_date')->nullable();
            $table->date('goldsmith_date')->nullable();

            // C..M identity / masters (Item Code drives autofill from Item Master)
            $table->string('item_code', 120)->nullable();
            $table->string('item_group', 120)->nullable();
            $table->string('item_type', 120)->nullable();
            $table->string('item_category', 120)->nullable();
            $table->string('item_name', 255)->nullable();
            $table->string('density', 120)->nullable();
            $table->string('density_prefix', 40)->nullable();
            $table->string('production_type', 120)->nullable();
            $table->string('smith_name', 120)->nullable();
            $table->string('colour_type', 120)->nullable();
            $table->string('every_long_string_ring', 120)->nullable();

            // N..P gram / pricing
            $table->decimal('original_gram', 18, 4)->nullable();
            $table->decimal('adjustment_gram', 18, 4)->nullable();
            // Ready to Sale Gram = N + O (computed, not stored)
            $table->decimal('gram_price', 18, 2)->nullable();
            // Purchase Amount = Q * N (computed, not stored)

            // S Internal Purchase (branch/shop)
            $table->string('internal_purchase', 120)->nullable();
            $table->uuid('branch_id')->nullable()->index();
            $table->string('stock_branch', 120)->nullable();
            $table->uuid('stock_branch_id')->nullable()->index();

            // T..X qty / movement
            $table->decimal('opening_qty', 18, 4)->nullable();
            $table->decimal('purchase_qty', 18, 4)->nullable();
            $table->decimal('transfer_in_qty', 18, 4)->nullable();
            $table->decimal('transfer_out_qty', 18, 4)->nullable();
            $table->date('out_of_date')->nullable();
            $table->decimal('out_qty', 18, 4)->nullable();
            $table->string('out_type', 120)->nullable();

            // Y Closing Qty = T+U−W, Z Closing Gram = Y*P (computed, not stored)

            $table->timestamps();

            $table->index(['organization_id', 'sort_order']);
            $table->index(['organization_id', 'item_code']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_platinum_inventories');
    }
};
