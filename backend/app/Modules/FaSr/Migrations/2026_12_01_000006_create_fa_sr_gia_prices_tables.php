<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_gia_prices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);

            $table->date('register_date')->nullable();
            $table->string('item_code', 120)->nullable();
            $table->string('item_category', 120)->nullable();
            $table->decimal('qty', 18, 4)->nullable();
            // Excel E = SUMIFS(Diamond Inventory Total Gram by Item Code)
            $table->decimal('total_gram', 18, 4)->nullable();
            // Excel Y = SUMIFS(Diamond Inventory Original Price by Item Code)
            $table->decimal('side_diamond_value', 18, 2)->nullable();

            $table->timestamps();
            $table->index(['organization_id', 'sort_order']);
        });

        Schema::create('fa_sr_gia_price_cards', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('gia_price_id')->index();
            $table->unsignedInteger('sort_order')->default(0);

            $table->decimal('gia_card_qty', 18, 4)->nullable();
            $table->date('gia_date')->nullable();
            $table->string('gia_report_number', 120)->nullable();
            $table->decimal('carat_weight', 18, 4)->nullable();
            $table->string('colour_grade', 40)->nullable();
            $table->string('clarity_grade', 40)->nullable();
            $table->string('cut_grade', 40)->nullable();
            // Excel N — Rapaport Dia Price (manual)
            $table->decimal('rapaport_dia_price', 18, 4)->nullable();
            // Excel P — $ Price (manual)
            $table->decimal('dollar_price', 18, 4)->nullable();
            // Excel T — 16 ပဲရည်စျေး (manual)
            $table->decimal('pe16_price', 18, 2)->nullable();
            // Excel X — ရွှေဖိုး ( - ) (manual)
            $table->decimal('gold_value_minus', 18, 2)->nullable();
            // Excel Z — Other Plus (manual)
            $table->decimal('other_plus', 18, 2)->nullable();

            $table->timestamps();

            $table->foreign('gia_price_id')
                ->references('id')
                ->on('fa_sr_gia_prices')
                ->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_gia_price_cards');
        Schema::dropIfExists('fa_sr_gia_prices');
    }
};
