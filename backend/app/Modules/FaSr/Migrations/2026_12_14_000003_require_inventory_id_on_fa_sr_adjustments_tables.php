<?php

use App\Modules\FaSr\Support\GoldWeight;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * adjustment table => [inventory table, stored amount column]
     */
    private const MAP = [
        'fa_sr_diamond_adjustments' => ['fa_sr_diamond_inventories', 'adjustment'],
        'fa_sr_gold_adjustments' => ['fa_sr_gold_inventories', 'adjustment_gram'],
        'fa_sr_platinum_adjustments' => ['fa_sr_platinum_inventories', 'adjustment_gram'],
    ];

    /**
     * Same computation as the models' adj_amount / adj_gram accessors
     * (accessor columns — not stored on the adjustments table).
     */
    private function adjustmentAmount(string $adjTable, object $adj): ?float
    {
        if (str_contains($adjTable, 'gold')) {
            $finish = GoldWeight::gramOf($adj->finish_kyat ?? null, $adj->finish_pe ?? null, $adj->finish_ywe ?? null);
            $original = GoldWeight::gramOf($adj->original_kyat ?? null, $adj->original_pe ?? null, $adj->original_ywe ?? null);
            if ($finish === null && $original === null) {
                return null;
            }

            return (float) ($finish ?? 0) - (float) ($original ?? 0);
        }

        $finish = $adj->finish_amount ?? $adj->finish_gram ?? null;
        $original = $adj->original_amount ?? $adj->original_gram ?? null;
        if ($finish === null && $original === null) {
            return null;
        }

        return (float) $finish - (float) $original;
    }

    public function up(): void
    {
        foreach (self::MAP as $adjTable => [$invTable, $storedCol]) {
            // Bind any still-unbound records (incl. soft-deleted) to the
            // earliest stock row of their item code.
            DB::statement(
                "UPDATE {$adjTable} SET inventory_id = (" .
                "SELECT id FROM {$invTable} i " .
                "WHERE i.item_code = {$adjTable}.item_code " .
                "ORDER BY i.created_at ASC LIMIT 1" .
                ") WHERE inventory_id IS NULL AND item_code IS NOT NULL"
            );

            // Records whose item code has no inventory row at all can never
            // surface — drop them so the column can become NOT NULL.
            DB::table($adjTable)->whereNull('inventory_id')->delete();

            Schema::table($adjTable, function (Blueprint $table) {
                $table->uuid('inventory_id')->nullable(false)->change();
            });

            // Strictly recompute each inventory row's stored adjustment from
            // its latest active bound adjustment — clears amounts orphaned
            // by rebound or deleted records.
            $byRow = [];
            DB::table($adjTable)
                ->whereNull('deleted_at')
                ->orderByDesc('adjustment_date')
                ->orderByDesc('created_at')
                ->orderByDesc('sort_order')
                ->orderByDesc('id')
                ->get()
                ->each(function (object $adj) use (&$byRow) {
                    $byRow[$adj->inventory_id] ??= $adj;
                });

            foreach (DB::table($invTable)->get(['id']) as $row) {
                $adj = $byRow[$row->id] ?? null;
                DB::table($invTable)
                    ->where('id', $row->id)
                    ->update([$storedCol => $adj === null ? null : $this->adjustmentAmount($adjTable, $adj)]);
            }
        }
    }

    public function down(): void
    {
        foreach (self::MAP as $adjTable => $inv) {
            Schema::table($adjTable, function (Blueprint $table) {
                $table->uuid('inventory_id')->nullable()->change();
            });
        }
    }
};
