<?php

use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Role;
use Illuminate\Database\Migrations\Migration;

/**
 * Grant the new fa_sr.sales_performance.* permission (registered by
 * FaSrServiceProvider on artisan boot) to the Finance HO & Bank role so
 * shop staff logins keep parity with the rest of the module.
 */
return new class extends Migration
{
    public function up(): void
    {
        $permIds = Permission::where('name', 'like', 'fa_sr.sales_performance.%')->pluck('id');
        if ($permIds->isEmpty()) {
            return;
        }

        Role::where('name', 'Finance HO & Bank')
            ->get()
            ->each(fn (Role $role) => $role->permissions()->syncWithoutDetaching($permIds));
    }

    public function down(): void
    {
        $permIds = Permission::where('name', 'like', 'fa_sr.sales_performance.%')->pluck('id');

        Role::where('name', 'Finance HO & Bank')
            ->get()
            ->each(fn (Role $role) => $role->permissions()->detach($permIds));
    }
};
