<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Track who soft-deleted each stock row so bulk deletes stay attributable
 * (and restorable rows know who archived them).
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
            if (! Schema::hasTable($table) || Schema::hasColumn($table, 'deleted_by')) {
                continue;
            }
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->uuid('deleted_by')->nullable();
            });
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $table) {
            if (! Schema::hasTable($table) || ! Schema::hasColumn($table, 'deleted_by')) {
                continue;
            }
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->dropColumn('deleted_by');
            });
        }
    }
};
