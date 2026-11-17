<?php

namespace App\Modules\Tasks;

use App\Modules\Auth\Models\Module;
use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Section;
use App\Modules\Core\Models\Organization;
use App\Modules\ModuleServiceProvider;

class TasksServiceProvider extends ModuleServiceProvider
{
    /**
     * Directory name under app/Modules/ — drives modulePath() for
     * auto-loading Migrations/ and Routes/api.php.
     */
    protected string $moduleName = 'Tasks';

    /**
     * Lowercase key used in the `modules` table, permission names
     * (tasks.<section>.<action>) and frontend nav-config `module`.
     */
    private const MODULE_KEY = 'tasks';

    /**
     * Sections this module owns. Each entry creates a `sections` row and
     * `tasks.<section>.<action>` permissions linked to it, so the admin
     * Permissions tree stays grouped the same way central seeding does.
     *
     * To add a permission: add the action here, run any artisan command
     * (e.g. `php artisan migrate`) — sync happens on console boot.
     */
    private const SECTIONS = [
        'tasks' => [
            'display' => 'Tasks',
            'actions' => ['view', 'create', 'update', 'delete'],
        ],
        // 'reports' => [
        //     'display' => 'Task Reports',
        //     'actions' => ['view', 'export'],
        // ],
    ];

    public function boot(): void
    {
        parent::boot();

        $this->registerPermissions();
    }

    /**
     * Self-contained registration: the module owns its `modules` row,
     * `sections` rows and `permissions` rows. Nothing is added to
     * PermissionSeeder/DatabaseSeeder for this module.
     *
     * Role/user grants are assigned manually via User Management —
     * never auto-granted on boot.
     */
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
                    'display_name' => 'Tasks',
                    'is_enabled' => true,
                    'is_system' => false,
                    'sort_order' => 100,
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
                        ['name' => self::MODULE_KEY . ".{$secName}.{$action}"],
                        [
                            'module' => self::MODULE_KEY,
                            'section_id' => $section->id,
                            'action' => $action,
                            'display_name' => ucfirst($action) . ' ' . $sec['display'],
                            'is_system' => true,
                        ]
                    );
                    $permIds[] = $perm->id;
                }
            }

            // Mirror central PermissionSeeder behavior: Super Admin always
            // holds every permission. Other roles/users get grants manually
            // via User Management — never auto-granted on boot.
            if (! empty($permIds)) {
                $superAdmin = \App\Modules\Auth\Models\Role::where('organization_id', $org->id)
                    ->where('name', 'Super Admin')
                    ->first();
                $superAdmin?->permissions()->syncWithoutDetaching($permIds);
            }
        }
    }
}
