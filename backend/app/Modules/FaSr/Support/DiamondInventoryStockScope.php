<?php

namespace App\Modules\FaSr\Support;

use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * SQL scopes for diamond inventory stock views. Mirrors
 * DiamondInventoryController::visibleInStockView() without loading every row.
 */
final class DiamondInventoryStockScope
{
    public const CLOSING_SQL = '(COALESCE(opening_qty, 0) + COALESCE(purchase_qty, 0) - COALESCE(out_qty, 0))';

    public static function inStockSql(): string
    {
        return '('
            .self::CLOSING_SQL.' > 0 OR ('
            .'opening_qty IS NULL AND purchase_qty IS NULL AND out_qty IS NULL'
            .'))';
    }

    public static function apply(Builder $query, string $mode, string $orgId): void
    {
        if ($mode === 'deleted') {
            return;
        }

        match ($mode) {
            'in_stock' => $query->whereRaw(self::inStockSql()),
            'sold_out' => self::applySoldOut($query, $orgId),
            'transferred' => self::applyTransferred($query),
            'all' => self::applyAll($query, $orgId),
            default => $query->whereRaw(self::inStockSql()),
        };
    }

    /** @return array{in_stock: int, sold_out: int, transferred: int, transferred_out: int} */
    public static function counts(Builder $query, string $orgId): array
    {
        $table = $query->getModel()->getTable();
        $base = clone $query;
        $base->reorder();
        $inStock = self::inStockSql();
        $soldOut = self::soldOutSql($orgId, $table);
        $transferred = self::inStockSql().' AND '.self::transferredSql();
        $transferredOut = self::transferredOutSql($orgId, $table);

        if (self::isPostgres()) {
            $row = $base
                ->selectRaw("COUNT(*) FILTER (WHERE {$inStock})::int AS in_stock")
                ->selectRaw("COUNT(*) FILTER (WHERE {$soldOut})::int AS sold_out")
                ->selectRaw("COUNT(*) FILTER (WHERE {$transferred})::int AS transferred")
                ->selectRaw("COUNT(*) FILTER (WHERE {$transferredOut})::int AS transferred_out")
                ->first();
        } else {
            $row = $base
                ->selectRaw("SUM(CASE WHEN {$inStock} THEN 1 ELSE 0 END) AS in_stock")
                ->selectRaw("SUM(CASE WHEN {$soldOut} THEN 1 ELSE 0 END) AS sold_out")
                ->selectRaw("SUM(CASE WHEN {$transferred} THEN 1 ELSE 0 END) AS transferred")
                ->selectRaw("SUM(CASE WHEN {$transferredOut} THEN 1 ELSE 0 END) AS transferred_out")
                ->first();
        }

        return [
            'in_stock' => (int) ($row->in_stock ?? 0),
            'sold_out' => (int) ($row->sold_out ?? 0),
            'transferred' => (int) ($row->transferred ?? 0),
            'transferred_out' => (int) ($row->transferred_out ?? 0),
        ];
    }

    private static function isPostgres(): bool
    {
        return DB::connection()->getDriverName() === 'pgsql';
    }

    private static function branchIdsDifferSql(): string
    {
        if (self::isPostgres()) {
            return 'stock_branch_id IS NOT NULL AND branch_id IS NOT NULL AND stock_branch_id::text <> branch_id::text';
        }

        return 'stock_branch_id IS NOT NULL AND branch_id IS NOT NULL AND stock_branch_id <> branch_id';
    }

    private static function applyAll(Builder $query, string $orgId): void
    {
        $table = $query->getModel()->getTable();
        $inStock = self::inStockSql();
        $soldOut = self::soldOutSql($orgId, $table);
        $transferredOut = self::transferredOutSql($orgId, $table);

        $query->where(function ($q) use ($inStock, $soldOut, $transferredOut) {
            $q->whereRaw($inStock)
                ->orWhereRaw($soldOut)
                ->orWhereRaw($transferredOut);
        });
    }

    private static function applySoldOut(Builder $query, string $orgId): void
    {
        $table = $query->getModel()->getTable();
        $query->whereRaw(self::soldOutSql($orgId, $table));
    }

    private static function applyTransferred(Builder $query): void
    {
        $query->whereRaw(self::inStockSql());
        $query->whereRaw(self::transferredSql());
    }

    private static function soldOutSql(string $orgId, string $table): string
    {
        $notInStock = 'NOT '.self::inStockSql();
        $transferOutExists = self::transferOutExistsSql($orgId, $table);

        return "({$notInStock} AND COALESCE(out_qty, 0) > 0 AND NOT {$transferOutExists})";
    }

    private static function transferredOutSql(string $orgId, string $table): string
    {
        $notInStock = 'NOT '.self::inStockSql();
        $transferOutExists = self::transferOutExistsSql($orgId, $table);

        return "({$notInStock} AND {$transferOutExists})";
    }

    private static function transferredSql(): string
    {
        $branchDiff = self::branchIdsDifferSql();

        return '('
            .'('
            ."({$branchDiff})"
            .' OR ('
            .'stock_branch_id IS NULL AND branch_id IS NULL'
            ." AND NULLIF(TRIM(stock_branch), '') IS NOT NULL"
            ." AND NULLIF(TRIM(internal_purchase), '') IS NOT NULL"
            .' AND TRIM(stock_branch) <> TRIM(internal_purchase)'
            .')'
            .')'
            .')';
    }

    private static function transferOutExistsSql(string $orgId, string $table): string
    {
        $orgId = DB::getPdo()->quote($orgId);

        return "EXISTS (SELECT 1 FROM fa_sr_stock_movements m"
            ." WHERE m.organization_id = {$orgId}"
            .' AND m.movement_type = \'transfer_out\''
            ." AND m.inventory_id = {$table}.id)";
    }
}