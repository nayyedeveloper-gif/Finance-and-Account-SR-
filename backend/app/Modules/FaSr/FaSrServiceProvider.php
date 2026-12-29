<?php

namespace App\Modules\FaSr;

use App\Modules\Auth\Models\Module;
use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Role;
use App\Modules\Auth\Models\Section;
use App\Modules\Core\Models\Organization;
use App\Modules\ModuleServiceProvider;

class FaSrServiceProvider extends ModuleServiceProvider
{
    protected string $moduleName = 'FaSr';

    private const MODULE_KEY = 'fa_sr';

    private const SECTIONS = [
        'diamond_stock' => [
            'display' => 'Diamond Stock',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'platinum_stock' => [
            'display' => 'Platinum Stock',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'gold_stock' => [
            'display' => 'Gold Stock',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'accessories_stock' => [
            'display' => 'Accessories Stock',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'sales_invoices' => [
            'display' => 'Sales Invoices',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'purchase_vouchers' => [
            'display' => 'Purchase Vouchers',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'accounting_books' => [
            'display' => 'Accounting Management',
            'actions' => ['view', 'create'],
        ],
        'opening_balance' => [
            'display' => 'Opening Balance',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'sale_advance' => [
            'display' => 'Sale Advance Voucher',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'account_receivable' => [
            'display' => 'Account Receivable',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'journal' => [
            'display' => 'Journal',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'advance_payment' => [
            'display' => 'Advance Payment',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'advance_receipt' => [
            'display' => 'Advance Receipt',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'reports' => [
            'display' => 'Reports',
            'actions' => ['view'],
        ],
        'sales_performance' => [
            'display' => 'Sales Performance',
            'actions' => ['view'],
        ],
        'receipt_vouchers' => [
            'display' => 'Receipt Voucher',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'payment_vouchers' => [
            'display' => 'Payment Voucher',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        'users' => [
            'display' => 'User Management',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
    ];

    public function boot(): void
    {
        parent::boot();

        if ($this->app->runningInConsole()) {
            $this->commands([
                Commands\ImportDiamondStockCommand::class,
                Commands\ImportPlatinumStockCommand::class,
                Commands\ImportGoldStockCommand::class,
                Commands\ImportGoldShanShanStockCommand::class,
                Commands\ImportGoldAcStockCommand::class,
                Commands\ImportGoldNkStockCommand::class,
            ]);
        }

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
                    'display_name' => 'F&A (SR)',
                    'is_enabled' => true,
                    'is_system' => false,
                    'sort_order' => 80,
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
