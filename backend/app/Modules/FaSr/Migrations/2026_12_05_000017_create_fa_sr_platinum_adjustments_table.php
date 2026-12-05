<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_platinum_adjustments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);

            $table->date('adjustment_date')->nullable();
            $table->string('repair_invoice', 120)->nullable();
            $table->string('item_code', 120)->nullable();
            $table->string('item_category', 120)->nullable();

            // Original Gram (SUMIFS from Platinum Inventory by Item Code)
            $table->decimal('original_gram', 18, 4)->nullable();

            // Repair Finish Gram (manual input)
            $table->decimal('finish_gram', 18, 4)->nullable();

            // Adjustment Gram = Finish − Original (computed, not stored)

            $table->string('remark', 500)->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'sort_order']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_platinum_adjustments');
    }
};
