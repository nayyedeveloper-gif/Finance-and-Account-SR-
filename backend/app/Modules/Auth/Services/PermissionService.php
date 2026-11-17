<?php

namespace App\Modules\Auth\Services;

use App\Modules\Auth\Models\Module;
use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\User;
use App\Support\OrganizationContext;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

class PermissionService
{
    /** Actions shared by hr.payroll (operations) and hr.payroll_attendance (master data). */
    private const HR_PAYROLL_ACTIONS = [
        'view', 'create', 'update', 'delete', 'approve', 'reject', 'finalize', 'lock', 'export',
    ];

    public function __construct(
        private OrganizationContext $context
    ) {}

    public function userPermissions(User $user): Collection
    {
        return Cache::remember(
            "user_perms:{$user->id}",
            now()->addMinutes(5),
            function () use ($user) {
                // Start with role-based permissions
                $rolePerms = $user->roles()
                    ->with('permissions')
                    ->get()
                    ->pluck('permissions')
                    ->flatten()
                    ->pluck('name')
                    ->unique()
                    ->values();

                // Apply direct permission overrides
                $directPerms = $user->directPermissions()->get();

                // Add granted permissions
                $granted = $directPerms->where('pivot.granted', true)->pluck('name');
                $denied = $directPerms->where('pivot.granted', false)->pluck('name');

                $effective = $rolePerms
                    ->merge($granted)
                    ->reject(fn ($name) => $denied->contains($name))
                    ->unique()
                    ->values();

                return $this->expandHrPayrollAliases($effective);
            }
        );
    }

    /**
     * Older grants used hr.payroll_attendance.* for both master data and payroll
     * operations. Routes and the web UI now check hr.payroll.* — mirror aliases
     * so existing assignments keep working without re-assigning every user/role.
     */
    private function expandHrPayrollAliases(Collection $permissions): Collection
    {
        $extra = collect();

        foreach (self::HR_PAYROLL_ACTIONS as $action) {
            $legacy = "hr.payroll_attendance.{$action}";
            $operational = "hr.payroll.{$action}";

            if ($permissions->contains($legacy) && ! $permissions->contains($operational)) {
                $extra->push($operational);
            }
        }

        return $permissions->merge($extra)->unique()->values();
    }

    public function hasPermission(User $user, string $permission): bool
    {
        if ($user->is_super_admin) {
            return true;
        }

        return $this->userPermissions($user)->contains($permission);
    }

    public function isModuleEnabled(string $moduleName): bool
    {
        $orgId = $this->context->organizationId();
        if (! $orgId) {
            return false;
        }

        return Cache::remember(
            "module_enabled:{$orgId}:{$moduleName}",
            now()->addMinutes(5),
            fn () => Module::where('organization_id', $orgId)
                ->where('name', $moduleName)
                ->where('is_enabled', true)
                ->exists()
        );
    }

    public function clearUserCache(User $user): void
    {
        Cache::forget("user_perms:{$user->id}");
    }

    public function registerPermissions(string $module, array $permissions): void
    {
        foreach ($permissions as $name => $displayName) {
            Permission::firstOrCreate(
                ['name' => $name],
                [
                    'module' => $module,
                    'display_name' => $displayName,
                    'is_system' => true,
                ]
            );
        }
    }
}
