<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Audit\Services\AuditService;
use App\Modules\Auth\Services\PermissionService;
use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Models\PlatinumAdjustment;
use App\Modules\FaSr\Models\PlatinumInventory;
use App\Modules\FaSr\Models\StockMovement;
use App\Modules\FaSr\Support\InventoryMasterData;
use App\Modules\FaSr\Support\InventorySheetReader;
use App\Modules\FaSr\Support\StaffEditWindow;
use App\Support\OrganizationContext;
use Carbon\CarbonInterface;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PlatinumInventoryController extends Controller
{
    private const IMPORTED_ADJUSTMENT_REMARK = 'Imported from Platinum Inventory';

    private const EXPORT_HEADERS = [
        'Register Date',
        'Goldsmith Date',
        'Item Code',
        'Item Group',
        'Item Type',
        'Item Category',
        'Item Name',
        'Density',
        'Density Prefix',
        'Production Type',
        'Smith Name',
        'Colour Type',
        'Every long string/ring',
        'Original Gram',
        'Adjustment Gram',
        'Ready to Sale Gram',
        '1 Gram Price',
        'Purchase Amount',
        'Internal Purchase',
        'Stock Branch',
        'Opening Qty',
        'Purchase Qty',
        'Out Of Date',
        'Out Qty',
        'Out Type',
        'Closing Qty',
        'Closing Gram',
    ];

    public function __construct(private OrganizationContext $context, private PermissionService $permissions, private AuditService $audit) {}

    public function index(Request $request)
    {
        $this->allowLargeInventoryList();
        $query = $this->filteredQuery($request);

        $rows = $query->get();
        $adjustments = $this->latestAdjustmentsForRows($rows);

        $stockView = $this->stockViewMode($request);
        $transferredIds = $this->transferredInventoryIds(
            $rows->pluck('id')->all(),
            in_array($stockView, ['all', 'transferred', 'sold_out'], true),
        );
        $data = $rows->map(function (PlatinumInventory $row) use ($adjustments) {
            $code = trim((string) ($row->item_code ?? ''));

            return $row->withAdjustment($adjustments[(string) $row->id] ?? null);
        })->filter(fn (PlatinumInventory $row) => $this->visibleInStockView($row, $stockView, $transferredIds))->values();

        $branches = PlatinumInventory::query()
            ->where('organization_id', $this->context->organizationId())
            ->where(function ($q) {
                $q->where(function ($stock) {
                    $stock->whereNotNull('stock_branch')->where('stock_branch', '!=', '');
                })->orWhere(function ($purchase) {
                    $purchase->whereNotNull('internal_purchase')->where('internal_purchase', '!=', '');
                });
            })
            ->get(['stock_branch', 'internal_purchase'])
            ->map(fn (PlatinumInventory $row) => trim((string) ($row->stock_branch ?: $row->internal_purchase)))
            ->filter()
            ->unique()
            ->sort()
            ->values();

        return response()->json([
            'success' => true,
            'data' => $data,
            'available_branches' => $branches,
        ]);
    }

    /**
     * Autofill from Item Master + latest Platinum Adjustment for one Item Code.
     */
    public function lookup(Request $request)
    {
        $code = trim((string) $request->query('item_code', ''));
        if ($code === '') {
            return response()->json([
                'success' => true,
                'data' => null,
            ]);
        }

        $item = ItemMaster::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('item_code', $code)
            ->first();

        $adjustment = $this->latestAdjustmentForCode($code);
        $values = (new PlatinumInventory([
            'original_gram' => $item?->total_gram,
        ]))->withAdjustment($adjustment);
        $adjustedValues = $values->only(['original_gram']);
        if ($adjustment?->adj_gram !== null) {
            $adjustedValues['adjustment_gram'] = $values->adjustment_gram;
        }

        if (! $item) {
            return response()->json([
                'success' => true,
                'data' => [
                    'item_code' => $code,
                    'found_in_item_master' => false,
                    ...($adjustment ? $adjustedValues : []),
                ],
                'message' => 'Item code not found in Item Master',
            ]);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'item_code' => $item->item_code,
                'found_in_item_master' => true,
                'item_group' => $item->item_group,
                'item_type' => $item->item_type,
                'item_category' => $item->item_category,
                'item_name' => $item->item_name,
                'density' => $item->density,
                'density_prefix' => $item->density_prefix,
                'production_type' => $item->production_type,
                'smith_name' => $item->smith_name,
                'every_long_string_ring' => $item->every_long_string_ring,
                ...$adjustedValues,
            ],
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request);
        $validated = app(InventoryMasterData::class)->canonicalize($orgId, 'platinum', $validated);
        $validated = $this->syncBranchFields($orgId, $validated);
        $validated = $this->syncStockBranchFields($orgId, $validated, true);
        $row = DB::transaction(function () use ($validated, $orgId) {
            $maxSort = (int) $this->orgQuery()->max('sort_order');
            $row = PlatinumInventory::create([
                ...$validated,
                'organization_id' => $orgId,
                'sort_order' => $validated['sort_order'] ?? ($maxSort + 10),
            ]);
            $this->syncImportedAdjustment($orgId, $row, $validated);

            return $row;
        });

        return response()->json([
            'success' => true,
            'data' => $this->enrich($row->fresh()),
            'message' => 'Platinum inventory row created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        \App\Modules\FaSr\Support\StaffStockBranch::abortUnlessInventoryAllowed(
            $row,
            \App\Modules\FaSr\Support\StaffStockBranch::lockedId($request),
            $this->context->organizationId(),
        );
        StaffEditWindow::assertEditable($request, $row->created_at);
        $validated = $this->validatePayload($request);
        unset($validated['transfer_in_qty'], $validated['transfer_out_qty']);
        $orgId = $this->context->organizationId();
        $validated = app(InventoryMasterData::class)->canonicalize($orgId, 'platinum', $validated);
        $validated = $this->syncBranchFields($orgId, $validated);
        $validated = $this->syncStockBranchFields($orgId, $validated, false);
        DB::transaction(function () use ($row, $validated, $orgId): void {
            $row->update($validated);
            $this->syncImportedAdjustment($orgId, $row, $validated);
        });

        return response()->json([
            'success' => true,
            'data' => $this->enrich($row->fresh()),
            'message' => 'Platinum inventory row updated',
        ]);
    }

    /**
     * Soft-delete an inventory row — only while nothing downstream references it
     * (no transfers/sales beyond the purchase entry, no adjustments, no GIA records).
     * Item Master and movement history are always preserved.
     */
    public function destroy(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        \App\Modules\FaSr\Support\StaffStockBranch::abortUnlessInventoryAllowed(
            $row,
            \App\Modules\FaSr\Support\StaffStockBranch::lockedId($request),
            $this->context->organizationId(),
        );
        $deps = $this->deleteDependencies($row);

        // Delete-permission holders can force-delete: rows are only soft-deleted
        // (restorable) and linked movements / adjustments / GIA records are never touched.
        if (! $deps['deletable'] && ! $this->canManageDeleted($request)) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete: linked transfers, sales, adjustments, or GIA records exist.',
                'dependencies' => $deps,
            ], 422);
        }

        $row->deleted_by = $request->user()?->id;
        $row->save(); // runSoftDelete only writes deleted_at — persist deleted_by first
        $row->delete();
        $this->cascadeCodeRecords($row);

        return response()->json([
            'success' => true,
            'message' => 'Platinum inventory row deleted',
        ]);
    }

    /** Dependency counts consumed by the smart delete-confirmation modal. */
    public function deleteCheck(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $this->deleteDependencies($row),
        ]);
    }

    /** Restore a soft-deleted row (Super Admin / delete-permission holders only). */
    public function restore(Request $request, string $id)
    {
        if (! $this->canManageDeleted($request)) {
            return response()->json([
                'success' => false,
                'message' => 'You do not have permission to restore deleted rows',
            ], 403);
        }

        $row = $this->orgQuery()->withTrashed()->findOrFail($id);
        $cascadeStamp = $row->deleted_at;
        $row->deleted_by = null;
        $row->restore();
        $this->restoreCodeRecords($row, $cascadeStamp);

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Platinum inventory row restored',
        ]);
    }

    /** Dependency report for the bulk-delete modal — same rules as single delete. */
    public function bulkDeleteCheck(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'max:64'],
        ]);

        $items = $this->orgQuery()
            ->whereIn('id', $validated['ids'])
            ->get()
            ->map(fn (PlatinumInventory $row) => [
                'id' => $row->id,
                'item_code' => $row->item_code,
            ] + $this->deleteDependencies($row))
            ->values();

        return response()->json([
            'success' => true,
            'data' => ['items' => $items],
        ]);
    }

    /**
     * Soft-delete multiple rows in one transaction. Never all-or-nothing:
     * protected rows are skipped (returned to the UI) unless Super Admin
     * passes force=1. Item Master, movements, adjustments and GIA records
     * are always preserved.
     */
    public function bulkDestroy(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'max:64'],
            'force' => ['nullable', 'boolean'],
        ]);

        $user = $request->user();
        $force = $request->boolean('force') && $this->canManageDeleted($request);
        $locked = \App\Modules\FaSr\Support\StaffStockBranch::lockedId($request);
        $orgId = $this->context->organizationId();
        $deleted = [];
        $skipped = [];

        DB::transaction(function () use ($validated, $force, $locked, $orgId, $user, &$deleted, &$skipped) {
            $rows = $this->orgQuery()
                ->whereIn('id', $validated['ids'])
                ->get()
                ->keyBy('id');

            foreach ($validated['ids'] as $id) {
                $row = $rows->get((string) $id);
                if (! $row) {
                    continue; // missing / other org / already deleted
                }

                if ($locked && ! \App\Modules\FaSr\Support\StaffStockBranch::inventoryMatches($row, $locked, $orgId)) {
                    $skipped[] = ['id' => $row->id, 'item_code' => $row->item_code, 'reason' => 'outside_assigned_branch'];
                    continue;
                }

                // Re-verify per row inside the transaction — the modal's
                // pre-check may be stale by the time the user confirms.
                $deps = $this->deleteDependencies($row);
                if (! $deps['deletable'] && ! $force) {
                    $skipped[] = ['id' => $row->id, 'item_code' => $row->item_code] + $deps;
                    continue;
                }

                $row->deleted_by = $user?->id;
                $row->save(); // runSoftDelete only writes deleted_at — persist deleted_by first
                $row->delete();
                $this->cascadeCodeRecords($row);
                $deleted[] = ['id' => $row->id, 'item_code' => $row->item_code];
            }

            if ($deleted !== []) {
                $this->audit->log(
                    'fa_sr.platinum_inventory.bulk_delete',
                    'fa_sr',
                    null,
                    null,
                    [
                        'ids' => array_column($deleted, 'id'),
                        'item_codes' => array_values(array_filter(array_column($deleted, 'item_code'))),
                    ],
                    'warning',
                    null,
                    [
                        'message' => sprintf('Bulk deleted %d Platinum inventory row(s) by %s', count($deleted), $user?->name ?? 'unknown user'),
                        'deleted_count' => count($deleted),
                        'skipped_count' => count($skipped),
                        'force' => $force,
                    ],
                );
            }
        });

        return response()->json([
            'success' => true,
            'message' => sprintf('Deleted %d row(s). %d protected row(s) were skipped.', count($deleted), count($skipped)),
            'data' => ['deleted' => $deleted, 'skipped' => $skipped, 'force' => $force],
        ]);
    }

    /**
     * Permanently purge an archived row — Super Admin only, and only rows that
     * are already soft-deleted (the archive is the staging area for purges).
     * The cascade-stamped adjustments go with it; movements stay (history).
     */
    public function permanentDestroy(Request $request, string $id)
    {
        if (! $request->user()?->is_super_admin) {
            return response()->json([
                'success' => false,
                'message' => 'Only Super Admin can permanently delete rows',
            ], 403);
        }

        $row = $this->orgQuery()->onlyTrashed()->findOrFail($id);
        $this->purgeCodeRecords($row);
        $row->forceDelete();

        return response()->json([
            'success' => true,
            'message' => 'Platinum inventory row permanently deleted',
        ]);
    }

    /** Irreversibly purge multiple archived rows — Super Admin only. */
    public function bulkPermanentDestroy(Request $request)
    {
        if (! $request->user()?->is_super_admin) {
            return response()->json([
                'success' => false,
                'message' => 'Only Super Admin can permanently delete rows',
            ], 403);
        }

        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'max:64'],
        ]);

        $user = $request->user();
        $purged = [];

        DB::transaction(function () use ($validated, $user, &$purged) {
            $rows = $this->orgQuery()
                ->onlyTrashed()
                ->whereIn('id', $validated['ids'])
                ->get();

            foreach ($rows as $row) {
                $this->purgeCodeRecords($row);
                $row->forceDelete();
                $purged[] = ['id' => $row->id, 'item_code' => $row->item_code];
            }

            if ($purged !== []) {
                $this->audit->log(
                    'fa_sr.platinum_inventory.bulk_permanent_delete',
                    'fa_sr',
                    null,
                    null,
                    [
                        'ids' => array_column($purged, 'id'),
                        'item_codes' => array_values(array_filter(array_column($purged, 'item_code'))),
                    ],
                    'warning',
                    null,
                    [
                        'message' => sprintf('Permanently deleted %d Platinum inventory row(s) by %s', count($purged), $user?->name ?? 'unknown user'),
                        'deleted_count' => count($purged),
                    ],
                );
            }
        });

        return response()->json([
            'success' => true,
            'data' => ['deleted' => $purged],
            'message' => sprintf('Permanently deleted %d platinum inventory row(s)', count($purged)),
        ]);
    }

    /** Hard-delete the code-level records this row's delete cascade stamped. */
    private function purgeCodeRecords(PlatinumInventory $row): void
    {
        $orgId = $this->context->organizationId();
        $code = trim((string) ($row->item_code ?? ''));
        $stamp = $row->deleted_at;
        if ($code === '' || $stamp === null) {
            return;
        }

        PlatinumAdjustment::withTrashed()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->where('deleted_at', $stamp)
            ->forceDelete();
    }

    /** Super Admin or a user holding this module's delete permission. */
    private function canManageDeleted(Request $request): bool
    {
        $user = $request->user();
        if (! $user) {
            return false;
        }

        return (bool) $user->is_super_admin
            || $this->permissions->hasPermission($user, 'fa_sr.platinum_stock.delete');
    }

    private function allowLargeInventoryList(): void
    {
        if (ini_get('memory_limit') === '-1') {
            return;
        }

        ini_set('memory_limit', '512M');
    }

    /**
     * A row is deletable only as a freshly-created purchase mistake: exactly one
     * purchase movement, no transfers/sales, no linked adjustments or GIA records.
     *
     * @return array{extra_movements_count:int, adjustments_count:int, gia_cards_count:int, is_last_row_for_code:bool, deletable:bool}
     */
    private function deleteDependencies(PlatinumInventory $row): array
    {
        $orgId = $this->context->organizationId();
        $code = trim((string) ($row->item_code ?? ''));

        $extraMovements = StockMovement::query()
            ->where('organization_id', $orgId)
            ->where('inventory_id', $row->id)
            ->where('movement_type', '!=', 'purchase')
            ->count();

        $movementTypes = StockMovement::query()
            ->where('organization_id', $orgId)
            ->where('inventory_id', $row->id)
            ->where('movement_type', '!=', 'purchase')
            ->selectRaw('movement_type, count(*) as c')
            ->groupBy('movement_type')
            ->pluck('c', 'movement_type')
            ->all();

        $adjustments = $code !== ''
            ? PlatinumAdjustment::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->count()
            : 0;

        $gia = 0;

        $isLast = $code !== '' && ! $this->orgQuery()
            ->where('item_code', $code)
            ->where('id', '!=', $row->id)
            ->exists();

        return [
            'extra_movements_count' => $extraMovements,
            'adjustments_count' => $adjustments,
            'gia_cards_count' => $gia,
            'is_last_row_for_code' => $isLast,
            'movement_types' => $movementTypes,
            'out_type' => $row->out_type,
            'deletable' => $extraMovements === 0 && $adjustments === 0 && $gia === 0,
        ];
    }

    /**
     * Adjustments are keyed by item_code — shared by every row of that code.
     * Once a delete leaves no live row for the code, they become orphans, so
     * cascade a soft-delete stamped with this row's deleted_at (restore()
     * matches on it). Sibling rows sharing the code keep everything; movements
     * always stay (transfer-history audit trail).
     */
    private function cascadeCodeRecords(PlatinumInventory $row): void
    {
        $orgId = $this->context->organizationId();
        $code = trim((string) ($row->item_code ?? ''));
        if ($code === '' || $this->orgQuery()->where('item_code', $code)->exists()) {
            return;
        }

        PlatinumAdjustment::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->update(['deleted_at' => $row->deleted_at, 'deleted_by' => $row->deleted_by]);
    }

    /** Bring back the code-level records this row's delete cascade removed. */
    private function restoreCodeRecords(PlatinumInventory $row, ?CarbonInterface $deletedAt): void
    {
        $orgId = $this->context->organizationId();
        $code = trim((string) ($row->item_code ?? ''));
        if ($code === '' || $deletedAt === null) {
            return;
        }

        PlatinumAdjustment::withTrashed()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->where('deleted_at', $deletedAt)
            ->update(['deleted_at' => null, 'deleted_by' => null]);
    }


    /**
     * Efficient Case-A entry: register the physical item once, then record purchase qty.
     */
    public function purchase(Request $request)
    {
        $request->validate([
            'register_date' => ['required', 'date'],
            'item_code' => ['required', 'string', 'max:120'],
            'branch_id' => ['nullable', 'string', 'max:64'],
            'internal_purchase' => ['required_without:branch_id', 'nullable', 'string', 'max:120'],
            'purchase_qty' => ['nullable', 'numeric', 'gt:0'],
        ]);
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request);
        $validated = app(InventoryMasterData::class)->canonicalize($orgId, 'platinum', $validated);
        $validated = $this->syncBranchFields($orgId, $validated);
        $validated = $this->syncStockBranchFields($orgId, $validated, true);
        if (trim((string) ($validated['internal_purchase'] ?? '')) === '') {
            throw ValidationException::withMessages(['internal_purchase' => ['Select a branch for this purchase.']]);
        }
        $code = trim((string) $validated['item_code']);
        $purchaseQty = (float) ($validated['purchase_qty'] ?? 1);
        if ($purchaseQty <= 0) {
            $purchaseQty = 1;
        }

        return DB::transaction(function () use ($validated, $orgId, $code, $purchaseQty) {
            $item = ItemMaster::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->first();

            if (! $item) {
                $item = ItemMaster::create([
                    'organization_id' => $orgId,
                    'item_code' => $code,
                    'item_group' => $validated['item_group'] ?? null,
                    'item_type' => $validated['item_type'] ?? null,
                    'item_category' => $validated['item_category'] ?? null,
                    'item_name' => $validated['item_name'] ?? null,
                    'density' => $validated['density'] ?? null,
                    'density_prefix' => $validated['density_prefix'] ?? null,
                    'production_type' => $validated['production_type'] ?? null,
                    'smith_name' => $validated['smith_name'] ?? null,
                    'every_long_string_ring' => $validated['every_long_string_ring'] ?? null,
                    'total_gram' => $validated['original_gram'] ?? null,
                ]);
            }

            $active = $this->orgQuery()->where('item_code', $code)->lockForUpdate()->get()
                ->first(fn (PlatinumInventory $row) => (float) ($row->closing_qty ?? 0) > 0);
            if ($active) {
                throw ValidationException::withMessages([
                    'item_code' => ['This physical item already has active stock. Transfer it instead of purchasing it again.'],
                ]);
            }

            $maxSort = (int) $this->orgQuery()->max('sort_order');
            $payload = [
                ...$validated,
                'item_code' => $code,
                'opening_qty' => $validated['opening_qty'] ?? 0,
                'purchase_qty' => $purchaseQty,
                'transfer_in_qty' => null,
                'transfer_out_qty' => null,
                'out_of_date' => null,
                'out_qty' => null,
                'out_type' => null,
            ];
            // Keep Item Master in sync for adjustment lookups, but prefer purchase payload specs.
            $item->fill([
                'item_group' => $payload['item_group'] ?? $item->item_group,
                'item_type' => $payload['item_type'] ?? $item->item_type,
                'item_category' => $payload['item_category'] ?? $item->item_category,
                'item_name' => $payload['item_name'] ?? $item->item_name,
                'density' => $payload['density'] ?? $item->density,
                'density_prefix' => $payload['density_prefix'] ?? $item->density_prefix,
                'production_type' => $payload['production_type'] ?? $item->production_type,
                'smith_name' => $payload['smith_name'] ?? $item->smith_name,
                'every_long_string_ring' => $payload['every_long_string_ring'] ?? $item->every_long_string_ring,
                'total_gram' => $payload['original_gram'] ?? $item->total_gram,
            ])->save();

            $row = PlatinumInventory::create([
                ...$payload,
                'organization_id' => $orgId,
                'sort_order' => $validated['sort_order'] ?? ($maxSort + 10),
            ]);

            StockMovement::create([
                'organization_id' => $orgId,
                'inventory_id' => $row->id,
                'item_code' => $code,
                'branch' => $row->stock_branch ?: $row->internal_purchase,
                'branch_id' => $row->stock_branch_id ?: $row->branch_id,
                'movement_type' => 'purchase',
                'quantity' => $purchaseQty,
                'movement_date' => $row->register_date ?? now()->toDateString(),
            ]);

            return response()->json([
                'success' => true,
                'data' => $this->enrich($row->fresh()),
                'message' => 'Item registered and purchased',
            ], 201);
        });
    }

    /** Transfer one physical item: destination branch gets purchase qty 1; source closing becomes 0. */
    public function transfer(Request $request, string $id)
    {
        $data = $request->validate([
            'destination_branch_id' => ['nullable', 'string', 'max:64'],
            'destination_branch' => ['required_without:destination_branch_id', 'nullable', 'string', 'max:120'],
            'movement_date' => ['nullable', 'date'],
            'reference_no' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $orgId = $this->context->organizationId();
        $source = $this->orgQuery()->findOrFail($id);
        \App\Modules\FaSr\Support\StaffStockBranch::abortUnlessInventoryAllowed(
            $source,
            \App\Modules\FaSr\Support\StaffStockBranch::lockedId($request),
            $orgId,
        );

        $destBranch = $this->resolveBranch($orgId, $data['destination_branch_id'] ?? null, $data['destination_branch'] ?? null);
        if (! $destBranch) {
            throw ValidationException::withMessages(['destination_branch' => ['Branch not found or the name is shared by multiple branches — select it from the list.']]);
        }
        $destination = $destBranch->name;

        // Compare against current stock location (not original purchase branch).
        $sourceStockId = $source->stock_branch_id ?: $source->branch_id;
        $sourceStockName = trim((string) ($source->stock_branch ?: $source->internal_purchase));
        $sameBranch = $sourceStockId
            ? $sourceStockId === $destBranch->id
            : strcasecmp($sourceStockName, $destBranch->name) === 0;
        if ($sameBranch) {
            throw ValidationException::withMessages(['destination_branch' => ['Choose a different destination branch.']]);
        }
        if ((float) ($source->closing_qty ?? 0) < 1) {
            throw ValidationException::withMessages(['item_code' => ['Only in-stock physical items can be transferred.']]);
        }

        return DB::transaction(function () use ($source, $destination, $destBranch, $data, $orgId, $sourceStockId, $sourceStockName) {
            $source = $this->orgQuery()->whereKey($source->id)->lockForUpdate()->firstOrFail();
            if ((float) ($source->closing_qty ?? 0) < 1) {
                throw ValidationException::withMessages(['item_code' => ['Only in-stock physical items can be transferred.']]);
            }

            $date = $data['movement_date'] ?? now()->toDateString();
            $group = (string) Str::uuid();
            $fromStock = $sourceStockName !== '' ? $sourceStockName : (string) $source->internal_purchase;
            $fromStockId = $sourceStockId ?: $source->branch_id;

            // Source stock: purchase 1 − out 1 = closing 0 (same shape as a sold row).
            // Mark as transferred so stock-view / row tint can surface these leftovers.
            $source->opening_qty = 0;
            $source->purchase_qty = 1;
            $source->transfer_in_qty = null;
            $source->transfer_out_qty = null;
            $source->out_of_date = $date;
            $source->out_qty = 1;
            $source->out_type = 'Transferred';
            $source->save();

            $maxSort = (int) $this->orgQuery()->max('sort_order');
            $attrs = $source->only([
                'item_code', 'item_group', 'item_type', 'item_type_id',
                'item_category', 'item_category_id', 'item_name',
                'density', 'density_id', 'density_prefix',
                'production_type', 'production_type_id',
                'smith_name', 'smith_id', 'colour_type', 'colour_type_id',
                'every_long_string_ring', 'original_gram', 'adjustment_gram', 'gram_price',
            ]);
            // Ready-to-sale (original + adjustment) becomes the destination's
            // original weight; adjustments stay scoped to the source row.
            $readyToSaleGram = $source->ready_to_sale_gram;
            // Internal Purchase records where this hop arrived from (the source's
            // current stock location); Stock Branch becomes the destination.
            $target = PlatinumInventory::create([
                ...$attrs,
                'organization_id' => $orgId,
                'original_gram' => $readyToSaleGram,
                'adjustment_gram' => null,
                'sort_order' => $maxSort + 10,
                'register_date' => $date,
                'goldsmith_date' => $source->goldsmith_date,
                'internal_purchase' => $fromStock,
                'branch_id' => $fromStockId,
                'stock_branch' => $destination,
                'stock_branch_id' => $destBranch->id,
                'opening_qty' => 0,
                'purchase_qty' => 1,
                'transfer_in_qty' => null,
                'transfer_out_qty' => null,
                'out_of_date' => null,
                'out_qty' => null,
                'out_type' => null,
            ]);

            foreach ([
                ['inventory_id' => $source->id, 'branch' => $fromStock, 'branch_id' => $fromStockId, 'movement_type' => 'transfer_out'],
                ['inventory_id' => $target->id, 'branch' => $destination, 'branch_id' => $destBranch->id, 'movement_type' => 'transfer_in'],
            ] as $movement) {
                StockMovement::create([
                    ...$movement,
                    'organization_id' => $orgId,
                    'item_code' => $source->item_code,
                    'quantity' => 1,
                    'transfer_group' => $group,
                    'movement_date' => $date,
                    'reference_no' => $data['reference_no'] ?? null,
                    'notes' => $data['notes'] ?? null,
                    'meta' => $movement['movement_type'] === 'transfer_out'
                        ? ['destination_branch' => $destination]
                        : ['source_branch' => $fromStock],
                ]);
            }

            return response()->json([
                'success' => true,
                'data' => [
                    'source' => $this->enrich($source->fresh()),
                    'target' => $this->enrich($target->fresh()),
                    'transfer_group' => $group,
                ],
                'message' => 'Item transferred',
            ]);
        });
    }

    /** Mark one in-stock physical item as sold/out and keep the movement in history. */
    public function sell(Request $request, string $id)
    {
        $data = $request->validate([
            'movement_date' => ['nullable', 'date'],
            'out_type' => ['nullable', 'string', 'max:120'],
            'reference_no' => ['nullable', 'string', 'max:120'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);
        $orgId = $this->context->organizationId();
        $row = $this->orgQuery()->findOrFail($id);
        \App\Modules\FaSr\Support\StaffStockBranch::abortUnlessInventoryAllowed(
            $row,
            \App\Modules\FaSr\Support\StaffStockBranch::lockedId($request),
            $orgId,
        );
        $rowId = $row->id;

        return DB::transaction(function () use ($rowId, $data, $orgId) {
            $row = $this->orgQuery()->whereKey($rowId)->lockForUpdate()->firstOrFail();
            if ((float) ($row->closing_qty ?? 0) < 1) {
                throw ValidationException::withMessages(['item_code' => ['Only in-stock physical items can be marked as sold/out.']]);
            }

            $date = $data['movement_date'] ?? now()->toDateString();
            $outType = trim((string) ($data['out_type'] ?? '')) ?: 'Sale';
            $row->out_qty = (float) ($row->out_qty ?? 0) + 1;
            $row->out_of_date = $date;
            $row->out_type = $outType;
            $row->save();

            StockMovement::create([
                'organization_id' => $orgId,
                'inventory_id' => $row->id,
                'item_code' => $row->item_code,
                'branch' => $row->stock_branch ?: $row->internal_purchase,
                'branch_id' => $row->stock_branch_id ?: $row->branch_id,
                'movement_type' => 'sale',
                'quantity' => 1,
                'movement_date' => $date,
                'reference_no' => $data['reference_no'] ?? null,
                'notes' => $data['notes'] ?? null,
                'meta' => ['out_type' => $outType],
            ]);

            return response()->json([
                'success' => true,
                'data' => $this->enrich($row->fresh()),
                'message' => 'Item marked as sold/out',
            ]);
        });
    }

    public function movements(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $data = StockMovement::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('item_code', $row->item_code)
            ->orderBy('movement_date')
            ->orderBy('created_at')
            ->get();

        return response()->json(['success' => true, 'data' => $data]);
    }

    public function template(): StreamedResponse
    {
        // Full table layout (same as export). Computed columns carry live
        // Excel formulas mirroring the model: P=N+O, R=Q*N, Z=U+V-X, AA=Z*P.
        return $this->streamSheet('Platinum Inventory Template.xlsx', [
            self::EXPORT_HEADERS,
            [
                '2026-12-05',
                '2026-12-05',
                'PLT-1001',
                'Platinum',
                'Jewellery',
                'လက်စွပ်',
                'Platinum ring 950',
                'Pure Platinum',
                'Pt',
                'Internal - Return',
                'U Tun Tun Win',
                'All White',
                '',
                5.5,
                '',
                '=N2+O2',
                3500,
                '=Q2*N2',
                'ဆိုင်အမှတ်-၁',
                'ဆိုင်အမှတ်-၁',
                '',
                1,
                '',
                '',
                '',
                '=U2+V2-X2',
                '=Z2*P2',
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $rows = $this->filteredQuery($request)->get();
        $adjustments = $this->latestAdjustmentsForRows($rows);

        $stockView = $this->stockViewMode($request);
        $transferredIds = $this->transferredInventoryIds(
            $rows->pluck('id')->all(),
            in_array($stockView, ['all', 'transferred', 'sold_out'], true),
        );
        $data = [self::EXPORT_HEADERS];
        foreach ($rows as $row) {
            $code = trim((string) ($row->item_code ?? ''));
            $enriched = $row->withAdjustment($adjustments[(string) $row->id] ?? null);
            if (! $this->visibleInStockView($enriched, $stockView, $transferredIds)) {
                continue;
            }
            $data[] = [
                optional($enriched->register_date)?->format('Y-m-d'),
                optional($enriched->goldsmith_date)?->format('Y-m-d'),
                $enriched->item_code,
                $enriched->item_group,
                $enriched->item_type,
                $enriched->item_category,
                $enriched->item_name,
                $enriched->density,
                $enriched->density_prefix,
                $enriched->production_type,
                $enriched->smith_name,
                $enriched->colour_type,
                $enriched->every_long_string_ring,
                $enriched->original_gram,
                $enriched->adjustment_gram,
                $enriched->ready_to_sale_gram,
                $enriched->gram_price,
                $enriched->purchase_amount,
                $enriched->internal_purchase,
                $enriched->stock_branch ?: $enriched->internal_purchase,
                $enriched->opening_qty,
                $enriched->purchase_qty,
                optional($enriched->out_of_date)?->format('Y-m-d'),
                $enriched->out_qty,
                $enriched->out_type,
                $enriched->closing_qty,
                $enriched->closing_gram,
            ];
        }

        return $this->streamSheet("Platinum Inventory.{$format}", $data, $format);
    }

    public function import(Request $request)
    {
        return $this->processImport($request, false);
    }

    public function preflightImport(Request $request)
    {
        return $this->processImport($request, true);
    }

    private function processImport(Request $request, bool $preflight)
    {
        $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:10240'],
        ]);

        $rows = InventorySheetReader::activeRows($request->file('file')->getRealPath());

        $headerProbe = trim((string) ($rows[0][15] ?? ''));
        $exportLayout = strcasecmp($headerProbe, 'Ready to Sale Gram') === 0;
        $importLayout = strcasecmp($headerProbe, '1 Gram Price') === 0;
        if (! $exportLayout && ! $importLayout) {
            return response()->json([
                'success' => false,
                'message' => 'Unrecognized column layout. Expected the platinum inventory export format or the import template.',
                'data' => [
                    'expected' => self::EXPORT_HEADERS,
                    'export_headers' => self::EXPORT_HEADERS,
                ],
            ], 422);
        }

        $orgId = $this->context->organizationId();
        $catalog = app(InventoryMasterData::class);
        $resolutions = $catalog->parseResolutions($request->input('resolutions'));
        $unknownGroups = [];
        $errors = [];
        $imported = 0;
        $maxSort = (int) $this->orgQuery()->max('sort_order');

        if (! $preflight) {
            DB::beginTransaction();
        }

        try {
        foreach ($rows as $i => $row) {
            $first = trim((string) ($row[0] ?? ''));
            $code = trim((string) ($row[2] ?? ''));

            // Skip header (Register Date | Item Code position varies if export file re-imported)
            if ($i === 0 && (
                strcasecmp($first, 'Register Date') === 0
                || strcasecmp($code, 'Item Code') === 0
            )) {
                continue;
            }

            if ($code === '' || mb_strlen($code) > 120) {
                continue;
            }
            $rowNumber = $i + 1;

            $attrs = [
                'register_date' => $this->nullableDate($row[0] ?? null),
                'goldsmith_date' => $this->nullableDate($row[1] ?? null),
                'item_code' => $code,
                'item_group' => $this->nullableStr($row[3] ?? null, 120),
                'item_type' => $this->nullableStr($row[4] ?? null, 120),
                'item_category' => $this->nullableStr($row[5] ?? null, 120),
                'item_name' => $this->nullableStr($row[6] ?? null, 255),
                'density' => $this->nullableStr($row[7] ?? null, 120),
                'density_prefix' => $this->nullableStr($row[8] ?? null, 40),
                'production_type' => $this->nullableStr($row[9] ?? null, 120),
                'smith_name' => $this->nullableStr($row[10] ?? null, 120),
                'colour_type' => $this->nullableStr($row[11] ?? null, 120),
                'every_long_string_ring' => $this->nullableStr($row[12] ?? null, 120),
                'original_gram' => $this->nullableNum($row[13] ?? null),
                'adjustment_gram' => $this->nullableNum($row[14] ?? null),
            ];

            // Template: [15]=1 Gram Price, [16]=Internal Purchase [, Stock Branch], Opening…
            // Export:   [15]=Ready to Sale Gram(computed), [16]=1 Gram Price, [17]=Purchase Amount(computed),
            //           [18]=Internal Purchase [, Stock Branch], Opening…
            $stockHeaderIndex = $exportLayout ? 19 : 17;
            $hasStockBranchCol = strcasecmp(trim((string) ($rows[0][$stockHeaderIndex] ?? '')), 'Stock Branch') === 0;
            $stockOffset = $hasStockBranchCol ? 1 : 0;

            if ($exportLayout) {
                $attrs['gram_price'] = $this->nullableNum($row[16] ?? null);
                $attrs['internal_purchase'] = $this->nullableStr($row[18] ?? null, 120);
                if ($hasStockBranchCol) {
                    $attrs['stock_branch'] = $this->nullableStr($row[19] ?? null, 120);
                }
                $base = 19 + $stockOffset;
            } else {
                $attrs['gram_price'] = $this->nullableNum($row[15] ?? null);
                $attrs['internal_purchase'] = $this->nullableStr($row[16] ?? null, 120);
                if ($hasStockBranchCol) {
                    $attrs['stock_branch'] = $this->nullableStr($row[17] ?? null, 120);
                }
                $base = 17 + $stockOffset;
            }

            $attrs['opening_qty'] = $this->nullableNum($row[$base] ?? null);
            $attrs['purchase_qty'] = $this->nullableNum($row[$base + 1] ?? null);
            $attrs['out_of_date'] = $this->nullableDate($row[$base + 2] ?? null);
            $attrs['out_qty'] = $this->nullableNum($row[$base + 3] ?? null);
            $attrs['out_type'] = $this->nullableStr($row[$base + 4] ?? null, 120);
            $attrs['transfer_in_qty'] = null;
            $attrs['transfer_out_qty'] = null;

            // Link to a branch UUID only when the name is unambiguous in this org.
            try {
                $attrs = $this->syncBranchFields($orgId, $attrs);
                $attrs = $this->syncStockBranchFields($orgId, $attrs, true);
            } catch (ValidationException $exception) {
                foreach ($exception->errors() as $field => $messages) {
                    $errors["rows.{$rowNumber}.{$field}"] = $messages;
                }
                continue;
            }

            $catalog->collectUnknowns(
                $unknownGroups,
                $catalog->unknownValues($orgId, 'platinum', $attrs),
                $rowNumber,
            );
            if ($preflight) {
                continue;
            }
            try {
                $attrs = $catalog->canonicalize($orgId, 'platinum', $attrs, $resolutions);
            } catch (ValidationException $exception) {
                foreach ($exception->errors() as $field => $messages) {
                    $errors["rows.{$rowNumber}.{$field}"] = $messages;
                }
                continue;
            }

            $itemMaster = ItemMaster::firstOrNew([
                'organization_id' => $orgId,
                'item_code' => $code,
            ]);
            if (! $itemMaster->exists) {
                $itemMaster->fill([
                    'item_group' => $attrs['item_group'] ?? null,
                    'item_type' => $attrs['item_type'] ?? null,
                    'item_category' => $attrs['item_category'] ?? null,
                    'item_name' => $attrs['item_name'] ?? null,
                    'density' => $attrs['density'] ?? null,
                    'density_prefix' => $attrs['density_prefix'] ?? null,
                    'production_type' => $attrs['production_type'] ?? null,
                    'smith_name' => $attrs['smith_name'] ?? null,
                    'every_long_string_ring' => $attrs['every_long_string_ring'] ?? null,
                    'total_gram' => $attrs['original_gram'] ?? null,
                ]);
                $itemMaster->save();
            }

            $branch = $attrs['internal_purchase'] ?? '';
            $item = PlatinumInventory::firstOrNew([
                'organization_id' => $orgId,
                'item_code' => $code,
                'internal_purchase' => $branch === '' ? null : $branch,
            ]);
            $wasNew = ! $item->exists;
            if ($wasNew) {
                $maxSort += 10;
                $item->sort_order = $maxSort;
            }
            $item->fill($attrs);
            $item->save();
            $this->syncImportedAdjustment($orgId, $item, $attrs);
            if ($wasNew) {
                $imported++;
            }
        }

        if ($preflight) {
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }

            return response()->json([
                'success' => true,
                'data' => [
                    'preflight' => true,
                    'unknown_values' => $catalog->formatUnknownGroups($orgId, 'platinum', $unknownGroups),
                ],
            ]);
        }
        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
        DB::commit();
        } catch (\Throwable $exception) {
            if (! $preflight && DB::transactionLevel() > 0) {
                DB::rollBack();
            }
            throw $exception;
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} platinum inventory row(s)",
        ]);
    }

    /**
     * Rows imported with an Adjustment weight also surface in Adjustment for Platinum
     * as a marker remark record (Finish = Original + Adjustment). Re-importing
     * keeps it in sync; a cleared/zero adjustment removes it.
     */
    private function syncImportedAdjustment(string $orgId, PlatinumInventory $item, array $attrs): void
    {
        if (! array_key_exists('adjustment_gram', $attrs)) {
            return;
        }

        $query = PlatinumAdjustment::query()
            ->where('organization_id', $orgId)
            ->where('inventory_id', $item->id)
            ->where('remark', self::IMPORTED_ADJUSTMENT_REMARK);

        $adjGram = $attrs['adjustment_gram'];
        if ($adjGram === null || abs((float) $adjGram) < 1e-9) {
            $query->delete();
            return;
        }

        $adjustment = $query->first();
        if ($adjustment === null) {
            $adjustment = new PlatinumAdjustment();
            $adjustment->sort_order = ((int) PlatinumAdjustment::query()
                ->where('organization_id', $orgId)
                ->max('sort_order')) + 10;
        }

        $adjustment->fill([
            'organization_id' => $orgId,
            'adjustment_date' => $item->goldsmith_date ?? $item->register_date ?? now()->toDateString(),
            'item_code' => $item->item_code,
            'inventory_id' => $item->id,
            'item_category' => $item->item_category,
            'original_gram' => $item->original_gram,
            'finish_gram' => (float) ($item->original_gram ?? 0) + (float) $adjGram,
            'remark' => self::IMPORTED_ADJUSTMENT_REMARK,
        ]);
        $adjustment->save();
    }

    private function orgQuery()
    {
        return PlatinumInventory::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('sort_order')
            ->orderBy('created_at');
    }

    private function filteredQuery(Request $request)
    {
        $query = $this->orgQuery();

        // Comma-separated row ids (bulk "Export Selected").
        if ($request->filled('ids')) {
            $ids = array_values(array_filter(array_map(
                fn ($id) => trim((string) $id),
                explode(',', (string) $request->query('ids')),
            )));
            if ($ids !== []) {
                $query->whereIn('id', $ids);
            }
        }

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('item_code', 'like', "%{$search}%")
                    ->orWhere('item_name', 'like', "%{$search}%")
                    ->orWhere('item_category', 'like', "%{$search}%")
                    ->orWhere('item_group', 'like', "%{$search}%")
                    ->orWhere('smith_name', 'like', "%{$search}%")
                    ->orWhere('internal_purchase', 'like', "%{$search}%")
                    ->orWhere('stock_branch', 'like', "%{$search}%")
                    ->orWhere('out_type', 'like', "%{$search}%");
            });
        }

        // Branch filter = current physical location only (exact stock_branch).
        // Staff accounts are always locked to their assigned stock branch.
        $locked = \App\Modules\FaSr\Support\StaffStockBranch::lockedId($request);
        if ($locked) {
            \App\Modules\FaSr\Support\StaffStockBranch::scopeInventoryQuery(
                $query,
                $locked,
                $this->context->organizationId(),
            );
        } elseif ($request->filled('branch')) {
            $branch = trim((string) $request->query('branch'));
            $query->where('stock_branch', $branch);
        } elseif ($request->filled('branch_id')) {
            $branchId = trim((string) $request->query('branch_id'));
            $branchRow = Branch::query()
                ->where('organization_id', $this->context->organizationId())
                ->where('id', $branchId)
                ->first(['id', 'name', 'mtl_shop_no']);
            $exactNames = [];
            if ($branchRow) {
                foreach ([$branchRow->name, $branchRow->mtl_shop_no] as $label) {
                    $label = trim((string) ($label ?? ''));
                    if ($label !== '' && ! in_array($label, $exactNames, true)) {
                        $exactNames[] = $label;
                    }
                }
            }
            $query->where(function ($q) use ($branchId, $exactNames) {
                $q->where('stock_branch_id', $branchId);
                if ($exactNames !== []) {
                    $q->orWhere(function ($legacy) use ($exactNames) {
                        $legacy->whereNull('stock_branch_id')
                            ->whereIn('stock_branch', $exactNames);
                    });
                }
            });
        }

        if ($this->stockViewMode($request) === 'deleted') {
            abort_unless(
                $this->canManageDeleted($request),
                403,
                'You do not have permission to view deleted rows'
            );
            $query->onlyTrashed();
        }

        return $query;
    }

    /** Resolve a branch by UUID first, then by exact unique name within the org. */
    private function resolveBranch(string $orgId, ?string $branchId, ?string $name): ?Branch
    {
        $branchId = trim((string) ($branchId ?? ''));
        if ($branchId !== '') {
            $branch = Branch::query()
                ->where('organization_id', $orgId)
                ->where('id', $branchId)
                ->first();
            if (! $branch) {
                throw ValidationException::withMessages(['branch_id' => ['Selected branch does not exist.']]);
            }

            return $branch;
        }

        $name = trim((string) ($name ?? ''));
        if ($name === '') {
            return null;
        }
        $matches = Branch::query()
            ->where('organization_id', $orgId)
            ->where('name', $name)
            ->get();

        // A shared name (ဆိုင်အမှတ်-၇ × 2) is ambiguous — never guess.
        return $matches->count() === 1 ? $matches->first() : null;
    }

    /** branch_id is authoritative; internal_purchase mirrors the canonical name (purchase origin). */
    private function syncBranchFields(string $orgId, array $attrs): array
    {
        $branch = $this->resolveBranch($orgId, $attrs['branch_id'] ?? null, $attrs['internal_purchase'] ?? null);
        if ($branch) {
            $attrs['branch_id'] = $branch->id;
            $attrs['internal_purchase'] = $branch->name;
        }

        return $attrs;
    }

    /**
     * stock_branch_id is the current location. When $defaultFromPurchase is true and stock is unset,
     * copy the purchase branch (new purchases / imports).
     */
    private function syncStockBranchFields(string $orgId, array $attrs, bool $defaultFromPurchase = false): array
    {
        $hasStockHint = trim((string) ($attrs['stock_branch_id'] ?? '')) !== ''
            || trim((string) ($attrs['stock_branch'] ?? '')) !== '';

        if ($hasStockHint) {
            $branch = $this->resolveBranch($orgId, $attrs['stock_branch_id'] ?? null, $attrs['stock_branch'] ?? null);
            if ($branch) {
                $attrs['stock_branch_id'] = $branch->id;
                $attrs['stock_branch'] = $branch->name;
            }

            return $attrs;
        }

        if ($defaultFromPurchase) {
            $attrs['stock_branch_id'] = $attrs['branch_id'] ?? null;
            $attrs['stock_branch'] = $attrs['internal_purchase'] ?? null;
        }

        return $attrs;
    }

    /** all | in_stock | sold_out | transferred */
    private function stockViewMode(Request $request): string
    {
        $mode = strtolower(trim((string) $request->query('stock_view', '')));
        if (in_array($mode, ['all', 'in_stock', 'sold_out', 'transferred', 'deleted'], true)) {
            return $mode;
        }

        // Legacy query flags mapped to All.
        if (filter_var($request->query('include_sold', false), FILTER_VALIDATE_BOOLEAN)
            || filter_var($request->query('include_zero', false), FILTER_VALIDATE_BOOLEAN)) {
            return 'all';
        }

        return 'in_stock';
    }

    /**
     * Inventory ids that appear in transfer history (have a transfer_out movement).
     *
     * @param  list<string>  $ids
     * @return array<string, bool>
     */
    private function transferredInventoryIds(array $ids, bool $needed): array
    {
        if (! $needed) {
            return [];
        }
        $ids = array_values(array_unique(array_filter(array_map('strval', $ids))));
        if ($ids === []) {
            return [];
        }

        return StockMovement::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('movement_type', 'transfer_out')
            ->whereIn('inventory_id', $ids)
            ->distinct()
            ->pluck('inventory_id')
            ->mapWithKeys(fn ($id) => [(string) $id => true])
            ->all();
    }

    /**
     * "Transferred" = the item physically sits at a branch other than its purchase
     * branch (stock_branch !== internal_purchase) with closing qty > 0 — i.e. the
     * live destination row. Zero-closing origin rows are sold when out_qty > 0,
     * or transferred-out leftovers when they hold a transfer_out movement.
     *
     * @param  array<string, bool>  $transferredIds
     */
    private function visibleInStockView(PlatinumInventory $row, string $mode, array $transferredIds = []): bool
    {
        $inStock = $row->closing_qty === null || (float) $row->closing_qty > 0;

        // Branch moved: prefer UUID comparison, fall back to stored names.
        $purchaseId = (string) ($row->branch_id ?? '');
        $stockId = (string) ($row->stock_branch_id ?? '');
        $moved = $stockId !== $purchaseId;
        if (! $moved) {
            $purchaseName = trim((string) ($row->internal_purchase ?? ''));
            $stockName = trim((string) ($row->stock_branch ?? ''));
            $moved = $purchaseName !== '' && $stockName !== '' && $purchaseName !== $stockName;
        }

        $transferred = $inStock && $moved;
        $transferredOut = ! $inStock && ($transferredIds[(string) $row->id] ?? false);
        $soldOut = ! $inStock && ! $transferredOut && (float) ($row->out_qty ?? 0) > 0;

        return match ($mode) {
            'sold_out' => $soldOut,
            'transferred' => $transferred,
            'deleted' => true,
            'all' => $inStock || $soldOut || $transferredOut,
            default => $inStock,
        };
    }

    private function enrich(PlatinumInventory $row): PlatinumInventory
    {
        $adjustment = $this->latestAdjustmentsForRows([$row])[(string) $row->id] ?? null;

        return $row->withAdjustment($adjustment);
    }

    /**
     * Latest adjustment per inventory row. Row-bound records
     * (inventory_id set) take precedence; code-level records
     * (inventory_id null) act as the shared fallback.
     *
     * @param  iterable<int, PlatinumInventory>  $rows
     * @return array<string, PlatinumAdjustment> keyed by inventory row id
     */
    private function latestAdjustmentsForRows(iterable $rows): array
    {
        $byId = [];
        $codes = [];
        foreach ($rows as $row) {
            $byId[(string) $row->id] = $row;
            $code = trim((string) ($row->item_code ?? ''));
            if ($code !== '') {
                $codes[$code] = true;
            }
        }
        if ($byId === [] || $codes === []) {
            return [];
        }

        $adjustments = PlatinumAdjustment::query()
            ->where('organization_id', $this->context->organizationId())
            ->whereIn('item_code', array_keys($codes))
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->get();

        $byRow = [];
        foreach ($adjustments as $adj) {
            if ($adj->inventory_id !== null) {
                $byRow[(string) $adj->inventory_id] ??= $adj;
            }
        }

        $latest = [];
        foreach ($byId as $id => $row) {
            if (isset($byRow[$id])) {
                $latest[$id] = $byRow[$id];
            }
        }

        return $latest;
    }

    /**
     * Latest adjustment for a code regardless of row binding — used as the
     * baseline suggestion by the new-row lookup where no inventory row
     * exists yet.
     */
    private function latestAdjustmentForCode(string $code): ?PlatinumAdjustment
    {
        $code = trim($code);
        if ($code === '') {
            return null;
        }

        return PlatinumAdjustment::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('item_code', $code)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->first();
    }

    private function validatePayload(Request $request): array
    {
        $validated = $request->validate([
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:999999'],
            'register_date' => ['nullable', 'date'],
            'goldsmith_date' => ['nullable', 'date'],
            'item_code' => ['nullable', 'string', 'max:120'],
            'item_group' => ['nullable', 'string', 'max:120'],
            'item_type' => ['nullable', 'string', 'max:120'],
            'item_category' => ['nullable', 'string', 'max:120'],
            'item_name' => ['nullable', 'string', 'max:255'],
            'density' => ['nullable', 'string', 'max:120'],
            'density_prefix' => ['nullable', 'string', 'max:40'],
            'production_type' => ['nullable', 'string', 'max:120'],
            'smith_name' => ['nullable', 'string', 'max:120'],
            'colour_type' => ['nullable', 'string', 'max:120'],
            'every_long_string_ring' => ['nullable', 'string', 'max:120'],
            'original_gram' => ['nullable', 'numeric'],
            'adjustment_gram' => ['nullable', 'numeric'],
            'gram_price' => ['nullable', 'numeric'],
            'internal_purchase' => ['nullable', 'string', 'max:120'],
            'branch_id' => ['nullable', 'string', 'max:64'],
            'stock_branch' => ['nullable', 'string', 'max:120'],
            'stock_branch_id' => ['nullable', 'string', 'max:64'],
            'opening_qty' => ['nullable', 'numeric'],
            'purchase_qty' => ['nullable', 'numeric'],
            'transfer_in_qty' => ['nullable', 'numeric'],
            'transfer_out_qty' => ['nullable', 'numeric'],
            'out_of_date' => ['nullable', 'date'],
            'out_qty' => ['nullable', 'numeric'],
            'out_type' => ['nullable', 'string', 'max:120'],
        ]);

        foreach ([
            'item_code',
            'item_group',
            'item_type',
            'item_category',
            'item_name',
            'density',
            'density_prefix',
            'production_type',
            'smith_name',
            'colour_type',
            'every_long_string_ring',
            'internal_purchase',
            'stock_branch',
            'out_type',
        ] as $key) {
            if (array_key_exists($key, $validated)) {
                $v = trim((string) ($validated[$key] ?? ''));
                $validated[$key] = $v === '' ? null : $v;
            }
        }

        foreach (['branch_id', 'stock_branch_id'] as $key) {
            if (array_key_exists($key, $validated)) {
                $v = trim((string) ($validated[$key] ?? ''));
                $validated[$key] = $v === '' ? null : $v;
            }
        }

        return $validated;
    }

    private function sameMovementValue(mixed $current, mixed $incoming): bool
    {
        if ($current instanceof CarbonInterface) {
            $current = $current->format('Y-m-d');
        }
        if (is_numeric($current) || is_numeric($incoming)) {
            if ($current === null || $incoming === null || $current === '' || $incoming === '') {
                return false;
            }

            return abs((float) $current - (float) $incoming) < 0.00001;
        }

        return trim((string) ($current ?? '')) === trim((string) ($incoming ?? ''));
    }

    private function nullableStr(mixed $raw, int $max): ?string
    {
        $v = trim((string) ($raw ?? ''));
        if ($v === '') {
            return null;
        }

        return mb_substr($v, 0, $max);
    }

    private function nullableNum(mixed $raw): ?float
    {
        if ($raw === null || $raw === '') {
            return null;
        }
        if (is_string($raw)) {
            $raw = str_replace(',', '', trim($raw));
            if ($raw === '') {
                return null;
            }
        }
        if (! is_numeric($raw)) {
            return null;
        }

        return (float) $raw;
    }

    private function nullableDate(mixed $raw): ?string
    {
        if ($raw === null || $raw === '') {
            return null;
        }
        if (is_numeric($raw)) {
            try {
                return ExcelDate::excelToDateTimeObject((float) $raw)->format('Y-m-d');
            } catch (\Throwable) {
                return null;
            }
        }

        $v = trim((string) $raw);
        if ($v === '') {
            return null;
        }

        $ts = strtotime($v);
        if ($ts === false) {
            return null;
        }

        return date('Y-m-d', $ts);
    }

    /** @param  list<list<mixed>>  $rows */
    private function streamSheet(string $filename, array $rows, string $format = 'xlsx'): StreamedResponse
    {
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        foreach ($rows as $r => $cols) {
            foreach ($cols as $c => $value) {
                $sheet->setCellValue([$c + 1, $r + 1], $value);
            }
        }
        $writer = $format === 'csv' ? new CsvWriter($spreadsheet) : new XlsxWriter($spreadsheet);

        return response()->streamDownload(function () use ($writer) {
            $writer->save('php://output');
        }, $filename, [
            'Content-Type' => $format === 'csv'
                ? 'text/csv'
                : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }
}
