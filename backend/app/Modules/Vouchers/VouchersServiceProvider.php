<?php

namespace App\Modules\Vouchers;

use App\Modules\Auth\Models\Module;
use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Role;
use App\Modules\Auth\Models\Section;
use App\Modules\Core\Models\Organization;
use App\Modules\ModuleServiceProvider;

class VouchersServiceProvider extends ModuleServiceProvider
{
    protected string $moduleName = 'Vouchers';

    private const MODULE_KEY = 'vouchers';

    private const SECTIONS = [
        'sales_invoices' => [
            'display' => 'Sales Invoices',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
    ];

    public function boot(): void
    {
        parent::boot();

        $this->registerPermissions();
    }

    private function registerPermissions(): void
    {
        if (! $this->shouldSyncPermissions()) {
            return;
        }

        foreach (Organization::all() as $org) {
            $module = Module::firstOrCreate(
                [
                    'organization_id' => $org->id,
                    'name' => self::MODULE_KEY,
                ],
                [
                    'display_name' => 'Vouchers & Invoices',
                    'is_enabled' => true,
                    'is_system' => false,
                    'sort_order' => 90,
                ]
            );

            $sort = 0;
            $permIds = [];
            foreach (self::SECTIONS as $secName => $sec) {
                $section = Section::firstOrCreate(
                    [
                        'module_id' => $module->id,
                        'name' => $secName,
                    ],
                    [
                        'display_name' => $sec['display'],
                        'sort_order' => $sort++,
                        'is_system' => true,
                    ]
                );

                foreach ($sec['actions'] as $action) {
                    $perm = Permission::firstOrCreate(
                        ['name' => self::MODULE_KEY.".{$secName}.{$action}"],
                        [
                            'module' => self::MODULE_KEY,
                            'section_id' => $section->id,
                            'action' => $action,
                            'display_name' => ucfirst($action).' '.$sec['display'],
                            'is_system' => true,
                        ]
                    );
                    $permIds[] = $perm->id;
                }
            }

            if (! empty($permIds)) {
                $superAdmin = Role::where('organization_id', $org->id)
                    ->where('name', 'Super Admin')
                    ->first();
                $superAdmin?->permissions()->syncWithoutDetaching($permIds);
            }
        }
    }
}
