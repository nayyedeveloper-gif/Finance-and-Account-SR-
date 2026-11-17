<?php

namespace Database\Seeders;

use App\Modules\Auth\Models\Role;
use App\Modules\Auth\Models\User;
use App\Modules\Core\Models\Branch;
use App\Modules\Core\Models\Organization;
use Illuminate\Database\Seeder;

/**
 * Workbench seeder — minimal bootstrap so a module dev can log in and
 * test their module standalone.
 *
 * - Creates org + head-office branch + admin user (is_super_admin).
 * - Platform permissions/sections come from PermissionSeeder (called below).
 * - Each business module self-registers its own module/section/permission
 *   rows in its ServiceProvider (see TasksServiceProvider) — nothing is
 *   added here per module.
 */
class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $org = Organization::firstOrCreate(
            ['code' => '29J'],
            [
                'name' => '29 Jewellery (Workbench)',
                'phone' => '+95 9 123 456 789',
                'email' => 'info@29jewellery.com',
                'address' => 'Yangon, Myanmar',
                'timezone' => 'Asia/Yangon',
                'currency' => 'MMK',
                'status' => 'active',
            ]
        );

        $branch = Branch::firstOrCreate(
            ['organization_id' => $org->id, 'code' => 'HO'],
            [
                'name' => 'Head Office',
                'is_head_office' => true,
                'status' => 'active',
            ]
        );

        $superAdmin = Role::firstOrCreate(
            ['organization_id' => $org->id, 'name' => 'Super Admin'],
            [
                'display_name' => 'Super Administrator',
                'is_system' => true,
                'sort_order' => 0,
            ]
        );

        $user = User::firstOrCreate(
            ['username' => 'admin'],
            [
                'organization_id' => $org->id,
                'branch_id' => $branch->id,
                'name' => 'Admin User',
                'email' => 'admin@29jewellery.com',
                'phone' => '+959123456789',
                'password' => 'password123',
                'status' => 'active',
                'is_super_admin' => true,
            ]
        );

        $user->roles()->syncWithoutDetaching([
            $superAdmin->id => [
                'branch_id' => $branch->id,
                'assigned_by' => $user->id,
                'assigned_at' => now(),
            ],
        ]);

        // Platform modules/sections/permissions + grants Super Admin all
        // permissions. Business modules self-register via their providers
        // on any artisan run (console boot).
        $this->call(PermissionSeeder::class);
    }
}
