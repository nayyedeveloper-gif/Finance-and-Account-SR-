<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_item_masters', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();

            $table->string('item_code', 120);
            $table->string('item_group', 120)->nullable();
            $table->string('item_type', 120)->nullable();
            $table->string('item_category', 120)->nullable();
            $table->string('item_name', 255)->nullable();
            $table->string('density', 120)->nullable();
            $table->string('density_prefix', 30)->nullable();
            $table->string('production_type', 120)->nullable();
            $table->string('smith_name', 180)->nullable();
            $table->string('every_long_string_ring', 255)->nullable();

            $table->decimal('dia_qty', 18, 4)->nullable();
            $table->decimal('gems_qty', 18, 4)->nullable();
            $table->decimal('diamond_carat', 18, 4)->nullable();
            $table->decimal('gems_carat', 18, 4)->nullable();
            $table->decimal('total_gram', 18, 4)->nullable();

            $table->timestamps();

            $table->unique(['organization_id', 'item_code']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_item_masters');
    }
};
