<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_repairs', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->uuid('branch_id')->index();
            $table->uuid('inventory_id')->nullable()->index();
            $table->string('jewellery_type', 20);
            $table->string('repair_type', 20);
            $table->string('repair_no', 40);
            $table->date('repair_date');
            $table->string('status', 20)->default('registered');

            $table->string('item_code', 120)->nullable();
            $table->string('item_group', 120)->nullable();
            $table->string('item_category', 120)->nullable();
            $table->decimal('diamond_qty', 18, 4)->nullable();
            $table->decimal('gem_qty', 18, 4)->nullable();
            $table->decimal('diamond_carat', 18, 4)->nullable();
            $table->decimal('gem_carat', 18, 4)->nullable();
            $table->decimal('total_gram', 18, 6)->nullable();
            $table->decimal('ready_to_sale_price', 18, 2)->nullable();
            $table->decimal('ready_to_sale_gram', 18, 6)->nullable();
            $table->decimal('kyat', 18, 4)->nullable();
            $table->decimal('pe', 18, 4)->nullable();
            $table->decimal('ywe', 18, 4)->nullable();
            $table->decimal('gram', 18, 6)->nullable();

            $table->string('sr_voucher_no', 120)->nullable();
            $table->string('repair_reason', 500)->nullable();
            $table->date('due_date')->nullable();
            $table->string('seller_name', 120)->nullable();
            $table->string('manager_name', 120)->nullable();
            $table->string('accounts_ack', 120)->nullable();

            $table->date('finished_date')->nullable();
            $table->json('finished_payload')->nullable();
            $table->decimal('total_charges', 18, 2)->nullable();

            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'repair_no']);
            $table->index(['organization_id', 'jewellery_type', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_repairs');
    }
};
