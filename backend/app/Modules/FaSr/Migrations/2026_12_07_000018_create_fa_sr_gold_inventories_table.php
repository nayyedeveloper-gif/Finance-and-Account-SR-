<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_gold_inventories', function (Blueprint $table) {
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
            $table->string('colour_type', 120)->nullable();
            $table->string('every_long_string_ring', 120)->nullable();

            // M..P Original weight: kyat/pe/ywe inputs, gram computed
            $table->decimal('original_kyat', 18, 4)->nullable();
            $table->decimal('original_pe', 18, 4)->nullable();
            $table->decimal('original_ywe', 18, 4)->nullable();

            // Q..T Adjustment: gram input (signed), kyat/pe/ywe computed
            $table->decimal('adjustment_gram', 18, 4)->nullable();

            // U..X Update weight = Original + Adjustment (computed, not stored)

            // Y..AB ပန်းတိမ် wastage: kyat/pe/ywe inputs, gram computed
            $table->decimal('pan_theim_kyat', 18, 4)->nullable();
            $table->decimal('pan_theim_pe', 18, 4)->nullable();
            $table->decimal('pan_theim_ywe', 18, 4)->nullable();

            // AC..AF လက္ကား wastage
            $table->decimal('let_khar_kyat', 18, 4)->nullable();
            $table->decimal('let_khar_pe', 18, 4)->nullable();
            $table->decimal('let_khar_ywe', 18, 4)->nullable();

            // AG..AJ လက်လီ wastage
            $table->decimal('let_lee_kyat', 18, 4)->nullable();
            $table->decimal('let_lee_pe', 18, 4)->nullable();
            $table->decimal('let_lee_ywe', 18, 4)->nullable();

            // AK..AM လက်ခ fees
            $table->decimal('pan_theim_fee', 18, 2)->nullable();
            $table->decimal('let_khar_fee', 18, 2)->nullable();
            $table->decimal('let_lee_fee', 18, 2)->nullable();

            // AN..AP gem / plate charges
            $table->decimal('gem_opening', 18, 4)->nullable();
            $table->decimal('gem_amount', 18, 2)->nullable();
            $table->decimal('plate_fee', 18, 2)->nullable();

            // AQ Gold Price, AR Purchase Amount (computed, not stored)
            $table->decimal('gold_price', 18, 2)->nullable();

            // AS Internal Purchase (original buy) + Stock Branch (current location)
            $table->string('internal_purchase', 120)->nullable();
            $table->uuid('branch_id')->nullable()->index();
            $table->string('stock_branch', 120)->nullable();
            $table->uuid('stock_branch_id')->nullable()->index();

            // AT..AX qty / movement
            $table->decimal('opening_qty', 18, 4)->nullable();
            $table->decimal('purchase_qty', 18, 4)->nullable();
            $table->decimal('transfer_in_qty', 18, 4)->nullable();
            $table->decimal('transfer_out_qty', 18, 4)->nullable();
            $table->date('out_of_date')->nullable();
            $table->decimal('out_qty', 18, 4)->nullable();
            $table->string('out_type', 120)->nullable();

            // AY Closing Qty = AT+AU-AW, AZ Closing Gram = AY*X (computed, not stored)

            $table->timestamps();

            $table->index(['organization_id', 'sort_order']);
            $table->index(['organization_id', 'item_code']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_gold_inventories');
    }
};
