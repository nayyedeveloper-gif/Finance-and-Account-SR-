<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_diamond_inventories', function (Blueprint $table) {
            $table->decimal('transfer_in_qty', 18, 4)->nullable()->after('purchase_qty');
            $table->decimal('transfer_out_qty', 18, 4)->nullable()->after('transfer_in_qty');
        });

        Schema::create('fa_sr_stock_movements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->uuid('inventory_id')->nullable()->index();
            $table->string('item_code', 120)->index();
            $table->string('branch', 120)->nullable();
            $table->string('movement_type', 40)->index();
            $table->decimal('quantity', 18, 4);
            $table->uuid('transfer_group')->nullable()->index();
            $table->date('movement_date')->nullable();
            $table->string('reference_no', 120)->nullable();
            $table->text('notes')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'item_code']);
            $table->index(['organization_id', 'movement_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_stock_movements');
        Schema::table('fa_sr_diamond_inventories', function (Blueprint $table) {
            $table->dropColumn(['transfer_in_qty', 'transfer_out_qty']);
        });
    }
};
