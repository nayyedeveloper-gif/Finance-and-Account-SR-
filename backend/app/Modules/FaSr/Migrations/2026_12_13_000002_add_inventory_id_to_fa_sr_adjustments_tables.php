<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const MAP = [
        'fa_sr_diamond_adjustments' => 'fa_sr_diamond_inventories',
        'fa_sr_gold_adjustments' => 'fa_sr_gold_inventories',
        'fa_sr_platinum_adjustments' => 'fa_sr_platinum_inventories',
    ];

    public function up(): void
    {
        foreach (self::MAP as $adjTable => $invTable) {
            Schema::table($adjTable, function (Blueprint $table) {
                $table->uuid('inventory_id')->nullable()->index()->after('item_code');
            });

            // Bind existing adjustments to the earliest stock row of their
            // item code so they surface on that row only. Codes with no
            // inventory row stay null (code-level fallback).
            DB::statement(
                "UPDATE {$adjTable} SET inventory_id = (" .
                "SELECT id FROM {$invTable} i " .
                "WHERE i.item_code = {$adjTable}.item_code " .
                "ORDER BY i.created_at ASC LIMIT 1" .
                ") WHERE inventory_id IS NULL AND item_code IS NOT NULL"
            );
        }
    }

    public function down(): void
    {
        foreach (array_keys(self::MAP) as $adjTable) {
            Schema::table($adjTable, function (Blueprint $table) {
                $table->dropIndex([$table->getTable() . '_inventory_id_index']);
                $table->dropColumn('inventory_id');
            });
        }
    }
};
