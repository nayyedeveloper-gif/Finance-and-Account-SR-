<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_diamond_adjustments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);

            $table->date('adjustment_date')->nullable();
            $table->string('repair_invoice', 120)->nullable();
            $table->string('item_code', 120)->nullable();
            $table->string('item_category', 120)->nullable();

            // Original Information (VLOOKUP / SUMIFS from Diamond Inventory)
            $table->decimal('original_diamond_qty', 18, 4)->nullable();
            $table->decimal('original_gem_qty', 18, 4)->nullable();
            $table->decimal('original_diamond_carat', 18, 4)->nullable();
            $table->decimal('original_gem_carat', 18, 4)->nullable();
            $table->decimal('original_total_gram', 18, 4)->nullable();
            $table->decimal('original_amount', 18, 2)->nullable();

            // Repair Finish Information (manual inputs)
            $table->decimal('finish_diamond_qty', 18, 4)->nullable();
            $table->decimal('finish_gem_qty', 18, 4)->nullable();
            $table->decimal('finish_diamond_carat', 18, 4)->nullable();
            $table->decimal('finish_gem_carat', 18, 4)->nullable();
            $table->decimal('finish_total_gram', 18, 4)->nullable();
            $table->decimal('finish_amount', 18, 2)->nullable();

            $table->string('remark', 500)->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'sort_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_diamond_adjustments');
    }
};
