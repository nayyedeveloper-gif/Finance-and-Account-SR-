<?php

namespace App\Support;

use Illuminate\Validation\Rules\Exists;
use Illuminate\Validation\Rules\Unique;
use Illuminate\Validation\Rule;

/** Shared tenant-scoped validation rules for references and natural keys. */
final class OrganizationValidationRules
{
    public static function exists(
        string $table,
        string $column,
        string $organizationId,
        bool $excludeSoftDeleted = false,
    ): Exists {
        $rule = Rule::exists($table, $column)->where('organization_id', $organizationId);
        if ($excludeSoftDeleted) {
            $rule->whereNull('deleted_at');
        }

        return $rule;
    }

    public static function unique(
        string $table,
        string $column,
        string $organizationId,
        ?string $ignoreId = null,
        bool $excludeSoftDeleted = false,
    ): Unique {
        $rule = Rule::unique($table, $column)->where('organization_id', $organizationId);
        if ($excludeSoftDeleted) {
            $rule->whereNull('deleted_at');
        }
        if ($ignoreId !== null) {
            $rule->ignore($ignoreId);
        }

        return $rule;
    }
}
