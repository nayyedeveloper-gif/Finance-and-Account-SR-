<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Audit\Services\AuditService;
use App\Modules\Auth\Services\PermissionService;
use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\DiamondAdjustment;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\GiaPriceCard;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Models\StockMovement;
use App\Modules\FaSr\Support\DiamondInventoryStockScope;
use App\Modules\FaSr\Support\InventoryMasterData;
use App\Modules\FaSr\Support\InventorySheetReader;
use App\Modules\FaSr\Support\StaffEditWindow;
use App\Modules\FaSr\Support\StaffRecordAccess;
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

class DiamondInventoryController extends Controller
{
    private const IMPORTED_ADJUSTMENT_REMARK = 'Imported from Diamond Inventory';

    private const IMPORTED_GIA_REPORT = 'Imported from Diamond Inventory';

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
        'Every long string/ring',
        'Diamond Qty',
        'Gem Qty',
        'Diamond Carat',
        'Gem Carat',
        'Total Gram',
        'Original Price',
        'GIA Price',
        'Adjustment',
        'Ready to Sale Price',
        'Internal Purchase',
        'Stock Branch',
        'Opening Qty',
        'Purchase Qty',
        'Out Of Date',
        'Out Qty',
        'Out Type',
        'Closing Qty',
        'Closing Amount',
    ];

    public function __construct(private OrganizationContext $context, private PermissionService $permissions, private AuditService $audit) {}

    public function index(Request $request)
    {
        // All-branch lists serialize every live diamond row. PHP-FPM's 128M
        // limit is exhausted while Laravel reads model attributes for JSON.
        $this->allowLargeInventoryList();

        $stockView = $this->stockViewMode($request);
        $stockViewCounts = DiamondInventoryStockScope::counts(
            clone $this->filteredQuery($request, applyStockView: false),
            $this->context->organizationId(),
        );

        $listQuery = $this->filteredQuery($request);
        $perPage = (int) $request->query('per_page', 0);
        $pagination = null;

        if ($perPage > 0) {
            $perPage = min(500, max(25, $perPage));
            $page = max(1, (int) $request->query('page', 1));
            $paginator = $listQuery->paginate($perPage, ['*'], 'page', $page);
            $rows = $paginator->getCollection();
            $pagination = [
                'current_page' => $paginator->currentPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'last_page' => $paginator->lastPage(),
            ];
        } else {
            $rows = $listQuery->get();
        }

        $data = $this->serializeInventoryRows($rows, $stockView);

        return response()->json([
            'success' => true,
            'data' => $data,
            'meta' => array_filter([
                'stock_view_counts' => $stockViewCounts,
                'pagination' => $pagination,
            ]),
            'available_branches' => $this->availableBranches(),
        ]);
    }

    /**
     * Autofill from Item Master + live GIA Price SUMIFS for one Item Code.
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

        $giaSum = $this->giaPriceSums([$code])[$code] ?? null;
        $adjustment = $this->latestAdjustmentForCode($code);
        $values = (new DiamondInventory([
            'diamond_qty' => $item?->dia_qty,
            'gem_qty' => $item?->gems_qty,
            'diamond_carat' => $item?->diamond_carat,
            'gem_carat' => $item?->gems_carat,
            'total_gram' => $item?->total_gram,
        ]))->withAdjustment($adjustment);
        $adjustedValues = $values->only([
            'diamond_qty', 'gem_qty', 'diamond_carat', 'gem_carat', 'total_gram',
        ]);
        if ($adjustment?->finish_amount !== null) {
            $adjustedValues['adjustment'] = $values->adjustment;
        }

        if (! $item) {
            return response()->json([
                'success' => true,
                'data' => [
                    'item_code' => $code,
                    'found_in_item_master' => false,
                    'gia_price' => $giaSum,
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
                'original_price' => $item->original_price,
                'gia_price' => $giaSum,
            ],
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request);
        $validated = app(InventoryMasterData::class)->canonicalize($orgId, 'diamond', $validated);
        $validated = $this->syncBranchFields($orgId, $validated);
        $validated = $this->syncStockBranchFields($orgId, $validated, true);
        $row = DB::transaction(function () use ($validated, $orgId) {
            $maxSort = (int) $this->orgQuery()->max('sort_order');
            $row = DiamondInventory::create([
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
            'message' => 'Diamond inventory row created',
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
        $validated = app(InventoryMasterData::class)->canonicalize($orgId, 'diamond', $validated);
        $validated = $this->syncBranchFields($orgId, $validated);
        $validated = $this->syncStockBranchFields($orgId, $validated, false);
        DB::transaction(function () use ($row, $validated, $orgId): void {
            $row->update($validated);
            $this->syncImportedAdjustment($orgId, $row, $validated);
        });

        return response()->json([
            'success' => true,
            'data' => $this->enrich($row->fresh()),
            'message' => 'Diamond inventory row updated',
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
            'message' => 'Diamond inventory row deleted',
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
            'message' => 'Diamond inventory row restored',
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
            ->map(fn (DiamondInventory $row) => [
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
                    'fa_sr.diamond_inventory.bulk_delete',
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
                        'message' => sprintf('Bulk deleted %d Diamond inventory row(s) by %s', count($deleted), $user?->name ?? 'unknown user'),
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
     * The cascade-stamped code records go with it; movements stay (history).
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
            'message' => 'Diamond inventory row permanently deleted',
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
                    'fa_sr.diamond_inventory.bulk_permanent_delete',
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
                        'message' => sprintf('Permanently deleted %d Diamond inventory row(s) by %s', count($purged), $user?->name ?? 'unknown user'),
                        'deleted_count' => count($purged),
                    ],
                );
            }
        });

        return response()->json([
            'success' => true,
            'data' => ['deleted' => $purged],
            'message' => sprintf('Permanently deleted %d diamond inventory row(s)', count($purged)),
        ]);
    }

    /** Hard-delete the code-level records this row's delete cascade stamped. */
    private function purgeCodeRecords(DiamondInventory $row): void
    {
        $orgId = $this->context->organizationId();
        $code = trim((string) ($row->item_code ?? ''));
        $stamp = $row->deleted_at;
        if ($code === '' || $stamp === null) {
            return;
        }

        DiamondAdjustment::withTrashed()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->where('deleted_at', $stamp)
            ->forceDelete();

        $giaIds = GiaPrice::withTrashed()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->where('deleted_at', $stamp)
            ->pluck('id');
        if ($giaIds->isNotEmpty()) {
            GiaPriceCard::withTrashed()->whereIn('gia_price_id', $giaIds)->forceDelete();
            GiaPrice::withTrashed()->whereIn('id', $giaIds)->forceDelete();
        }
    }

    private function canManageDeleted(Request $request): bool
    {
        return StaffRecordAccess::canMutateModuleRequest($request, $this->permissions, 'diamond_stock');
    }

    /**
     * A row is deletable only as a freshly-created purchase mistake: exactly one
     * purchase movement, no transfers/sales, no linked adjustments or GIA records.
     *
     * @return array{extra_movements_count:int, adjustments_count:int, gia_cards_count:int, is_last_row_for_code:bool, deletable:bool}
     */
    private function deleteDependencies(DiamondInventory $row): array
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
            ? DiamondAdjustment::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->count()
            : 0;

        $gia = $code !== ''
            ? GiaPrice::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->count()
            : 0;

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
     * Adjustments and GIA prices are keyed by item_code — shared by every row of
     * that code. Once a delete leaves no live row for the code, those records
     * become orphans, so cascade a soft-delete stamped with this row's
     * deleted_at (restore() matches on it). Sibling rows sharing the code keep
     * everything; movements always stay (transfer-history audit trail).
     */
    private function cascadeCodeRecords(DiamondInventory $row): void
    {
        $orgId = $this->context->organizationId();
        $code = trim((string) ($row->item_code ?? ''));
        if ($code === '' || $this->orgQuery()->where('item_code', $code)->exists()) {
            return;
        }

        $stamp = ['deleted_at' => $row->deleted_at, 'deleted_by' => $row->deleted_by];

        DiamondAdjustment::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->update($stamp);

        $giaIds = GiaPrice::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->pluck('id');
        if ($giaIds->isNotEmpty()) {
            GiaPriceCard::query()->whereIn('gia_price_id', $giaIds)->update($stamp);
            GiaPrice::query()->whereIn('id', $giaIds)->update($stamp);
        }
    }

    /** Bring back the code-level records this row's delete cascade removed. */
    private function restoreCodeRecords(DiamondInventory $row, ?CarbonInterface $deletedAt): void
    {
        $orgId = $this->context->organizationId();
        $code = trim((string) ($row->item_code ?? ''));
        if ($code === '' || $deletedAt === null) {
            return;
        }

        $undo = ['deleted_at' => null, 'deleted_by' => null];

        DiamondAdjustment::withTrashed()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->where('deleted_at', $deletedAt)
            ->update($undo);

        $giaIds = GiaPrice::withTrashed()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->where('deleted_at', $deletedAt)
            ->pluck('id');
        if ($giaIds->isNotEmpty()) {
            GiaPriceCard::withTrashed()->whereIn('gia_price_id', $giaIds)->update($undo);
            GiaPrice::withTrashed()->whereIn('id', $giaIds)->update($undo);
        }
    }


    /**
     * Efficient Case-A entry: register the physical item once, then record purchase qty 1.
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
        $validated = app(InventoryMasterData::class)->canonicalize($orgId, 'diamond', $validated);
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
                    'dia_qty' => $validated['diamond_qty'] ?? null,
                    'gems_qty' => $validated['gem_qty'] ?? null,
                    'diamond_carat' => $validated['diamond_carat'] ?? null,
                    'gems_carat' => $validated['gem_carat'] ?? null,
                    'total_gram' => $validated['total_gram'] ?? null,
                    'original_price' => $validated['original_price'] ?? null,
                ]);
            }

            $active = $this->orgQuery()->where('item_code', $code)->lockForUpdate()->get()
                ->first(fn (DiamondInventory $row) => (float) ($row->closing_qty ?? 0) > 0);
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
            // Keep Item Master in sync for GIA/adjustment lookups, but prefer purchase payload specs.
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
                'dia_qty' => $payload['diamond_qty'] ?? $item->dia_qty,
                'gems_qty' => $payload['gem_qty'] ?? $item->gems_qty,
                'diamond_carat' => $payload['diamond_carat'] ?? $item->diamond_carat,
                'gems_carat' => $payload['gem_carat'] ?? $item->gems_carat,
                'total_gram' => $payload['total_gram'] ?? $item->total_gram,
                'original_price' => $payload['original_price'] ?? $item->original_price,
            ])->save();

            $row = DiamondInventory::create([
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
                'production_type', 'production_type_id', 'smith_name', 'smith_id',
                'every_long_string_ring', 'diamond_qty', 'gem_qty', 'diamond_carat',
                'gem_carat', 'total_gram',
            ]);
            // Ready-to-sale (original + adjustment) becomes the destination's
            // original price; adjustments stay scoped to the source row.
            $readyToSale = $source->adjustment !== null
                ? (float) ($source->original_price ?? 0) + (float) $source->adjustment
                : $source->original_price;
            // Internal Purchase records where this hop arrived from (the source's
            // current stock location); Stock Branch becomes the destination.
            $target = DiamondInventory::create([
                ...$attrs,
                'organization_id' => $orgId,
                'original_price' => $readyToSale,
                'adjustment' => null,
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
        // Excel formulas mirroring the model: U=R+S+T, AC=X+Y-AA, AD=AC*U.
        return $this->streamSheet('Diamond Inventory Template.xlsx', [
            self::EXPORT_HEADERS,
            [
                '2026-12-01',
                '2026-12-02',
                'MEE-10048262',
                'Diamond (GIA)',
                'Jewellery',
                'နားကပ်',
                'Sample item name',
                'လက်ဝတ်ရတနာ',
                '12',
                'Internal - Return',
                'U Tun Tun Win',
                '',
                1,
                '',
                0.03,
                '',
                0.88,
                969000,
                150000,
                '',
                '=R2+S2+T2',
                'ဆိုင်အမှတ်-၁',
                'ဆိုင်အမှတ်-၁',
                '',
                1,
                '',
                '',
                '',
                '=X2+Y2-AA2',
                '=AC2*U2',
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $this->allowLargeInventoryList();

        $rows = $this->filteredQuery($request)->get();
        $codes = $rows->pluck('item_code')->all();
        $giaSums = $this->giaPriceSums($codes);
        $masterOriginals = $this->masterOriginalPrices($codes);
        $adjustments = $this->latestAdjustmentsForRows($rows);

        $stockView = $this->stockViewMode($request);
        $transferredIds = $this->transferredInventoryIds(
            $rows->pluck('id')->all(),
            in_array($stockView, ['all', 'transferred', 'sold_out'], true),
        );
        $data = [self::EXPORT_HEADERS];
        foreach ($rows as $row) {
            $code = trim((string) ($row->item_code ?? ''));
            $this->fillMissingOriginalPrice($row, $masterOriginals);
            $enriched = $row->withAdjustment($adjustments[(string) $row->id] ?? null)
                ->withGiaPrice($code !== '' ? ($giaSums[$code] ?? null) : null);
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
                $enriched->every_long_string_ring,
                $enriched->diamond_qty,
                $enriched->gem_qty,
                $enriched->diamond_carat,
                $enriched->gem_carat,
                $enriched->total_gram,
                $enriched->original_price,
                $enriched->gia_price,
                $enriched->adjustment,
                $enriched->ready_to_sale_price,
                $enriched->internal_purchase,
                $enriched->stock_branch ?: $enriched->internal_purchase,
                $enriched->opening_qty,
                $enriched->purchase_qty,
                optional($enriched->out_of_date)?->format('Y-m-d'),
                $enriched->out_qty,
                $enriched->out_type,
                $enriched->closing_qty,
                $enriched->closing_amount,
            ];
        }

        return $this->streamSheet("Diamond Inventory.{$format}", $data, $format);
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

            // Support both import template (Item Code at col C) and export layout
            // Export: Item Code still at index 2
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
                'every_long_string_ring' => $this->nullableStr($row[11] ?? null, 120),
                'diamond_qty' => $this->nullableNum($row[12] ?? null),
                'gem_qty' => $this->nullableNum($row[13] ?? null),
                'diamond_carat' => $this->nullableNum($row[14] ?? null),
                'gem_carat' => $this->nullableNum($row[15] ?? null),
                'total_gram' => $this->nullableNum($row[16] ?? null),
                'original_price' => $this->nullableNum($row[17] ?? null),
            ];

            // Template: [18]=Adjustment, [19]=Internal Purchase [, Stock Branch], Opening…
            // Export:   [18]=GIA Price, [19]=Adjustment, [20]=Ready, [21]=Internal [, Stock], Opening…
            // Legacy files may still include Transfer In/Out — fold those into purchase/out.
            $headerProbe = trim((string) ($rows[0][18] ?? ''));
            $exportLayout = strcasecmp($headerProbe, 'GIA Price') === 0;
            $importedGia = null;
            $stockHeaderIndex = $exportLayout ? 22 : 20;
            $hasStockBranchCol = strcasecmp(trim((string) ($rows[0][$stockHeaderIndex] ?? '')), 'Stock Branch') === 0;
            $stockOffset = $hasStockBranchCol ? 1 : 0;
            $transferHeaderIndex = ($exportLayout ? 24 : 22) + $stockOffset;
            $hasTransferColumns = strcasecmp(trim((string) ($rows[0][$transferHeaderIndex] ?? '')), 'Transfer In') === 0;
            $transferIn = null;
            $transferOut = null;

            if ($exportLayout) {
                $importedGia = $this->nullableNum($row[18] ?? null);
                $attrs['adjustment'] = $this->nullableNum($row[19] ?? null);
                $attrs['internal_purchase'] = $this->nullableStr($row[21] ?? null, 120);
                if ($hasStockBranchCol) {
                    $attrs['stock_branch'] = $this->nullableStr($row[22] ?? null, 120);
                }
                $base = 22 + $stockOffset;
                $attrs['opening_qty'] = $this->nullableNum($row[$base] ?? null);
                $attrs['purchase_qty'] = $this->nullableNum($row[$base + 1] ?? null);
                if ($hasTransferColumns) {
                    $transferIn = $this->nullableNum($row[$base + 2] ?? null);
                    $transferOut = $this->nullableNum($row[$base + 3] ?? null);
                }
                $offset = $hasTransferColumns ? 2 : 0;
                $attrs['out_of_date'] = $this->nullableDate($row[$base + 2 + $offset] ?? null);
                $attrs['out_qty'] = $this->nullableNum($row[$base + 3 + $offset] ?? null);
                $attrs['out_type'] = $this->nullableStr($row[$base + 4 + $offset] ?? null, 120);
            } else {
                $attrs['adjustment'] = $this->nullableNum($row[18] ?? null);
                $attrs['internal_purchase'] = $this->nullableStr($row[19] ?? null, 120);
                if ($hasStockBranchCol) {
                    $attrs['stock_branch'] = $this->nullableStr($row[20] ?? null, 120);
                }
                $base = 20 + $stockOffset;
                $attrs['opening_qty'] = $this->nullableNum($row[$base] ?? null);
                $attrs['purchase_qty'] = $this->nullableNum($row[$base + 1] ?? null);
                if ($hasTransferColumns) {
                    $transferIn = $this->nullableNum($row[$base + 2] ?? null);
                    $transferOut = $this->nullableNum($row[$base + 3] ?? null);
                }
                $offset = $hasTransferColumns ? 2 : 0;
                $attrs['out_of_date'] = $this->nullableDate($row[$base + 2 + $offset] ?? null);
                $attrs['out_qty'] = $this->nullableNum($row[$base + 3 + $offset] ?? null);
                $attrs['out_type'] = $this->nullableStr($row[$base + 4 + $offset] ?? null, 120);
            }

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

            if ($transferIn !== null) {
                $attrs['purchase_qty'] = (float) ($attrs['purchase_qty'] ?? 0) + (float) $transferIn;
            }
            if ($transferOut !== null) {
                $attrs['out_qty'] = (float) ($attrs['out_qty'] ?? 0) + (float) $transferOut;
            }
            $attrs['transfer_in_qty'] = null;
            $attrs['transfer_out_qty'] = null;

            $catalog->collectUnknowns(
                $unknownGroups,
                $catalog->unknownValues($orgId, 'diamond', $attrs),
                $rowNumber,
            );
            if ($preflight) {
                continue;
            }
            try {
                $attrs = $catalog->canonicalize($orgId, 'diamond', $attrs, $resolutions);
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
                    'dia_qty' => $attrs['diamond_qty'] ?? null,
                    'gems_qty' => $attrs['gem_qty'] ?? null,
                    'diamond_carat' => $attrs['diamond_carat'] ?? null,
                    'gems_carat' => $attrs['gem_carat'] ?? null,
                    'total_gram' => $attrs['total_gram'] ?? null,
                    'original_price' => $attrs['original_price'] ?? null,
                ]);
                $itemMaster->save();
            }

            $branch = $attrs['internal_purchase'] ?? '';
            $item = DiamondInventory::firstOrNew([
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
            if ($exportLayout) {
                $this->syncImportedGiaPrice($orgId, $item, $importedGia);
            }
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
                    'unknown_values' => $catalog->formatUnknownGroups($orgId, 'diamond', $unknownGroups),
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
            'message' => "Imported {$imported} diamond inventory row(s)",
        ]);
    }

    /**
     * Rows imported/edited with an Adjustment amount also surface in Adjustment for
     * Diamond as a marker remark record (Finish Amount = Original Amount + Adjustment;
     * weight fields snapshot the row's current values). Re-importing keeps it in sync;
     * a cleared/zero adjustment removes it.
     */
    private function syncImportedAdjustment(string $orgId, DiamondInventory $item, array $attrs): void
    {
        if (! array_key_exists('adjustment', $attrs)) {
            return;
        }

        $query = DiamondAdjustment::query()
            ->where('organization_id', $orgId)
            ->where('inventory_id', $item->id)
            ->where('remark', self::IMPORTED_ADJUSTMENT_REMARK);

        $adjAmount = $attrs['adjustment'];
        if ($adjAmount === null || abs((float) $adjAmount) < 1e-9) {
            $query->delete();
            return;
        }

        $adjustment = $query->first();
        if ($adjustment === null) {
            $adjustment = new DiamondAdjustment();
            $adjustment->sort_order = ((int) DiamondAdjustment::query()
                ->where('organization_id', $orgId)
                ->max('sort_order')) + 10;
        }

        $originalAmount = $item->original_price;
        $adjustment->fill([
            'organization_id' => $orgId,
            'adjustment_date' => $item->goldsmith_date ?? $item->register_date ?? now()->toDateString(),
            'item_code' => $item->item_code,
            'inventory_id' => $item->id,
            'item_category' => $item->item_category,
            'original_diamond_qty' => $item->diamond_qty,
            'original_gem_qty' => $item->gem_qty,
            'original_diamond_carat' => $item->diamond_carat,
            'original_gem_carat' => $item->gem_carat,
            'original_total_gram' => $item->total_gram,
            'original_amount' => $originalAmount,
            'finish_diamond_qty' => $item->diamond_qty,
            'finish_gem_qty' => $item->gem_qty,
            'finish_diamond_carat' => $item->diamond_carat,
            'finish_gem_carat' => $item->gem_carat,
            'finish_total_gram' => $item->total_gram,
            'finish_amount' => (float) ($originalAmount ?? 0) + (float) $adjAmount,
            'remark' => self::IMPORTED_ADJUSTMENT_REMARK,
        ]);
        $adjustment->save();
    }

    /**
     * Rows imported via the full-layout template carrying a GIA Price surface in
     * the GIA workbench as a placeholder card (Other Plus = the imported amount,
     * report number marked as imported) so the user can flesh out real card
     * detail later. Parents that already hold user-entered cards are never
     * touched; a cleared/zero value removes only the placeholder card.
     */
    private function syncImportedGiaPrice(string $orgId, DiamondInventory $item, ?float $amount): void
    {
        $parent = GiaPrice::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $item->item_code)
            ->first();

        $marker = $parent?->cards()
            ->where('gia_report_number', self::IMPORTED_GIA_REPORT)
            ->first();
        $hasUserCards = $parent !== null && $parent->cards()
            ->where(function ($q) {
                $q->where('gia_report_number', '!=', self::IMPORTED_GIA_REPORT)
                    ->orWhereNull('gia_report_number');
            })
            ->exists();

        if ($amount === null || abs((float) $amount) < 1e-9) {
            $marker?->delete();
            if ($parent !== null && ! $hasUserCards && ! $parent->cards()->exists()) {
                $parent->delete();
            }
            return;
        }

        if ($parent !== null && $marker === null && $hasUserCards) {
            return;
        }

        $master = ItemMaster::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $item->item_code)
            ->first();

        if ($parent === null) {
            $parent = new GiaPrice();
            $parent->organization_id = $orgId;
            $parent->sort_order = ((int) GiaPrice::query()
                ->where('organization_id', $orgId)
                ->max('sort_order')) + 10;
        }
        $parent->fill([
            'register_date' => $item->register_date ?? now()->toDateString(),
            'item_code' => $item->item_code,
            'item_category' => $master->item_category ?? $item->item_category,
            'total_gram' => $master->total_gram ?? $item->total_gram,
            'side_diamond_value' => $master->original_price ?? $item->original_price,
        ]);
        $parent->save();

        if ($marker === null) {
            $marker = $parent->cards()->make();
            $marker->sort_order = ((int) $parent->cards()->max('sort_order')) + 10;
        }
        $marker->fill([
            'gia_card_qty' => 1,
            'gia_date' => $item->register_date ?? now()->toDateString(),
            'gia_report_number' => self::IMPORTED_GIA_REPORT,
            'other_plus' => $amount,
        ]);
        $marker->save();
    }

    private function orgQuery()
    {
        return DiamondInventory::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('sort_order')
            ->orderBy('created_at');
    }

    /** All-branch diamond lists currently need more than PHP-FPM's 128M default. */
    private function allowLargeInventoryList(): void
    {
        if (ini_get('memory_limit') === '-1') {
            return;
        }

        ini_set('memory_limit', '512M');
        if (ini_get('max_execution_time') !== '0') {
            @set_time_limit(300);
        }
    }

    /** @return \Illuminate\Support\Collection<int, string> */
    private function availableBranches()
    {
        $label = "TRIM(COALESCE(NULLIF(TRIM(stock_branch), ''), NULLIF(TRIM(internal_purchase), '')))";

        return DiamondInventory::query()
            ->where('organization_id', $this->context->organizationId())
            ->whereRaw("{$label} IS NOT NULL AND {$label} != ''")
            ->selectRaw("{$label} as branch_name")
            ->distinct()
            ->orderBy('branch_name')
            ->pluck('branch_name')
            ->filter()
            ->values();
    }

    private function filteredQuery(Request $request, bool $applyStockView = true)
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
        // Never alias via internal_purchase / purchase branch_id — Distribution and
        // ဆိုင်အမှတ်-၁ must stay strictly separate even when they share an address.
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

        $stockView = $this->stockViewMode($request);
        if ($stockView === 'deleted') {
            abort_unless(
                $this->canManageDeleted($request),
                403,
                'You do not have permission to view deleted rows'
            );
            $query->onlyTrashed();
        } elseif ($applyStockView) {
            DiamondInventoryStockScope::apply($query, $stockView, $this->context->organizationId());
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
    private function visibleInStockView(DiamondInventory $row, string $mode, array $transferredIds = []): bool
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

    /**
     * @param  \Illuminate\Support\Collection<int, DiamondInventory>  $rows
     * @return list<array<string, mixed>>
     */
    private function serializeInventoryRows($rows, string $stockView): array
    {
        $codes = $rows->pluck('item_code')->all();
        $giaSums = $this->giaPriceSums($codes);
        $masterOriginals = $this->masterOriginalPrices($codes);
        $adjustments = $this->latestAdjustmentsForRows($rows);

        $transferredIds = $this->transferredInventoryIds(
            $rows->pluck('id')->all(),
            in_array($stockView, ['all', 'transferred', 'sold_out'], true),
        );
        $data = [];
        foreach ($rows as $row) {
            $code = trim((string) ($row->item_code ?? ''));
            $sum = $code !== '' ? ($giaSums[$code] ?? null) : null;
            $this->fillMissingOriginalPrice($row, $masterOriginals);
            $enriched = $row->withAdjustment($adjustments[(string) $row->id] ?? null)->withGiaPrice($sum);
            if (! $this->visibleInStockView($enriched, $stockView, $transferredIds)) {
                continue;
            }
            $data[] = $enriched->toArray();
        }
        unset($giaSums, $masterOriginals, $adjustments, $transferredIds);

        return $data;
    }

    private function enrich(DiamondInventory $row): DiamondInventory
    {
        $code = trim((string) ($row->item_code ?? ''));
        $sum = $code !== '' ? ($this->giaPriceSums([$code])[$code] ?? null) : null;

        $adjustment = $this->latestAdjustmentsForRows([$row])[(string) $row->id] ?? null;

        return $row->withAdjustment($adjustment)->withGiaPrice($sum);
    }

    /**
     * Latest adjustment per inventory row. Row-bound records
     * (inventory_id set) take precedence; code-level records
     * (inventory_id null) act as the shared fallback so legacy
     * adjustments still surface on every row of the code.
     *
     * @param  iterable<int, DiamondInventory>  $rows
     * @return array<string, DiamondAdjustment> keyed by inventory row id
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

        $adjustments = DiamondAdjustment::query()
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
    private function latestAdjustmentForCode(string $code): ?DiamondAdjustment
    {
        $code = trim($code);
        if ($code === '') {
            return null;
        }

        return DiamondAdjustment::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('item_code', $code)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->first();
    }

    /**
     * Excel: S = SUMIFS('GIA Detail'!AA:AA, 'GIA Detail'!B:B, ItemCode)
     *
     * @param  array<int, mixed>  $codes
     * @return array<string, float>
     */
    private function giaPriceSums(array $codes): array
    {
        $normalized = [];
        foreach ($codes as $code) {
            $c = trim((string) $code);
            if ($c !== '') {
                $normalized[$c] = true;
            }
        }
        if ($normalized === []) {
            return [];
        }

        $entries = GiaPrice::query()
            ->where('organization_id', $this->context->organizationId())
            ->whereIn('item_code', array_keys($normalized))
            ->with('cards')
            ->get();

        $sums = [];
        foreach ($entries as $entry) {
            $code = trim((string) ($entry->item_code ?? ''));
            if ($code === '') {
                continue;
            }
            $price = $entry->price;
            if ($price === null) {
                continue;
            }
            $sums[$code] = ($sums[$code] ?? 0.0) + (float) $price;
        }

        return $sums;
    }

    /**
     * @param  array<int, mixed>  $codes
     * @return array<string, float|null>
     */
    private function masterOriginalPrices(array $codes): array
    {
        $normalized = [];
        foreach ($codes as $code) {
            $c = trim((string) $code);
            if ($c !== '') {
                $normalized[$c] = true;
            }
        }
        if ($normalized === []) {
            return [];
        }

        $prices = [];
        $masters = ItemMaster::query()
            ->where('organization_id', $this->context->organizationId())
            ->whereIn('item_code', array_keys($normalized))
            ->get(['item_code', 'original_price']);
        foreach ($masters as $master) {
            $code = trim((string) ($master->item_code ?? ''));
            if ($code === '') {
                continue;
            }
            $prices[$code] = $master->original_price !== null ? (float) $master->original_price : null;
        }

        return $prices;
    }

    /** @param  array<string, float|null>  $masterOriginals */
    private function fillMissingOriginalPrice(DiamondInventory $row, array $masterOriginals): void
    {
        if ($row->original_price !== null) {
            return;
        }
        $code = trim((string) ($row->item_code ?? ''));
        if ($code === '' || ! array_key_exists($code, $masterOriginals) || $masterOriginals[$code] === null) {
            return;
        }
        $row->original_price = $masterOriginals[$code];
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
            'every_long_string_ring' => ['nullable', 'string', 'max:120'],
            'diamond_qty' => ['nullable', 'numeric'],
            'gem_qty' => ['nullable', 'numeric'],
            'diamond_carat' => ['nullable', 'numeric'],
            'gem_carat' => ['nullable', 'numeric'],
            'total_gram' => ['nullable', 'numeric'],
            'original_price' => ['nullable', 'numeric'],
            'adjustment' => ['nullable', 'numeric'],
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
