<?php

use App\Modules\FaSr\Support\GoldWeight;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * AC Gold and Shan Shan NK gold amounts use the full kyat/pe/ywe conversion.
 * Four decimal grams rounded that conversion and understated the gold amount.
 */
return new class extends Migration
{
    public function up(): void
    {
        $this->widen('fa_sr_sales_invoices', [
            'item_gram',
            'wastage_gram',
            'w_gold_gram',
            'w_deduction_gram',
            'w_diamond_gold_gram',
            'w_total_gram',
        ]);
        $this->widen('fa_sr_gold_ac_inventories', ['original_gram', 'closing_gram']);
        $this->widen('fa_sr_gold_nk_inventories', ['original_gram', 'closing_gram']);
        $this->widen('fa_sr_gold_ac_transfers', ['original_gram']);
        $this->widen('fa_sr_gold_nk_transfers', ['original_gram']);

        $this->backfillInventory('fa_sr_gold_ac_inventories');
        $this->backfillInventory('fa_sr_gold_nk_inventories');
        $this->backfillTransfers('fa_sr_gold_ac_transfers');
        $this->backfillTransfers('fa_sr_gold_nk_transfers');
        $this->backfillInvoices();
    }

    public function down(): void
    {
        $this->narrow('fa_sr_sales_invoices', [
            'item_gram',
            'wastage_gram',
            'w_gold_gram',
            'w_deduction_gram',
            'w_diamond_gold_gram',
            'w_total_gram',
        ], 14);
        $this->narrow('fa_sr_gold_ac_inventories', ['original_gram', 'closing_gram'], 18);
        $this->narrow('fa_sr_gold_nk_inventories', ['original_gram', 'closing_gram'], 18);
        $this->narrow('fa_sr_gold_ac_transfers', ['original_gram'], 18);
        $this->narrow('fa_sr_gold_nk_transfers', ['original_gram'], 18);
    }

    /** @param list<string> $columns */
    private function widen(string $table, array $columns): void
    {
        if (! Schema::hasTable($table)) {
            return;
        }
        Schema::table($table, function (Blueprint $blueprint) use ($table, $columns) {
            foreach ($columns as $column) {
                if (Schema::hasColumn($table, $column)) {
                    $blueprint->decimal($column, 18, 10)->nullable()->change();
                }
            }
        });
    }

    /** @param list<string> $columns */
    private function narrow(string $table, array $columns, int $precision): void
    {
        if (! Schema::hasTable($table)) {
            return;
        }
        Schema::table($table, function (Blueprint $blueprint) use ($table, $columns, $precision) {
            foreach ($columns as $column) {
                if (Schema::hasColumn($table, $column)) {
                    $blueprint->decimal($column, $precision, 4)->nullable()->change();
                }
            }
        });
    }

    private function backfillInventory(string $table): void
    {
        if (! Schema::hasTable($table)) {
            return;
        }
        DB::table($table)->orderBy('id')->each(function ($row) use ($table) {
            $gram = GoldWeight::gramOf(
                $row->original_k !== null ? (float) $row->original_k : null,
                $row->original_p !== null ? (float) $row->original_p : null,
                $row->original_y !== null ? (float) $row->original_y : null,
            );
            if ($gram === null) {
                return;
            }
            $update = ['original_gram' => $gram];
            if (Schema::hasColumn($table, 'closing_gram') && $row->closing_qty !== null) {
                $update['closing_gram'] = (float) $row->closing_qty * $gram;
            }
            DB::table($table)->where('id', $row->id)->update($update);
        });
    }

    private function backfillTransfers(string $table): void
    {
        if (! Schema::hasTable($table)) {
            return;
        }
        DB::table($table)->orderBy('id')->each(function ($row) use ($table) {
            $gram = GoldWeight::gramOf(
                $row->original_k !== null ? (float) $row->original_k : null,
                $row->original_p !== null ? (float) $row->original_p : null,
                $row->original_y !== null ? (float) $row->original_y : null,
            );
            if ($gram === null) {
                return;
            }
            DB::table($table)->where('id', $row->id)->update(['original_gram' => $gram]);
        });
    }

    private function backfillInvoices(): void
    {
        if (! Schema::hasTable('fa_sr_sales_invoices')) {
            return;
        }
        DB::table('fa_sr_sales_invoices')
            ->whereIn('metal_type', ['gold-ac', 'gold-nk'])
            ->orderBy('id')
            ->each(function ($row) {
                $itemGram = GoldWeight::gramOf(
                    $row->item_kyat !== null ? (float) $row->item_kyat : null,
                    $row->item_pe !== null ? (float) $row->item_pe : null,
                    $row->item_ywe !== null ? (float) $row->item_ywe : null,
                );
                $wastageGram = GoldWeight::gramOf(
                    $row->wastage_kyat !== null ? (float) $row->wastage_kyat : null,
                    $row->wastage_pe !== null ? (float) $row->wastage_pe : null,
                    $row->wastage_ywe !== null ? (float) $row->wastage_ywe : null,
                );
                $gold = GoldWeight::restoreRoundedGram(
                    $row->w_gold_gram !== null ? (float) $row->w_gold_gram : null,
                    $itemGram,
                );
                $deduct = GoldWeight::restoreRoundedGram(
                    $row->w_deduction_gram !== null ? (float) $row->w_deduction_gram : null,
                    $wastageGram,
                );
                $diamond = $row->w_diamond_gram !== null ? (float) $row->w_diamond_gram : null;
                $diamondGold = $diamond !== null || $gold !== null
                    ? ($diamond ?? 0) + ($gold ?? 0)
                    : null;
                $total = $diamondGold !== null || $deduct !== null
                    ? ($diamondGold ?? 0) + ($deduct ?? 0)
                    : null;

                DB::table('fa_sr_sales_invoices')->where('id', $row->id)->update([
                    'item_gram' => $itemGram ?? $row->item_gram,
                    'wastage_gram' => $wastageGram ?? $row->wastage_gram,
                    'w_gold_gram' => $gold,
                    'w_deduction_gram' => $deduct,
                    'w_diamond_gold_gram' => $diamondGold,
                    'w_total_gram' => $total,
                ]);
            });
    }
};
