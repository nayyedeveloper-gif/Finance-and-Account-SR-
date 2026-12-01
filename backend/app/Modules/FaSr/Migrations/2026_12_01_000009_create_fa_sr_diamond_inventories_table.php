<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_diamond_inventories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);

            // A..B dates
            $table->date('register_date')->nullable();
            $table->date('goldsmith_date')->nullable();

            // C..L identity / masters (Item Code drives autofill from Item Master)
            $table->string('item_code', 120)->nullable();
            $table->string('item_group', 120)->nullable();
            $table->string('item_type', 120)->nullable();
            $table->string('item_category', 120)->nullable();
            $table->string('item_name', 255)->nullable();
            $table->string('density', 120)->nullable();
            $table->string('density_prefix', 40)->nullable();
            $table->string('production_type', 120)->nullable();
            $table->string('smith_name', 120)->nullable();
            $table->string('every_long_string_ring', 120)->nullable();

            // M..Q physical
            $table->decimal('diamond_qty', 18, 4)->nullable();
            $table->decimal('gem_qty', 18, 4)->nullable();
            $table->decimal('diamond_carat', 18, 4)->nullable();
            $table->decimal('gem_carat', 18, 4)->nullable();
            $table->decimal('total_gram', 18, 4)->nullable();

            // R Original Price (manual / Item Master). S GIA Price is computed (SUMIFS).
            $table->decimal('original_price', 18, 2)->nullable();

            // T Adjustment (manual). U Ready to Sale = R+S+T (computed).
            $table->decimal('adjustment', 18, 2)->nullable();

            // V Internal Purchase (branch/shop)
            $table->string('internal_purchase', 120)->nullable();

            // W..AA qty / movement
            $table->decimal('opening_qty', 18, 4)->nullable();
            $table->decimal('purchase_qty', 18, 4)->nullable();
            $table->date('out_of_date')->nullable();
            $table->decimal('out_qty', 18, 4)->nullable();
            $table->string('out_type', 120)->nullable();

            // AB Closing Qty = W+X−Z, AC Closing Amount = AB*U (computed, not stored)

            $table->timestamps();

            $table->index(['organization_id', 'sort_order']);
            $table->index(['organization_id', 'item_code']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_diamond_inventories');
    }
};
