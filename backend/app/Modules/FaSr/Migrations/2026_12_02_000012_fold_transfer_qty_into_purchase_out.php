<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Closing qty is now opening + purchase − out.
 * Fold legacy transfer_in into purchase_qty and transfer_out into out_qty, then clear transfer columns.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('fa_sr_diamond_inventories')) {
            return;
        }
        if (! Schema::hasColumn('fa_sr_diamond_inventories', 'transfer_in_qty')) {
            return;
        }

        $rows = DB::table('fa_sr_diamond_inventories')
            ->select(['id', 'purchase_qty', 'out_qty', 'transfer_in_qty', 'transfer_out_qty'])
            ->get();

        foreach ($rows as $row) {
            $transferIn = $row->transfer_in_qty;
            $transferOut = $row->transfer_out_qty;
            if ($transferIn === null && $transferOut === null) {
                continue;
            }

            $purchase = (float) ($row->purchase_qty ?? 0) + (float) ($transferIn ?? 0);
            $out = (float) ($row->out_qty ?? 0) + (float) ($transferOut ?? 0);

            DB::table('fa_sr_diamond_inventories')->where('id', $row->id)->update([
                'purchase_qty' => $purchase,
                'out_qty' => $out,
                'transfer_in_qty' => null,
                'transfer_out_qty' => null,
            ]);
        }
    }

    public function down(): void
    {
        // Irreversible data fold.
    }
};
