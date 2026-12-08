<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Soft deletes for the stock pipeline: inventory rows, movements, adjustments,
 * and GIA records become recoverable instead of permanent.
 */
return new class extends Migration
{
    private const TABLES = [
        'fa_sr_diamond_inventories',
        'fa_sr_platinum_inventories',
        'fa_sr_gold_inventories',
        'fa_sr_stock_movements',
        'fa_sr_diamond_adjustments',
        'fa_sr_platinum_adjustments',
        'fa_sr_gold_adjustments',
        'fa_sr_gia_prices',
        'fa_sr_gia_price_cards',
    ];

    public function up(): void
    {
        foreach (self::TABLES as $table) {
            if (! Schema::hasTable($table) || Schema::hasColumn($table, 'deleted_at')) {
                continue;
            }
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->softDeletes();
            });
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $table) {
            if (! Schema::hasTable($table) || ! Schema::hasColumn($table, 'deleted_at')) {
                continue;
            }
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->dropSoftDeletes();
            });
        }
    }
};
