<?php

use App\Modules\FaSr\Support\GoldWeight;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Backfill for transfers that ran before the "fold ready-to-sale into
 * original" rule: each transfer destination row now gets the source row's
 * ready-to-sale value as its original, and its stored adjustment is
 * recomputed from adjustments bound to the destination row itself
 * (carried-over snapshots are cleared, post-arrival adjustments survive).
 */
return new class extends Migration
{
    /**
     * adjustment table => [inventory table, stored adjustment column]
     */
    private const MAP = [
        'fa_sr_diamond_adjustments' => ['fa_sr_diamond_inventories', 'adjustment'],
        'fa_sr_gold_adjustments' => ['fa_sr_gold_inventories', 'adjustment_gram'],
        'fa_sr_platinum_adjustments' => ['fa_sr_platinum_inventories', 'adjustment_gram'],
    ];

    /**
     * Same computation as the models' adj_amount / adj_gram accessors.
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

    /** Latest bound adjustment value for one inventory row. */
    private function boundAdjustment(string $adjTable, string $inventoryId): ?float
    {
        $adj = DB::table($adjTable)
            ->where('inventory_id', $inventoryId)
            ->whereNull('deleted_at')
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->first();

        return $adj === null ? null : $this->adjustmentAmount($adjTable, $adj);
    }

    public function up(): void
    {
        // Chronological order so chained transfers (A→B→C) fold progressively:
        // a folded destination can itself be the source of the next hop.
        $groups = DB::table('fa_sr_stock_movements')
            ->whereIn('movement_type', ['transfer_out', 'transfer_in'])
            ->whereNotNull('transfer_group')
            ->whereNotNull('inventory_id')
            ->orderBy('created_at')
            ->get()
            ->groupBy('transfer_group');

        foreach ($groups as $movements) {
            $in = $movements->firstWhere('movement_type', 'transfer_in');
            $out = $movements->firstWhere('movement_type', 'transfer_out');
            if ($in === null || $out === null) {
                continue;
            }

            foreach (self::MAP as $adjTable => [$invTable, $storedCol]) {
                $target = DB::table($invTable)->where('id', $in->inventory_id)->first();
                if ($target === null) {
                    continue;
                }

                $source = DB::table($invTable)->where('id', $out->inventory_id)->first();
                if ($source === null) {
                    continue;
                }

                if ($invTable === 'fa_sr_diamond_inventories') {
                    DB::table($invTable)->where('id', $target->id)->update([
                        'original_price' => (float) ($source->original_price ?? 0)
                            + (float) ($source->adjustment ?? 0),
                        $storedCol => $this->boundAdjustment($adjTable, $target->id),
                    ]);
                } elseif ($invTable === 'fa_sr_gold_inventories') {
                    $updateGram = GoldWeight::gramOf($source->original_kyat, $source->original_pe, $source->original_ywe);
                    if ($updateGram !== null || $source->adjustment_gram !== null) {
                        $updateGram = (float) ($updateGram ?? 0) + (float) ($source->adjustment_gram ?? 0);
                    }
                    $parts = GoldWeight::decompose($updateGram);
                    DB::table($invTable)->where('id', $target->id)->update([
                        'original_kyat' => $parts['kyat'] ?? null,
                        'original_pe' => $parts['pe'] ?? null,
                        'original_ywe' => $parts['ywe'] ?? null,
                        $storedCol => $this->boundAdjustment($adjTable, $target->id),
                    ]);
                } else {
                    $readyGram = ($source->original_gram === null && $source->adjustment_gram === null)
                        ? null
                        : (float) ($source->original_gram ?? 0) + (float) ($source->adjustment_gram ?? 0);
                    DB::table($invTable)->where('id', $target->id)->update([
                        'original_gram' => $readyGram,
                        $storedCol => $this->boundAdjustment($adjTable, $target->id),
                    ]);
                }

                break;
            }
        }
    }

    public function down(): void
    {
        // Data backfill — not reversible.
    }
};
