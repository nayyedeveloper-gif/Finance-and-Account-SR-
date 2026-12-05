<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('fa_sr_diamond_inventories')) {
            return;
        }

        Schema::table('fa_sr_diamond_inventories', function (Blueprint $table) {
            if (! Schema::hasColumn('fa_sr_diamond_inventories', 'stock_branch')) {
                $table->string('stock_branch', 120)->nullable()->after('branch_id');
            }
            if (! Schema::hasColumn('fa_sr_diamond_inventories', 'stock_branch_id')) {
                $table->uuid('stock_branch_id')->nullable()->after('stock_branch')->index();
            }
        });

        // Existing rows: current location was stored as internal_purchase / branch_id.
        DB::table('fa_sr_diamond_inventories')
            ->whereNull('stock_branch')
            ->update([
                'stock_branch' => DB::raw('internal_purchase'),
                'stock_branch_id' => DB::raw('branch_id'),
            ]);
    }

    public function down(): void
    {
        if (! Schema::hasTable('fa_sr_diamond_inventories')) {
            return;
        }

        Schema::table('fa_sr_diamond_inventories', function (Blueprint $table) {
            if (Schema::hasColumn('fa_sr_diamond_inventories', 'stock_branch_id')) {
                $table->dropColumn('stock_branch_id');
            }
            if (Schema::hasColumn('fa_sr_diamond_inventories', 'stock_branch')) {
                $table->dropColumn('stock_branch');
            }
        });
    }
};
