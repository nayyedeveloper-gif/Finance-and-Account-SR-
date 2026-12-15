<?php

namespace App\Modules\Auth\Support;

use App\Modules\Auth\Models\User;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;

/**
 * Branch-scoped access control.
 *
 * A user with `branch_scope = 'ALL'` (or a super admin) sees every branch.
 * Any other value is a `branches.id` — that user is restricted to records
 * belonging to that single branch.
 */
class BranchAccess
{
    /**
     * The branch uuid the current user is restricted to, or null when
     * unrestricted ('ALL' scope, super admin, or unauthenticated context).
     */
    public static function scopedBranchId(?Request $request = null): ?string
    {
        $request ??= request();
        if (! $request) {
            return null;
        }

        $user = $request->user();
        if (! $user instanceof User || $user->is_super_admin) {
            return null;
        }

        $scope = (string) ($user->branch_scope ?? 'ALL');

        return $scope === 'ALL' || $scope === '' ? null : $scope;
    }

    /** True when the current user is restricted to a single branch. */
    public static function isScoped(?Request $request = null): bool
    {
        return static::scopedBranchId($request) !== null;
    }

    /**
     * Restrict a query to the user's branch on `branch_id`. No-op when the
     * user is unrestricted.
     */
    public static function scopeQuery(Builder $query, string $column = 'branch_id'): Builder
    {
        $branchId = static::scopedBranchId();

        return $branchId ? $query->where($column, $branchId) : $query;
    }

    /**
     * Restrict a query to records whose stock branch (id or name) matches
     * the scoped branch — inventory tables keep `stock_branch` (name),
     * `stock_branch_id` and `branch_id` columns.
     */
    public static function scopeStockQuery(Builder $query): Builder
    {
        $branchId = static::scopedBranchId();
        if (! $branchId) {
            return $query;
        }

        $name = static::scopedBranchName($branchId);

        return $query->where(function (Builder $q) use ($branchId, $name) {
            $q->where('stock_branch_id', $branchId)
                ->orWhere('branch_id', $branchId);
            if ($name) {
                $q->orWhere('stock_branch', $name);
            }
        });
    }

    /**
     * Restrict a transfer-history query to rows touching the scoped branch
     * (either direction), matching the transfer index's `branch` semantics.
     */
    public static function scopeTransferQuery(Builder $query, string $fromColumn = 'from_branch', string $toColumn = 'to_branch'): Builder
    {
        $branchId = static::scopedBranchId();
        if (! $branchId) {
            return $query;
        }

        $name = static::scopedBranchName($branchId);

        return $query->where(function (Builder $q) use ($branchId, $name, $fromColumn, $toColumn) {
            $q->where($fromColumn, $name)
                ->orWhere($toColumn, $name)
                ->orWhere($fromColumn, $branchId)
                ->orWhere($toColumn, $branchId);
        });
    }

    /** Resolve a scoped branch id to its display name once per request. */
    public static function scopedBranchName(?string $branchId = null): ?string
    {
        static $cache = [];
        $branchId ??= static::scopedBranchId();
        if (! $branchId) {
            return null;
        }

        return $cache[$branchId] ??= \App\Modules\Core\Models\Branch::query()
            ->where('id', $branchId)
            ->value('name');
    }

    /** Abort 403 when the given branch id is outside the user's scope. */
    public static function assert(?string $branchId): void
    {
        $scoped = static::scopedBranchId();
        if ($scoped && $branchId && $branchId !== $scoped) {
            abort(403, 'You do not have access to this branch');
        }
    }
}
