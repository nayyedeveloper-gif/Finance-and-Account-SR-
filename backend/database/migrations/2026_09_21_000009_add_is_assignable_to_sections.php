<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('sections')) {
            return;
        }

        if (! Schema::hasColumn('sections', 'is_assignable')) {
            Schema::table('sections', function (Blueprint $table) {
                $table->boolean('is_assignable')->default(true)->after('is_system');
            });
        }

        // fa_sr report sections only group permissions in the tree — they are
        // not meant to be granted via Direct Section Access.
        $moduleId = DB::table('modules')->where('name', 'fa_sr')->value('id');
        if ($moduleId) {
            DB::table('sections')
                ->where('module_id', $moduleId)
                ->where('name', '!=', 'ho_bank')
                ->update(['is_assignable' => false]);
        }
    }

    public function down(): void
    {
        if (Schema::hasColumn('sections', 'is_assignable')) {
            Schema::table('sections', function (Blueprint $table) {
                $table->dropColumn('is_assignable');
            });
        }
    }
};
