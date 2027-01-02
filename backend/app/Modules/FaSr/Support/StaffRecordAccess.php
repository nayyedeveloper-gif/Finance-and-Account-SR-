<?php

namespace App\Modules\FaSr\Support;

use App\Modules\Auth\Models\User;
use App\Modules\Auth\Services\PermissionService;
use Illuminate\Http\Request;

/**
 * Whether a user may delete, restore, or force-delete FA/SR rows they work with.
 * Holders of the module's update OR delete permission are allowed (not only delete).
 */
final class StaffRecordAccess
{
    public static function canMutateModule(?User $user, PermissionService $permissions, string $moduleSuffix): bool
    {
        if (! $user) {
            return false;
        }
        if ($user->is_super_admin) {
            return true;
        }

        return $permissions->hasPermission($user, "fa_sr.{$moduleSuffix}.view")
            || $permissions->hasPermission($user, "fa_sr.{$moduleSuffix}.update")
            || $permissions->hasPermission($user, "fa_sr.{$moduleSuffix}.delete");
    }

    public static function canMutateModuleRequest(
        Request $request,
        PermissionService $permissions,
        string $moduleSuffix,
    ): bool {
        return self::canMutateModule($request->user(), $permissions, $moduleSuffix);
    }
}