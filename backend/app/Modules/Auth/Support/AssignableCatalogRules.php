<?php

namespace App\Modules\Auth\Support;

use App\Modules\Auth\Models\Module;
use App\Support\OrganizationValidationRules;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Exists;

/**
 * Assignment catalogs: modules are organization-owned; sections belong to
 * those module rows; permissions are a shared catalog keyed by module name.
 */
final class AssignableCatalogRules
{
    public static function branch(string $organizationId): Exists
    {
        return OrganizationValidationRules::exists('branches', 'id', $organizationId, true);
    }

    public static function role(string $organizationId): Exists
    {
        return OrganizationValidationRules::exists('roles', 'id', $organizationId, true);
    }

    public static function module(string $organizationId): Exists
    {
        return OrganizationValidationRules::exists('modules', 'id', $organizationId)
            ->where('is_enabled', true);
    }

    public static function section(string $organizationId): Exists
    {
        $moduleIds = self::enabledModules($organizationId)->pluck('id')->all();

        return Rule::exists('sections', 'id')
            ->whereIn('module_id', $moduleIds)
            ->where('is_assignable', true);
    }

    public static function permission(string $organizationId): Exists
    {
        // permissions has no organization/status columns. A permission is
        // assignable when its shared catalog module is enabled for this org.
        $moduleNames = self::enabledModules($organizationId)->pluck('name')->all();

        return Rule::exists('permissions', 'id')->whereIn('module', $moduleNames);
    }

    private static function enabledModules(string $organizationId)
    {
        return Module::query()
            ->where('organization_id', $organizationId)
            ->where('is_enabled', true);
    }
}
