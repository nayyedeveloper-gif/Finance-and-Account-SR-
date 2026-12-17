<?php

namespace App\Modules\FaSr\Support;

use App\Modules\Core\Models\Branch;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Branch-scoped staff may only read/mutate stock that currently sits at their
 * assigned STOCK BRANCH. Super-admins and users without a branch stay unrestricted.
 */
final class StaffStockBranch
{
    /** Locked stock_branch_id for the request user, or null when unrestricted. */
    public static function lockedId(Request $request): ?string
    {
        $user = $request->user();
        if (! $user || $user->is_super_admin) {
            return null;
        }
        $id = trim((string) ($user->branch_id ?? ''));

        return $id !== '' ? $id : null;
    }

    /**
     * Restrict an inventory query to rows whose current stock location is $branchId.
     * Matches stock_branch_id, or legacy stock_branch name / mtl_shop_no when id is null.
     */
    public static function scopeInventoryQuery(Builder $query, string $branchId, string $orgId): Builder
    {
        $branch = Branch::query()
            ->where('organization_id', $orgId)
            ->where('id', $branchId)
            ->first(['id', 'name', 'mtl_shop_no']);

        $exactNames = [];
        if ($branch) {
            foreach ([$branch->name, $branch->mtl_shop_no] as $label) {
                $label = trim((string) ($label ?? ''));
                if ($label !== '' && ! in_array($label, $exactNames, true)) {
                    $exactNames[] = $label;
                }
            }
        }

        return $query->where(function ($q) use ($branchId, $exactNames) {
            $q->where('stock_branch_id', $branchId);
            if ($exactNames !== []) {
                $q->orWhere(function ($legacy) use ($exactNames) {
                    $legacy->whereNull('stock_branch_id')
                        ->whereIn('stock_branch', $exactNames);
                });
            }
        });
    }

    /** True when the inventory row's current stock location is the locked branch. */
    public static function inventoryMatches(object $inv, string $branchId, string $orgId): bool
    {
        $stockId = trim((string) ($inv->stock_branch_id ?? ''));
        if ($stockId !== '') {
            return $stockId === $branchId;
        }

        $branch = Branch::query()
            ->where('organization_id', $orgId)
            ->where('id', $branchId)
            ->first(['name', 'mtl_shop_no']);
        if (! $branch) {
            return false;
        }

        $stock = trim((string) ($inv->stock_branch ?? ''));
        if ($stock === '') {
            // Unset stock location → treat purchase branch as current.
            $purchaseId = trim((string) ($inv->branch_id ?? ''));
            if ($purchaseId !== '') {
                return $purchaseId === $branchId;
            }
            $purchase = trim((string) ($inv->internal_purchase ?? ''));
            foreach ([$branch->name, $branch->mtl_shop_no] as $label) {
                $label = trim((string) ($label ?? ''));
                if ($label !== '' && strcasecmp($purchase, $label) === 0) {
                    return true;
                }
            }

            return false;
        }

        foreach ([$branch->name, $branch->mtl_shop_no] as $label) {
            $label = trim((string) ($label ?? ''));
            if ($label !== '' && strcasecmp($stock, $label) === 0) {
                return true;
            }
        }

        return false;
    }

    /** Abort with a validation error when inventory is outside the staff branch. */
    public static function assertInventoryAllowed(
        ?object $inv,
        ?string $lockedBranchId,
        string $orgId,
        string $field = 'inventory_id',
    ): void {
        if ($lockedBranchId === null || $lockedBranchId === '') {
            return;
        }
        if (! $inv || ! self::inventoryMatches($inv, $lockedBranchId, $orgId)) {
            throw ValidationException::withMessages([
                $field => ['You can only work with stock at your assigned branch.'],
            ]);
        }
    }

    /** Abort 403 when a row is outside the staff branch (show/update/destroy). */
    public static function abortUnlessInventoryAllowed(
        ?object $inv,
        ?string $lockedBranchId,
        string $orgId,
    ): void {
        if ($lockedBranchId === null || $lockedBranchId === '') {
            return;
        }
        if (! $inv || ! self::inventoryMatches($inv, $lockedBranchId, $orgId)) {
            abort(403, 'You can only work with stock at your assigned branch.');
        }
    }
}
