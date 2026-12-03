<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_diamond_inventories', function (Blueprint $table) {
            $table->uuid('branch_id')->nullable()->after('internal_purchase')->index();
        });
        Schema::table('fa_sr_stock_movements', function (Blueprint $table) {
            $table->uuid('branch_id')->nullable()->after('branch');
        });

        // Backfill only unambiguous name matches: a name shared by two branches
        // (e.g. ဆိုင်အမှတ်-၇) stays null until the user re-links it manually.
        $branches = DB::table('branches')
            ->select(['id', 'organization_id', 'name'])
            ->get()
            ->groupBy(fn ($b) => $b->organization_id.'|'.trim((string) $b->name));

        $resolve = function (?string $orgId, ?string $name) use ($branches) {
            if (! $orgId || ! $name || trim($name) === '') {
                return null;
            }
            $matches = $branches->get($orgId.'|'.trim($name), collect());

            return $matches->count() === 1 ? $matches->first()->id : null;
        };

        foreach (DB::table('fa_sr_diamond_inventories')->select(['id', 'organization_id', 'internal_purchase'])->get() as $row) {
            $id = $resolve($row->organization_id, $row->internal_purchase);
            if ($id) {
                DB::table('fa_sr_diamond_inventories')->where('id', $row->id)->update(['branch_id' => $id]);
            }
        }
        foreach (DB::table('fa_sr_stock_movements')->select(['id', 'organization_id', 'branch'])->get() as $row) {
            $id = $resolve($row->organization_id, $row->branch);
            if ($id) {
                DB::table('fa_sr_stock_movements')->where('id', $row->id)->update(['branch_id' => $id]);
            }
        }
    }

    public function down(): void
    {
        Schema::table('fa_sr_diamond_inventories', function (Blueprint $table) {
            $table->dropColumn('branch_id');
        });
        Schema::table('fa_sr_stock_movements', function (Blueprint $table) {
            $table->dropColumn('branch_id');
        });
    }
};
