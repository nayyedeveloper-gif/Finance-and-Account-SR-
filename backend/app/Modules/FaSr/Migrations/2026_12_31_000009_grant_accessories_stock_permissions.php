<?php

use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Role;
use Illuminate\Database\Migrations\Migration;

/**
 * Grant fa_sr.accessories_stock.* to every role that already has gold stock,
 * matching the F&A (SR) stock permission pattern.
 */
return new class extends Migration
{
    public function up(): void
    {
        $permIds = Permission::where('name', 'like', 'fa_sr.accessories_stock.%')->pluck('id');
        if ($permIds->isEmpty()) {
            return;
        }

        $goldViewIds = Permission::where('name', 'fa_sr.gold_stock.view')->pluck('id');
        Role::query()
            ->whereHas('permissions', fn ($q) => $q->whereIn('permissions.id', $goldViewIds))
            ->get()
            ->each(fn (Role $role) => $role->permissions()->syncWithoutDetaching($permIds));
    }

    public function down(): void
    {
        $permIds = Permission::where('name', 'like', 'fa_sr.accessories_stock.%')->pluck('id');
        Role::query()->get()->each(fn (Role $role) => $role->permissions()->detach($permIds));
    }
};
