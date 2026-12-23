<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Shan Shan NK Gold (Shan Shan NK) stock — workbook 29 Software ( Shan Shan NK Gold Inventory ).xlsx.
 * No adjustment columns: Shan Shan NK Gold has no adjustment workflow.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_gold_nk_inventories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);

            $table->date('register_date')->nullable();
            $table->date('goldsmith_date')->nullable();
            $table->string('item_code', 120)->nullable();

            $table->string('item_group', 120)->nullable();
            $table->uuid('item_group_id')->nullable()->index();
            $table->string('item_type', 120)->nullable();
            $table->uuid('item_type_id')->nullable()->index();
            $table->string('item_category', 120)->nullable();
            $table->uuid('item_category_id')->nullable()->index();
            $table->string('item_name', 255)->nullable();
            $table->string('density', 120)->nullable();
            $table->uuid('density_id')->nullable()->index();
            $table->string('density_prefix', 40)->nullable();
            $table->string('production_type', 120)->nullable();
            $table->uuid('production_type_id')->nullable()->index();
            $table->string('smith_name', 120)->nullable();
            $table->uuid('smith_id')->nullable()->index();
            $table->string('every_long_string_ring', 40)->nullable();

            // Original weight inputs (K/P/Y). Gram / purchase amount / closing
            // are stored after server-side formula evaluation.
            $table->decimal('original_k', 18, 4)->nullable();
            $table->decimal('original_p', 18, 4)->nullable();
            $table->decimal('original_y', 18, 4)->nullable();
            $table->decimal('original_gram', 18, 4)->nullable();

            $table->decimal('pan_theim_fee', 18, 2)->nullable();
            $table->decimal('let_khar_fee', 18, 2)->nullable();
            $table->decimal('let_lee_fee', 18, 2)->nullable();
            $table->decimal('gold_price', 18, 2)->nullable();
            $table->decimal('purchase_amount', 18, 2)->nullable();

            $table->string('internal_purchase', 120)->nullable();
            $table->uuid('branch_id')->nullable()->index();
            $table->string('branch_name', 120)->nullable();

            $table->decimal('opening_qty', 18, 4)->nullable();
            $table->decimal('purchase_qty', 18, 4)->nullable();
            $table->date('out_of_date')->nullable();
            $table->decimal('out_qty', 18, 4)->nullable();
            $table->string('out_type', 120)->nullable();
            $table->decimal('closing_qty', 18, 4)->nullable();
            $table->decimal('closing_gram', 18, 4)->nullable();

            $table->uuid('deleted_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'sort_order']);
            $table->index(['organization_id', 'item_code']);
            $table->index(['organization_id', 'branch_id']);

            $table->foreign('item_group_id')->references('id')->on('fa_sr_item_groups')->nullOnDelete();
            $table->foreign('item_type_id')->references('id')->on('fa_sr_item_types')->nullOnDelete();
            $table->foreign('item_category_id')->references('id')->on('fa_sr_item_categories')->nullOnDelete();
            $table->foreign('density_id')->references('id')->on('fa_sr_densities')->nullOnDelete();
            $table->foreign('production_type_id')->references('id')->on('fa_sr_production_types')->nullOnDelete();
            $table->foreign('smith_id')->references('id')->on('fa_sr_smith_names')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_gold_nk_inventories');
    }
};
