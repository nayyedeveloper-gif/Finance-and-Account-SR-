<?php

namespace Database\Seeders;

use App\Modules\Auth\Models\Module;
use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Role;
use App\Modules\Auth\Models\Section;
use App\Modules\Core\Models\Organization;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class PermissionSeeder extends Seeder
{
    public function run(): void
    {
        $org = Organization::first();

        if (! $org) {
            $this->command->error('No organization found. Run DatabaseSeeder first.');
            return;
        }

        $modulesConfig = [
            'auth' => [
                ['name' => 'users', 'display' => 'Users', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'roles', 'display' => 'Roles', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'modules', 'display' => 'Modules', 'actions' => ['view', 'toggle']],
                ['name' => 'permissions', 'display' => 'Permissions', 'actions' => ['view', 'assign']],
            ],
            'core' => [
                ['name' => 'organizations', 'display' => 'Organizations', 'actions' => ['view', 'update']],
                ['name' => 'branches', 'display' => 'Branches', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'warehouses', 'display' => 'Warehouses', 'actions' => ['view', 'create', 'update', 'delete']],
            ],
            'gold' => [
                ['name' => 'purities', 'display' => 'Gold Purities', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'prices', 'display' => 'Gold Prices', 'actions' => ['view', 'create', 'update', 'delete', 'history']],
                ['name' => 'weight_units', 'display' => 'Weight Units', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'calculator', 'display' => 'Calculator', 'actions' => ['use']],
                ['name' => 'converter', 'display' => 'Weight Converter', 'actions' => ['use']],
            ],
            'sale' => [
                ['name' => 'orders', 'display' => 'Sale Orders', 'actions' => ['view', 'create', 'update', 'delete']],
            ],
            'hr' => [
                ['name' => 'data_compliance', 'display' => 'Data & Compliance', 'actions' => ['view', 'create', 'update', 'delete', 'verify', 'export']],
                ['name' => 'employees', 'display' => 'Employees', 'actions' => ['view', 'create', 'update', 'delete']],
                // Master-data CRUD (leave types, payroll periods, fine types, …) — HrMasterController
                ['name' => 'payroll_attendance', 'display' => 'Payroll & Attendance (Master Data)', 'actions' => ['view', 'create', 'update', 'delete', 'approve', 'reject', 'finalize', 'lock', 'export']],
                // Operational APIs (payroll run, attendance admin, workflow, late fines, …) — routes + frontend
                ['name' => 'payroll', 'display' => 'Payroll & Attendance (Operations)', 'actions' => ['view', 'create', 'update', 'delete', 'approve', 'reject', 'finalize', 'lock', 'export']],
                ['name' => 'talent_acquisition', 'display' => 'Talent Acquisition', 'actions' => ['view', 'create', 'update', 'delete', 'approve']],
                ['name' => 'organization_development', 'display' => 'Organization Development', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'employee_relations', 'display' => 'Employee Relations', 'actions' => ['view', 'create', 'update', 'delete', 'close']],
                ['name' => 'learning_development', 'display' => 'Learning & Development', 'actions' => ['view', 'create', 'update', 'enroll', 'evaluate']],
                // Team chat: view = participate via linked employee; manage = create/edit/archive groups (web only)
                ['name' => 'chat', 'display' => 'Chat', 'actions' => ['view', 'manage']],
            ],
            'audit' => [
                ['name' => 'logs', 'display' => 'Audit Logs', 'actions' => ['view', 'export']],
            ],
            'settings' => [
                ['name' => 'general', 'display' => 'General Settings', 'actions' => ['view', 'update']],
            ],
            'pos' => [
                ['name' => 'sales', 'display' => 'Sales', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'returns', 'display' => 'Returns', 'actions' => ['view', 'create', 'update']],
                ['name' => 'reports', 'display' => 'POS Reports', 'actions' => ['view', 'export']],
            ],
            'inventory' => [
                ['name' => 'stock', 'display' => 'Stock', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'transfers', 'display' => 'Transfers', 'actions' => ['view', 'create', 'update']],
                ['name' => 'adjustments', 'display' => 'Adjustments', 'actions' => ['view', 'create', 'update']],
            ],
            'catalog' => [
                ['name' => 'products', 'display' => 'Products', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'categories', 'display' => 'Categories', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'designs', 'display' => 'Designs', 'actions' => ['view', 'create', 'update', 'delete']],
            ],
            'crm' => [
                ['name' => 'customers', 'display' => 'Customers', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'interactions', 'display' => 'Interactions', 'actions' => ['view', 'create', 'update']],
            ],
            'accounting' => [
                ['name' => 'journal', 'display' => 'Journal Entries', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'ledger', 'display' => 'Ledger', 'actions' => ['view', 'export']],
                ['name' => 'reports', 'display' => 'Accounting Reports', 'actions' => ['view', 'export']],
            ],
            'cashbank' => [
                ['name' => 'accounts', 'display' => 'Bank Accounts', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'transactions', 'display' => 'Transactions', 'actions' => ['view', 'create', 'update', 'delete']],
                ['name' => 'reconciliation', 'display' => 'Reconciliation', 'actions' => ['view', 'update']],
            ],
            'expenses' => [
                ['name' => 'claims', 'display' => 'Expense Claims', 'actions' => ['view', 'create', 'approve', 'reject']],
                ['name' => 'categories', 'display' => 'Expense Categories', 'actions' => ['view', 'create', 'update', 'delete']],
            ],
            'reports' => [
                ['name' => 'sales', 'display' => 'Sales Reports', 'actions' => ['view', 'export']],
                ['name' => 'inventory', 'display' => 'Inventory Reports', 'actions' => ['view', 'export']],
                ['name' => 'financial', 'display' => 'Financial Reports', 'actions' => ['view', 'export']],
            ],
            // fa_sr sections/permissions are built by syncFaSrStructure() below —
            // its sections (Master Data, Cash Book, …) don't map 1:1 to permission names.
            'notifications' => [
                ['name' => 'all', 'display' => 'Notifications', 'actions' => ['view', 'manage']],
            ],
        ];

        // Ensure modules exist
        $moduleMap = Module::where('organization_id', $org->id)->pluck('id', 'name');

        $modulesToEnsure = [
            ['name' => 'core', 'display' => 'Core', 'system' => true],
            ['name' => 'auth', 'display' => 'Auth & User Management', 'system' => true],
            ['name' => 'audit', 'display' => 'Audit Logs', 'system' => true],
            ['name' => 'settings', 'display' => 'Settings', 'system' => true],
            ['name' => 'gold', 'display' => 'Gold Engine', 'system' => false],
            ['name' => 'sale', 'display' => 'Sales', 'system' => false],
            ['name' => 'hr', 'display' => 'HR Management', 'system' => false],
            ['name' => 'fa_sr', 'display' => 'HO & BANK', 'system' => false],
            ['name' => 'catalog', 'display' => 'Catalog', 'system' => false],
            ['name' => 'inventory', 'display' => 'Inventory', 'system' => false],
            ['name' => 'pos', 'display' => 'POS / Sales', 'system' => false],
            ['name' => 'purchase', 'display' => 'Purchase', 'system' => false],
            ['name' => 'buyback', 'display' => 'Buyback', 'system' => false],
            ['name' => 'exchange', 'display' => 'Exchange', 'system' => false],
            ['name' => 'workshop', 'display' => 'Workshop', 'system' => false],
            ['name' => 'crm', 'display' => 'CRM', 'system' => false],
            ['name' => 'accounting', 'display' => 'Accounting', 'system' => false],
            ['name' => 'cashbank', 'display' => 'Cash & Bank', 'system' => false],
            ['name' => 'expenses', 'display' => 'Expenses', 'system' => false],
            ['name' => 'reports', 'display' => 'Reports', 'system' => false],
            ['name' => 'notifications', 'display' => 'Notifications', 'system' => true],
            ['name' => 'ai', 'display' => 'AI Assistant', 'system' => false],
        ];

        foreach ($modulesToEnsure as $i => $mod) {
            if (! isset($moduleMap[$mod['name']])) {
                $module = Module::create([
                    'organization_id' => $org->id,
                    'name' => $mod['name'],
                    'display_name' => $mod['display'],
                    'is_enabled' => in_array($mod['name'], ['core', 'auth', 'audit', 'settings', 'gold', 'hr', 'fa_sr', 'notifications']),
                    'is_system' => $mod['system'],
                    'sort_order' => $i,
                ]);
                $moduleMap[$mod['name']] = $module->id;
            }
        }

        // Sync sections + permissions
        $createdPerms = 0;
        $createdSections = 0;

        foreach ($modulesConfig as $moduleName => $sections) {
            $moduleId = $moduleMap[$moduleName] ?? null;
            if (! $moduleId) {
                continue;
            }

            foreach ($sections as $i => $sec) {
                $section = Section::firstOrCreate(
                    ['module_id' => $moduleId, 'name' => $sec['name']],
                    [
                        'display_name' => $sec['display'],
                        'sort_order' => $i,
                        'is_system' => true,
                    ]
                );
                if ($section->wasRecentlyCreated) {
                    $createdSections++;
                }

                foreach ($sec['actions'] as $action) {
                    $permName = "{$moduleName}.{$sec['name']}.{$action}";
                    $perm = Permission::firstOrCreate(
                        ['name' => $permName],
                        [
                            'module' => $moduleName,
                            'section_id' => $section->id,
                            'action' => $action,
                            'display_name' => ucfirst($action) . ' ' . $sec['display'],
                            'is_system' => true,
                        ]
                    );

                    // Ensure existing permissions (possibly created before the
                    // section existed) are linked to the correct section/action.
                    if (! $perm->wasRecentlyCreated) {
                        $perm->update([
                            'section_id' => $section->id,
                            'action' => $action,
                        ]);
                    } else {
                        $createdPerms++;
                    }
                }
            }
        }

        // Build fa_sr sections (Master Data, Cash Book, reports…) and map the
        // fa_sr.<area>.<action> permission names used by routes onto them.
        $this->syncFaSrStructure($moduleMap);

        // Grant hr.payroll.* to roles/users that already have hr.payroll_attendance.* (legacy naming).
        $this->syncHrPayrollOperationGrants();
        $this->syncHrManagerRole($org);
        $this->syncFinanceRole($org);

        // Sync Super Admin role with all permissions
        $superAdmin = Role::where('organization_id', $org->id)
            ->where('name', 'Super Admin')
            ->first();

        if ($superAdmin) {
            $allPermIds = Permission::all()->pluck('id');
            $superAdmin->permissions()->syncWithoutDetaching($allPermIds);
        }

        $this->command->info("PermissionSeeder complete: {$createdSections} sections, {$createdPerms} permissions synced.");
    }

    /**
     * Routes and the web UI check hr.payroll.* but older seeds only created
     * hr.payroll_attendance.* (used for HR master-data screens). Mirror grants
     * so existing role assignments keep working after hr.payroll.* is added.
     */
    private function syncHrPayrollOperationGrants(): void
    {
        $actions = ['view', 'create', 'update', 'delete', 'approve', 'reject', 'finalize', 'lock', 'export'];
        $roleGranted = 0;
        $userGranted = 0;

        foreach ($actions as $action) {
            $legacy = Permission::where('name', "hr.payroll_attendance.{$action}")->first();
            $operational = Permission::where('name', "hr.payroll.{$action}")->first();

            if (! $legacy || ! $operational) {
                continue;
            }

            $roleIds = DB::table('role_permissions')
                ->where('permission_id', $legacy->id)
                ->pluck('role_id');

            foreach ($roleIds as $roleId) {
                $inserted = DB::table('role_permissions')->insertOrIgnore([
                    'role_id' => $roleId,
                    'permission_id' => $operational->id,
                ]);
                if ($inserted) {
                    $roleGranted++;
                }
            }

            $userIds = DB::table('user_permissions')
                ->where('permission_id', $legacy->id)
                ->where('granted', true)
                ->pluck('user_id');

            foreach ($userIds as $userId) {
                $inserted = DB::table('user_permissions')->insertOrIgnore([
                    'user_id' => $userId,
                    'permission_id' => $operational->id,
                    'granted' => true,
                ]);
                if ($inserted) {
                    $userGranted++;
                }
            }
        }

        if ($roleGranted > 0) {
            $this->command?->info("HR payroll: mirrored {$roleGranted} role grant(s) from payroll_attendance → payroll.");
        }
        if ($userGranted > 0) {
            $this->command?->info("HR payroll: mirrored {$userGranted} direct user grant(s) from payroll_attendance → payroll.");
        }
    }

    private function syncHrManagerRole(Organization $org): void
    {
        $role = Role::where('organization_id', $org->id)
            ->where('name', 'HR Manager')
            ->first();

        if (! $role) {
            return;
        }

        $hrPermIds = Permission::where('module', 'hr')->pluck('id');
        $role->permissions()->syncWithoutDetaching($hrPermIds);

        $this->command?->info('HR Manager role synced with all HR permissions.');
    }

    private function syncFaSrStructure($moduleMap): void
    {
        $moduleId = $moduleMap['fa_sr'] ?? null;
        if (! $moduleId) {
            return;
        }

        Module::where('id', $moduleId)->update(['display_name' => 'HO & BANK']);

        $entityLabels = [
            'journals' => 'Journal Entry',
            'coa' => 'Chart of Accounts',
            'jobs' => 'Jobs',
            'bank_accounts' => 'Bank Accounts',
            'branches' => 'Branches',
            'cash_issues' => 'Cash Issues',
            'cash_types' => 'Cash Types',
            'currencies' => 'Currencies',
            'opening_balances' => 'Opening Balances',
            'ho_cash_book' => 'HO Cash Book',
            'kitchen_cash_book' => 'Kitchen Cash Book',
            'owner_cash_book' => 'Owner Cash Book',
            'other_cash_book' => 'Other Cash Book',
            'general_ledger' => 'General Ledger',
            'trial_balance' => 'Trial Balance',
            'balance_sheet' => 'Balance Sheet',
            'profit_and_loss' => 'P&L Statement',
            'cash_flow' => 'Cash Flow',
            'bank_report' => 'Bank Report',
        ];

        // display_name shows in the Sections tab; description labels the group
        // in the Permissions tree (HO & BANK → Journal Entry). is_assignable
        // controls whether the section appears in Direct Section Access.
        $structure = [
            'coa' => ['Chart of Accounts', null, ['coa'], false],
            'jobs' => ['Jobs', null, ['jobs'], false],
            'bank_accounts' => ['Bank Accounts', null, ['bank_accounts'], false],
            'branches' => ['Branches', null, ['branches'], false],
            'cash_issues' => ['Cash Issues', null, ['cash_issues'], false],
            'cash_types' => ['Cash Types', null, ['cash_types'], false],
            'currencies' => ['Currencies', null, ['currencies'], false],
            'opening_balances' => ['Opening Balances', null, ['opening_balances'], false],
            'ho_cash_book' => ['HO Cash Book', null, ['ho_cash_book'], false],
            'kitchen_cash_book' => ['Kitchen Cash Book', null, ['kitchen_cash_book'], false],
            'owner_cash_book' => ['Owner Cash Book', null, ['owner_cash_book'], false],
            'other_cash_book' => ['Other Cash Book', null, ['other_cash_book'], false],
            'ho_bank' => ['HO & BANK', 'Journal Entry', ['journals'], true],
            'general_ledger' => ['General Ledger', null, ['general_ledger'], false],
            'trial_balance' => ['Trial Balance', null, ['trial_balance'], false],
            'balance_sheet' => ['Balance Sheet', null, ['balance_sheet'], false],
            'profit_and_loss' => ['P&L Statement', null, ['profit_and_loss'], false],
            'cash_flow' => ['Cash Flow', null, ['cash_flow'], false],
            'bank_report' => ['Bank Report', null, ['bank_report'], false],
        ];

        $actions = ['view', 'create', 'update', 'delete'];

        $sort = 0;
        foreach ($structure as $secName => [$display, $permLabel, $groups, $assignable]) {
            $section = Section::updateOrCreate(
                ['module_id' => $moduleId, 'name' => $secName],
                ['display_name' => $display, 'description' => $permLabel, 'sort_order' => $sort++, 'is_system' => true, 'is_assignable' => $assignable]
            );

            foreach ($groups as $group) {
                foreach ($actions as $action) {
                    Permission::updateOrCreate(
                        ['name' => "fa_sr.{$group}.{$action}"],
                        [
                            'module' => 'fa_sr',
                            'section_id' => $section->id,
                            'action' => $action,
                            'display_name' => ucfirst($action) . ' ' . $entityLabels[$group],
                            'is_system' => true,
                        ]
                    );
                }
            }
        }

        Section::where('module_id', $moduleId)
            ->whereNotIn('name', array_keys($structure))
            ->delete();
    }

    private function syncFinanceRole(Organization $org): void
    {
        $role = Role::firstOrCreate(
            ['organization_id' => $org->id, 'name' => 'Finance HO & Bank'],
            [
                'display_name' => 'Finance ( HO & Bank )',
                'is_system' => true,
                'sort_order' => 6,
            ]
        );

        // No auto-grant — fa_sr/cashbank permissions are assigned to this
        // role (or directly to users) manually via User Management.
    }
}
