<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_gold_ac_transfers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->uuid('transfer_group')->index();
            $table->uuid('source_inventory_id')->nullable()->index();
            $table->uuid('target_inventory_id')->nullable()->index();
            $table->string('item_code', 120)->nullable();
            $table->string('item_name', 255)->nullable();
            $table->string('item_group', 120)->nullable();
            $table->uuid('item_group_id')->nullable();
            $table->string('item_type', 120)->nullable();
            $table->uuid('item_type_id')->nullable();
            $table->string('item_category', 120)->nullable();
            $table->uuid('item_category_id')->nullable();
            $table->string('density', 120)->nullable();
            $table->uuid('density_id')->nullable();
            $table->string('density_prefix', 40)->nullable();
            $table->decimal('original_k', 18, 4)->nullable();
            $table->decimal('original_p', 18, 4)->nullable();
            $table->decimal('original_y', 18, 4)->nullable();
            $table->decimal('original_gram', 18, 4)->nullable();
            $table->decimal('quantity', 18, 4)->default(1);
            $table->string('from_branch', 120)->nullable();
            $table->uuid('from_branch_id')->nullable()->index();
            $table->string('to_branch', 120)->nullable();
            $table->uuid('to_branch_id')->nullable()->index();
            $table->date('transfer_date')->nullable();
            $table->string('reference_no', 120)->nullable();
            $table->text('notes')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'transfer_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_gold_ac_transfers');
    }
};
