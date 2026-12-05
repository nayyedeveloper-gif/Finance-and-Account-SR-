<?php

use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\StockMovement;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    /**
     * Internal Purchase is the branch where the item was originally bought and must
     * stay frozen across transfers. Rows created before stock_branch existed may have
     * inherited the destination branch instead — restore them from the purchase movement.
     */
    public function up(): void
    {
        $rows = DB::table('fa_sr_diamond_inventories')
            ->select('organization_id', 'item_code')
            ->distinct()
            ->get();

        foreach ($rows as $row) {
            $purchase = StockMovement::query()
                ->where('organization_id', $row->organization_id)
                ->where('item_code', $row->item_code)
                ->where('movement_type', 'purchase')
                ->orderBy('movement_date')
                ->orderBy('created_at')
                ->first();
            if (! $purchase || trim((string) $purchase->branch) === '') {
                continue;
            }

            DiamondInventory::query()
                ->where('organization_id', $row->organization_id)
                ->where('item_code', $row->item_code)
                ->where(function ($q) use ($purchase) {
                    $q->where('internal_purchase', '!=', $purchase->branch)
                        ->orWhere('branch_id', '!=', $purchase->branch_id);
                })
                ->update([
                    'internal_purchase' => $purchase->branch,
                    'branch_id' => $purchase->branch_id,
                    'updated_at' => now(),
                ]);
        }
    }

    public function down(): void
    {
        // Data correction — nothing to roll back.
    }
};
