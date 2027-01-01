<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Auth\Services\PermissionService;
use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\GoldNkInventory;
use App\Modules\FaSr\Models\GoldNkTransfer;
use App\Modules\FaSr\Support\GoldNkWeightRules;
use App\Modules\FaSr\Support\InventoryMasterData;
use App\Modules\FaSr\Support\InventorySheetReader;
use App\Modules\FaSr\Support\StaffEditWindow;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class GoldNkInventoryController extends Controller
{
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
        'ကျပ်',
        'ပဲ',
        'ရွေး',
        'Gram',
        'ပန်းတိမ်လက်ခ',
        'လက္ကား လက်ခ',
        'လက်လီ လက်ခ',
        'Gold Price',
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

    /** @var array<string, array{0: string, 1: string}> */
    private const IMPORT_FIELD_MAP = [
        'Register Date' => ['register_date', 'date'],
        'Goldsmith Date' => ['goldsmith_date', 'date'],
        'Item Group' => ['item_group', 'str'],
        'Item Type' => ['item_type', 'str'],
        'Item Category' => ['item_category', 'str'],
        'Item Name' => ['item_name', 'str'],
        'Density' => ['density', 'str'],
        'Density Prefix' => ['density_prefix', 'str'],
        'Production Type' => ['production_type', 'str'],
        'Smith Name' => ['smith_name', 'str'],
        'Every long string/ring' => ['every_long_string_ring', 'str'],
        'ကျပ်' => ['original_k', 'num'],
        'ပဲ' => ['original_p', 'num'],
        'ရွေး' => ['original_y', 'num'],
        'K' => ['original_k', 'num'],
        'P' => ['original_p', 'num'],
        'Y' => ['original_y', 'num'],
        'Original K' => ['original_k', 'num'],
        'Original P' => ['original_p', 'num'],
        'Original Y' => ['original_y', 'num'],
        'ပန်းတိမ်လက်ခ' => ['pan_theim_fee', 'num'],
        'လက္ကား လက်ခ' => ['let_khar_fee', 'num'],
        'လက်လီ လက်ခ' => ['let_lee_fee', 'num'],
        'Gold Price' => ['gold_price', 'num'],
        'Purchase Amount' => ['purchase_amount', 'num'],
        'Internal Purchase' => ['internal_purchase', 'str'],
        'Opening Qty' => ['opening_qty', 'num'],
        'Purchase Qty' => ['purchase_qty', 'num'],
        'Out Of Date' => ['out_of_date', 'date'],
        'Out Qty' => ['out_qty', 'num'],
        'Out Type' => ['out_type', 'str'],
        'Stock Branch' => ['branch_name', 'str'],
        'Branch' => ['branch_name', 'str'],
        'Item Code' => ['item_code', 'str'],
    ];

    public function __construct(private OrganizationContext $context, private PermissionService $permissions) {}

    public function index(Request $request)
    {
        $this->allowLargeInventoryList();
        $query = $this->filteredQuery($request);
        $stockView = $this->stockViewMode($request);
        $rows = $query->get()->filter(fn (GoldNkInventory $row) => $this->visibleInStockView($row, $stockView))->values();

        $branches = $this->orgQuery()
            ->where(function ($q) {
                $q->whereNotNull('branch_name')->orWhereNotNull('internal_purchase');
            })
            ->get(['branch_name', 'internal_purchase'])
            ->map(fn (GoldNkInventory $row) => trim((string) ($row->branch_name ?: $row->internal_purchase)))
            ->filter()
            ->unique()
            ->sort()
            ->values();

        return response()->json([
            'success' => true,
            'data' => $rows,
            'available_branches' => $branches,
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request);
        $validated = app(InventoryMasterData::class)->canonicalize($orgId, 'gold_nk', $validated);
        $validated = $this->syncBranchFields($orgId, $validated, true);
        $this->assertStaffBranch($request, $validated['branch_id'] ?? null, $validated['branch_name'] ?? null);

        $row = DB::transaction(function () use ($validated, $orgId) {
            $maxSort = (int) $this->orgQuery()->max('sort_order');

            return GoldNkInventory::create([
                ...$validated,
                'organization_id' => $orgId,
                'sort_order' => $validated['sort_order'] ?? ($maxSort + 10),
            ]);
        });

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Shan Shan NK Gold inventory row created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $this->abortUnlessRowAllowed($request, $row);
        StaffEditWindow::assertEditable($request, $row->created_at);
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request);
        $validated = app(InventoryMasterData::class)->canonicalize($orgId, 'gold_nk', $validated);
        $validated = $this->syncBranchFields($orgId, $validated, false);
        $this->assertStaffBranch($request, $validated['branch_id'] ?? $row->branch_id, $validated['branch_name'] ?? $row->branch_name);
        $row->update($validated);

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Shan Shan NK Gold inventory row updated',
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $this->abortUnlessRowAllowed($request, $row);
        $deps = $this->deleteDependencies($row);
        if (! $deps['deletable'] && ! $this->canManageDeleted($request)) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete: linked transfers exist.',
                'dependencies' => $deps,
            ], 422);
        }

        $row->deleted_by = $request->user()?->id;
        $row->save();
        $row->delete();

        return response()->json([
            'success' => true,
            'message' => 'Shan Shan NK Gold inventory row deleted',
        ]);
    }

    public function deleteCheck(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $this->deleteDependencies($row),
        ]);
    }

    public function restore(Request $request, string $id)
    {
        $row = $this->orgQuery()->withTrashed()->findOrFail($id);
        $this->abortUnlessRowAllowed($request, $row);
        $row->deleted_by = null;
        $row->restore();

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Shan Shan NK Gold inventory row restored',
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
            ->filter(function (GoldNkInventory $row) use ($request) {
                $locked = StaffStockBranch::lockedId($request);
                return ! $locked || (string) ($row->branch_id ?? '') === $locked;
            })
            ->map(fn (GoldNkInventory $row) => [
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
     * Soft-delete multiple rows in one transaction. Protected rows are skipped
     * unless Super Admin passes force=1.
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
        $deleted = [];
        $skipped = [];

        DB::transaction(function () use ($request, $validated, $force, $user, &$deleted, &$skipped) {
            $rows = $this->orgQuery()
                ->whereIn('id', $validated['ids'])
                ->get()
                ->keyBy('id');

            foreach ($validated['ids'] as $id) {
                $row = $rows->get((string) $id);
                if (! $row) {
                    continue;
                }
                $this->abortUnlessRowAllowed($request, $row);

                $deps = $this->deleteDependencies($row);
                if (! $deps['deletable'] && ! $force) {
                    $skipped[] = ['id' => $row->id, 'item_code' => $row->item_code] + $deps;
                    continue;
                }

                $row->deleted_by = $user?->id;
                $row->save();
                $row->delete();
                $deleted[] = ['id' => $row->id, 'item_code' => $row->item_code];
            }
        });

        return response()->json([
            'success' => true,
            'message' => sprintf('Deleted %d row(s). %d protected row(s) were skipped.', count($deleted), count($skipped)),
            'data' => ['deleted' => $deleted, 'skipped' => $skipped, 'force' => $force],
        ]);
    }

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
        $this->abortUnlessRowAllowed($request, $source);

        $destBranch = $this->resolveBranch($orgId, $data['destination_branch_id'] ?? null, $data['destination_branch'] ?? null);
        if (! $destBranch) {
            throw ValidationException::withMessages(['destination_branch' => ['Branch not found or the name is shared by multiple branches — select it from the list.']]);
        }

        $sourceId = $source->branch_id;
        $sourceName = trim((string) ($source->branch_name ?: $source->internal_purchase));
        $sameBranch = $sourceId
            ? $sourceId === $destBranch->id
            : strcasecmp($sourceName, $destBranch->name) === 0;
        if ($sameBranch) {
            throw ValidationException::withMessages(['destination_branch' => ['Choose a different destination branch.']]);
        }
        if ((float) ($source->closing_qty ?? 0) < 1) {
            throw ValidationException::withMessages(['item_code' => ['Only in-stock physical items can be transferred.']]);
        }

        return DB::transaction(function () use ($source, $destBranch, $data, $orgId, $sourceId, $sourceName) {
            $source = $this->orgQuery()->whereKey($source->id)->lockForUpdate()->firstOrFail();
            if ((float) ($source->closing_qty ?? 0) < 1) {
                throw ValidationException::withMessages(['item_code' => ['Only in-stock physical items can be transferred.']]);
            }

            $date = $data['movement_date'] ?? now()->toDateString();
            $group = (string) Str::uuid();
            $qty = (float) ($source->closing_qty ?? 1);
            $fromName = $sourceName !== '' ? $sourceName : (string) $source->internal_purchase;

            $source->opening_qty = 0;
            $source->purchase_qty = $qty;
            $source->out_of_date = $date;
            $source->out_qty = $qty;
            $source->out_type = 'Transferred';
            $source->save();

            $maxSort = (int) $this->orgQuery()->max('sort_order');
            $target = GoldNkInventory::create([
                'organization_id' => $orgId,
                'sort_order' => $maxSort + 10,
                'register_date' => $date,
                'goldsmith_date' => $source->goldsmith_date,
                'item_code' => $source->item_code,
                'item_group' => $source->item_group,
                'item_group_id' => $source->item_group_id,
                'item_type' => $source->item_type,
                'item_type_id' => $source->item_type_id,
                'item_category' => $source->item_category,
                'item_category_id' => $source->item_category_id,
                'item_name' => $source->item_name,
                'density' => $source->density,
                'density_id' => $source->density_id,
                'density_prefix' => $source->density_prefix,
                'production_type' => $source->production_type,
                'production_type_id' => $source->production_type_id,
                'smith_name' => $source->smith_name,
                'smith_id' => $source->smith_id,
                'every_long_string_ring' => $source->every_long_string_ring,
                'original_k' => $source->original_k,
                'original_p' => $source->original_p,
                'original_y' => $source->original_y,
                'pan_theim_fee' => $source->pan_theim_fee,
                'let_khar_fee' => $source->let_khar_fee,
                'let_lee_fee' => $source->let_lee_fee,
                'gold_price' => $source->gold_price,
                'purchase_amount' => $source->purchase_amount,
                'internal_purchase' => $fromName,
                'branch_id' => $destBranch->id,
                'branch_name' => $destBranch->name,
                'opening_qty' => 0,
                'purchase_qty' => $qty,
            ]);

            GoldNkTransfer::create([
                'organization_id' => $orgId,
                'transfer_group' => $group,
                'source_inventory_id' => $source->id,
                'target_inventory_id' => $target->id,
                'item_code' => $source->item_code,
                'item_name' => $source->item_name,
                'item_group' => $source->item_group,
                'item_group_id' => $source->item_group_id,
                'item_type' => $source->item_type,
                'item_type_id' => $source->item_type_id,
                'item_category' => $source->item_category,
                'item_category_id' => $source->item_category_id,
                'density' => $source->density,
                'density_id' => $source->density_id,
                'density_prefix' => $source->density_prefix,
                'original_k' => $source->original_k,
                'original_p' => $source->original_p,
                'original_y' => $source->original_y,
                'original_gram' => $source->original_gram,
                'quantity' => $qty,
                'from_branch' => $fromName,
                'from_branch_id' => $sourceId,
                'to_branch' => $destBranch->name,
                'to_branch_id' => $destBranch->id,
                'transfer_date' => $date,
                'reference_no' => $data['reference_no'] ?? null,
                'notes' => $data['notes'] ?? null,
            ]);

            return response()->json([
                'success' => true,
                'data' => [
                    'source' => $source->fresh(),
                    'target' => $target->fresh(),
                    'transfer_group' => $group,
                ],
                'message' => 'Item transferred',
            ]);
        });
    }

    public function sell(Request $request, string $id)
    {
        $data = $request->validate([
            'movement_date' => ['nullable', 'date'],
            'out_type' => ['nullable', 'string', 'max:120'],
        ]);
        $row = $this->orgQuery()->findOrFail($id);
        $this->abortUnlessRowAllowed($request, $row);

        return DB::transaction(function () use ($row, $data) {
            $row = $this->orgQuery()->whereKey($row->id)->lockForUpdate()->firstOrFail();
            if ((float) ($row->closing_qty ?? 0) < 1) {
                throw ValidationException::withMessages(['item_code' => ['Only in-stock physical items can be marked as sold/out.']]);
            }
            $qty = (float) ($row->closing_qty ?? 1);
            $row->out_qty = (float) ($row->out_qty ?? 0) + $qty;
            $row->out_of_date = $data['movement_date'] ?? now()->toDateString();
            $row->out_type = trim((string) ($data['out_type'] ?? '')) ?: 'Sale';
            $row->save();

            return response()->json([
                'success' => true,
                'data' => $row->fresh(),
                'message' => 'Item marked as sold/out',
            ]);
        });
    }

    public function movements(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $row = GoldNkInventory::withTrashed()
            ->where('organization_id', $orgId)
            ->findOrFail($id);
        $this->abortUnlessRowAllowed($request, $row);

        $ids = [$row->id];
        $transfers = collect();
        do {
            $found = GoldNkTransfer::query()
                ->where('organization_id', $orgId)
                ->where(function ($query) use ($ids) {
                    $query->whereIn('source_inventory_id', $ids)
                        ->orWhereIn('target_inventory_id', $ids);
                })
                ->orderBy('transfer_date')
                ->orderBy('created_at')
                ->get();
            $before = count($ids);
            foreach ($found as $transfer) {
                if ($transfer->source_inventory_id) {
                    $ids[] = $transfer->source_inventory_id;
                }
                if ($transfer->target_inventory_id) {
                    $ids[] = $transfer->target_inventory_id;
                }
            }
            $ids = array_values(array_unique($ids));
            $transfers = $found;
        } while (count($ids) > $before);

        $rows = GoldNkInventory::withTrashed()
            ->where('organization_id', $orgId)
            ->whereIn('id', $ids)
            ->get()
            ->keyBy('id');

        $targetIds = $transfers->pluck('target_inventory_id')->filter()->all();
        $movements = [];

        foreach ($rows as $inventory) {
            if (in_array($inventory->id, $targetIds, true)) {
                continue;
            }
            $qty = (float) ($inventory->purchase_qty ?? $inventory->opening_qty ?? 0);
            $movements[] = [
                'id' => 'purchase-'.$inventory->id,
                'inventory_id' => $inventory->id,
                'item_code' => (string) ($inventory->item_code ?? ''),
                'branch' => $inventory->internal_purchase ?: $inventory->branch_name,
                'branch_id' => $inventory->branch_id,
                'movement_type' => 'purchase',
                'quantity' => $qty > 0 ? $qty : 1,
                'movement_date' => $this->dateString($inventory->register_date),
                'created_at' => optional($inventory->created_at)?->toIso8601String(),
            ];
        }

        foreach ($transfers as $transfer) {
            $group = $transfer->transfer_group ?: $transfer->id;
            $date = $this->dateString($transfer->transfer_date);
            $created = optional($transfer->created_at)?->toIso8601String();
            $qty = (float) ($transfer->quantity ?? 1);
            $movements[] = [
                'id' => 'transfer-out-'.$transfer->id,
                'inventory_id' => $transfer->source_inventory_id,
                'item_code' => (string) ($transfer->item_code ?? ''),
                'branch' => $transfer->from_branch,
                'branch_id' => $transfer->from_branch_id,
                'movement_type' => 'transfer_out',
                'quantity' => $qty,
                'transfer_group' => $group,
                'movement_date' => $date,
                'reference_no' => $transfer->reference_no,
                'notes' => $transfer->notes,
                'meta' => ['destination_branch' => $transfer->to_branch],
                'created_at' => $created,
            ];
            $movements[] = [
                'id' => 'transfer-in-'.$transfer->id,
                'inventory_id' => $transfer->target_inventory_id,
                'item_code' => (string) ($transfer->item_code ?? ''),
                'branch' => $transfer->to_branch,
                'branch_id' => $transfer->to_branch_id,
                'movement_type' => 'transfer_in',
                'quantity' => $qty,
                'transfer_group' => $group,
                'movement_date' => $date,
                'reference_no' => $transfer->reference_no,
                'notes' => $transfer->notes,
                'meta' => ['source_branch' => $transfer->from_branch],
                'created_at' => $created,
            ];
        }

        foreach ($rows as $inventory) {
            $closing = $inventory->closing_qty;
            $sold = ($closing === null || (float) $closing <= 0)
                && strcasecmp((string) $inventory->out_type, 'Transferred') !== 0
                && (float) ($inventory->out_qty ?? 0) > 0;
            if (! $sold) {
                continue;
            }
            $movements[] = [
                'id' => 'sale-'.$inventory->id,
                'inventory_id' => $inventory->id,
                'item_code' => (string) ($inventory->item_code ?? ''),
                'branch' => $inventory->branch_name ?: $inventory->internal_purchase,
                'branch_id' => $inventory->branch_id,
                'movement_type' => 'sale',
                'quantity' => (float) $inventory->out_qty,
                'movement_date' => $this->dateString($inventory->out_of_date),
                'meta' => ['out_type' => $inventory->out_type ?: 'Sale'],
                'created_at' => optional($inventory->updated_at)?->toIso8601String(),
            ];
        }

        usort($movements, function (array $a, array $b) {
            return [$a['movement_date'] ?? '', $a['created_at'] ?? '', $a['id']]
                <=> [$b['movement_date'] ?? '', $b['created_at'] ?? '', $b['id']];
        });

        return response()->json(['success' => true, 'data' => array_values($movements)]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }
        $rows = $this->filteredQuery($request)->get();
        $data = [self::EXPORT_HEADERS];
        foreach ($rows as $row) {
            $data[] = [
                optional($row->register_date)?->format('Y-m-d'),
                optional($row->goldsmith_date)?->format('Y-m-d'),
                $row->item_code,
                $row->item_group,
                $row->item_type,
                $row->item_category,
                $row->item_name,
                $row->density,
                $row->density_prefix,
                $row->production_type,
                $row->smith_name,
                $row->every_long_string_ring,
                $row->original_k,
                $row->original_p,
                $row->original_y,
                $row->original_gram,
                $row->pan_theim_fee,
                $row->let_khar_fee,
                $row->let_lee_fee,
                $row->gold_price,
                $row->purchase_amount,
                $row->internal_purchase,
                $row->branch_name,
                $row->opening_qty,
                $row->purchase_qty,
                optional($row->out_of_date)?->format('Y-m-d'),
                $row->out_qty,
                $row->out_type,
                $row->closing_qty,
                $row->closing_gram,
            ];
        }

        return $this->streamSheet("Shan Shan NK Gold Inventory.{$format}", $data, $format);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Shan Shan NK Gold Inventory Template.xlsx', [
            self::EXPORT_HEADERS,
            [
                '2025-05-16', 'Shan Shan NK', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း',
                'စံချိန်မီရွှေ (၁၆ပဲရည်)', '16', '', '7', '5.2', '', '', '',
                'ဆိုင်အမှတ်-၁', 'ဆိုင်အမှတ်-၁', '1', '', '', '', '', '', '',
            ],
            [
                '2025-05-16', 'Shan Shan NK', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း',
                'စံချိန်မီရွှေ (၁၆ပဲရည်)', '16', '', '8', '4.8', '', '', '',
                'ဆိုင်အမှတ်-၂', 'ဆိုင်အမှတ်-၂', '', '1', '', '', '', '', '',
            ],
            [
                '2025-05-16', 'Shan Shan NK', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း',
                'စံချိန်မီရွှေ (၁၆ပဲရည်)', '16', '', '6', '3.5', '', '', '',
                'ဆိုင်အမှတ်-၃', 'ဆိုင်အမှတ်-၃', '', '1', '', '', '', '', '',
            ],
            [
                '2025-05-16', 'Shan Shan NK', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း',
                'စံချိန်မီရွှေ (၁၆ပဲရည်)', '16', '', '9', '2.1', '', '', '',
                'Distribution', 'Distribution', '', '1', '', '', '', '', '',
            ],
        ]);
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

        $rows = $this->loadImportRows($request->file('file')->getRealPath());

        if ($rows === []) {
            return response()->json(['success' => true, 'data' => ['imported' => 0]]);
        }

        $headerIndex = $this->findHeaderRow($rows);
        if ($headerIndex === null) {
            return response()->json([
                'success' => false,
                'message' => 'Unrecognized column layout. Expected the Shan Shan NK Gold inventory export format or the import template.',
                'data' => ['expected' => self::EXPORT_HEADERS],
            ], 422);
        }

        $headerMap = [];
        foreach (($rows[$headerIndex] ?? []) as $i => $rawHeader) {
            $name = $this->normalizeHeader($rawHeader);
            if (isset(self::IMPORT_FIELD_MAP[$name])) {
                $headerMap[$i] = self::IMPORT_FIELD_MAP[$name];
            }
        }

        $orgId = $this->context->organizationId();
        $catalog = app(InventoryMasterData::class);
        $resolutions = $catalog->parseResolutions($request->input('resolutions'));
        $imported = 0;
        $pending = [];
        $errors = [];
        $unknownGroups = [];

        foreach ($rows as $i => $row) {
            if ($i <= $headerIndex) {
                continue;
            }
            $rowNumber = $i + 1;
            $attrs = [];
            foreach ($headerMap as $col => [$attr, $type]) {
                $raw = $row[$col] ?? null;
                if ($type === 'num' && $raw !== null && trim((string) $raw) !== ''
                    && $this->nullableNum($raw) === null) {
                    $errors["rows.{$rowNumber}.{$attr}"] = ['Must be a valid number.'];
                    continue;
                }
                $attrs[$attr] = match ($type) {
                    'date' => $this->nullableDate($raw),
                    'num' => $this->nullableNum($raw),
                    default => $this->nullableStr($raw, $attr === 'item_name' ? 255 : 120),
                };
            }
            if ($this->rowIsEmpty($attrs)) {
                continue;
            }

            if (($attrs['internal_purchase'] ?? null) && empty($attrs['branch_name'])) {
                $attrs['branch_name'] = $attrs['internal_purchase'];
            } elseif (($attrs['branch_name'] ?? null) && empty($attrs['internal_purchase'])) {
                $attrs['internal_purchase'] = $attrs['branch_name'];
            }

            try {
                $attrs = $this->syncBranchFields($orgId, $attrs, true);
            } catch (ValidationException $exception) {
                foreach ($exception->errors() as $field => $messages) {
                    $errors["rows.{$rowNumber}.{$field}"] = $messages;
                }
                continue;
            }

            $validator = Validator::make($attrs, GoldNkWeightRules::inventory());
            if ($validator->fails()) {
                foreach ($validator->errors()->messages() as $field => $messages) {
                    $errors["rows.{$rowNumber}.{$field}"] = $messages;
                }
                continue;
            }
            $catalog->collectUnknowns(
                $unknownGroups,
                $catalog->unknownValues($orgId, 'gold_nk', $attrs),
                $rowNumber,
            );
            if ($preflight) {
                continue;
            }
            $pending[] = ['attrs' => $attrs, 'row_number' => $rowNumber];
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }
        if ($preflight) {
            return response()->json([
                'success' => true,
                'data' => [
                    'preflight' => true,
                    'unknown_values' => $catalog->formatUnknownGroups($orgId, 'gold_nk', $unknownGroups),
                ],
            ]);
        }

        $maxSort = (int) $this->orgQuery()->max('sort_order');
        DB::beginTransaction();
        try {
            foreach ($pending as $candidate) {
                $attrs = $candidate['attrs'];
                try {
                    $attrs = $catalog->canonicalize($orgId, 'gold_nk', $attrs, $resolutions);
                } catch (ValidationException $exception) {
                    foreach ($exception->errors() as $field => $messages) {
                        $errors["rows.{$candidate['row_number']}.{$field}"] = $messages;
                    }
                    continue;
                }
                $maxSort += 10;
                GoldNkInventory::create([
                    ...$attrs,
                    'organization_id' => $orgId,
                    'sort_order' => $maxSort,
                ]);
                $imported++;
            }
            if ($errors !== []) {
                throw ValidationException::withMessages($errors);
            }
            DB::commit();
        } catch (\Throwable $e) {
            DB::rollBack();
            throw $e;
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} Shan Shan NK Gold inventory row(s)",
        ]);
    }

    /** @return list<list<mixed>> */
    private function loadImportRows(string $path): array
    {
        $sheets = InventorySheetReader::workbookSheets($path);
        $fallback = [];
        foreach ($sheets as $sheet) {
            if ($sheet['active']) {
                $fallback = $sheet['rows'];
                break;
            }
        }
        if ($fallback === [] && $sheets !== []) {
            $fallback = $sheets[0]['rows'];
        }
        $bestRows = null;
        $bestScore = -1;

        foreach ($sheets as $sheet) {
            $rows = $sheet['rows'];
            if ($this->findHeaderRow($rows) === null) {
                continue;
            }

            $score = 0;
            $title = $sheet['title'];
            if (stripos($title, 'Inventory') !== false) {
                $score += 20;
            }
            if (stripos($title, 'Shan Shan NK') !== false) {
                $score += 10;
            }
            if ($score > $bestScore) {
                $bestScore = $score;
                $bestRows = $rows;
            }
        }

        return $bestRows ?? $fallback;
    }

    /** @param  list<list<mixed>>  $rows */
    private function normalizeHeader(mixed $value): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', (string) $value));
    }

    private function findHeaderRow(array $rows): ?int
    {
        foreach ($rows as $i => $row) {
            $names = array_map(fn ($v) => $this->normalizeHeader($v), $row);
            if (in_array('Register Date', $names, true) && in_array('Item Group', $names, true)) {
                return $i;
            }
        }

        return null;
    }

    /** @param  array<string, mixed>  $attrs */
    private function rowIsEmpty(array $attrs): bool
    {
        foreach (['item_group', 'item_type', 'item_category', 'item_name', 'density', 'original_k', 'original_p', 'original_y', 'opening_qty', 'purchase_qty', 'internal_purchase'] as $key) {
            if (($attrs[$key] ?? null) !== null && $attrs[$key] !== '') {
                return false;
            }
        }

        return true;
    }

    private function orgQuery()
    {
        return GoldNkInventory::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('sort_order')
            ->orderBy('created_at');
    }

    private function filteredQuery(Request $request)
    {
        $query = $this->orgQuery();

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
                    ->orWhere('item_type', 'like', "%{$search}%")
                    ->orWhere('internal_purchase', 'like', "%{$search}%")
                    ->orWhere('branch_name', 'like', "%{$search}%")
                    ->orWhere('out_type', 'like', "%{$search}%");
            });
        }

        $locked = StaffStockBranch::lockedId($request);
        $branchId = $locked ?: trim((string) $request->query('branch_id', ''));
        $branchName = $locked ? '' : trim((string) $request->query('branch', ''));
        if ($branchId !== '') {
            $this->scopeBranch($query, $branchId);
        } elseif ($branchName !== '') {
            $query->where(function ($q) use ($branchName) {
                $q->where('branch_name', $branchName)->orWhere('internal_purchase', $branchName);
            });
        }

        if ($this->stockViewMode($request) === 'deleted') {
            $query->onlyTrashed();
        }

        return $query;
    }

    private function scopeBranch($query, string $branchId): void
    {
        $branch = Branch::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('id', $branchId)
            ->first(['id', 'name', 'mtl_shop_no']);
        $names = [];
        if ($branch) {
            foreach ([$branch->name, $branch->mtl_shop_no] as $label) {
                $label = trim((string) ($label ?? ''));
                if ($label !== '' && ! in_array($label, $names, true)) {
                    $names[] = $label;
                }
            }
        }
        $query->where(function ($q) use ($branchId, $names) {
            $q->where('branch_id', $branchId);
            if ($names !== []) {
                $q->orWhere(function ($legacy) use ($names) {
                    $legacy->whereNull('branch_id')->whereIn('branch_name', $names);
                });
            }
        });
    }

    private function stockViewMode(Request $request): string
    {
        $mode = strtolower(trim((string) $request->query('stock_view', '')));
        if (in_array($mode, ['all', 'in_stock', 'sold_out', 'transferred', 'transferred_out', 'deleted'], true)) {
            return $mode;
        }

        return 'in_stock';
    }

    private function visibleInStockView(GoldNkInventory $row, string $mode): bool
    {
        $inStock = $row->closing_qty === null || (float) $row->closing_qty > 0;
        $transferredOut = ! $inStock && strcasecmp((string) $row->out_type, 'Transferred') === 0;
        $soldOut = ! $inStock && ! $transferredOut && (float) ($row->out_qty ?? 0) > 0;
        $moved = $row->internal_purchase && $row->branch_name
            && strcasecmp((string) $row->internal_purchase, (string) $row->branch_name) !== 0;

        return match ($mode) {
            'sold_out' => $soldOut,
            'transferred' => $inStock && $moved,
            'transferred_out' => $transferredOut,
            'deleted' => true,
            'all' => $inStock || $soldOut || $transferredOut,
            default => $inStock,
        };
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
            'every_long_string_ring' => ['nullable', 'string', 'max:40'],
            ...GoldNkWeightRules::inventory(),
            'internal_purchase' => ['nullable', 'string', 'max:120'],
            'branch_id' => ['nullable', 'string', 'max:64'],
            'branch_name' => ['nullable', 'string', 'max:120'],
            'out_of_date' => ['nullable', 'date'],
            'out_type' => ['nullable', 'string', 'max:120'],
        ]);

        foreach ([
            'item_code', 'item_group', 'item_type', 'item_category', 'item_name',
            'density', 'density_prefix', 'production_type', 'smith_name', 'every_long_string_ring',
            'internal_purchase', 'branch_name', 'out_type',
        ] as $key) {
            if (array_key_exists($key, $validated)) {
                $v = trim((string) ($validated[$key] ?? ''));
                $validated[$key] = $v === '' ? null : $v;
            }
        }
        if (array_key_exists('branch_id', $validated)) {
            $v = trim((string) ($validated['branch_id'] ?? ''));
            $validated['branch_id'] = $v === '' ? null : $v;
        }

        return $validated;
    }

    private function syncBranchFields(string $orgId, array $attrs, bool $defaultFromPurchase): array
    {
        $branch = $this->resolveBranch(
            $orgId,
            $attrs['branch_id'] ?? null,
            $attrs['branch_name'] ?? ($defaultFromPurchase ? ($attrs['internal_purchase'] ?? null) : null),
        );
        if ($branch) {
            $attrs['branch_id'] = $branch->id;
            $attrs['branch_name'] = $branch->name;
        }

        $purchase = $this->resolveBranch($orgId, null, $attrs['internal_purchase'] ?? null);
        if ($purchase) {
            $attrs['internal_purchase'] = $purchase->name;
            if ($defaultFromPurchase && empty($attrs['branch_id'])) {
                $attrs['branch_id'] = $purchase->id;
                $attrs['branch_name'] = $purchase->name;
            }
        }

        return $attrs;
    }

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

        return $matches->count() === 1 ? $matches->first() : null;
    }

    private function allowLargeInventoryList(): void
    {
        if (ini_get('memory_limit') === '-1') {
            return;
        }

        ini_set('memory_limit', '512M');
    }

    private function abortUnlessRowAllowed(Request $request, GoldNkInventory $row): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if (! $locked) {
            return;
        }
        if ((string) ($row->branch_id ?? '') === $locked) {
            return;
        }
        abort(403, 'You can only work with stock at your assigned branch.');
    }

    /** Super Admin or a user holding this module's delete permission. */
    private function canManageDeleted(Request $request): bool
    {
        $user = $request->user();
        if (! $user) {
            return false;
        }

        return (bool) $user->is_super_admin
            || $this->permissions->hasPermission($user, 'fa_sr.gold_stock.delete');
    }

    private function assertStaffBranch(Request $request, ?string $branchId, ?string $branchName): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if (! $locked) {
            return;
        }
        if ((string) ($branchId ?? '') === $locked) {
            return;
        }
        abort(403, 'You can only work with stock at your assigned branch.');
    }

    /** @return array{extra_movements_count: int, adjustments_count: int, gia_cards_count: int, is_last_row_for_code: bool, deletable: bool} */
    private function deleteDependencies(GoldNkInventory $row): array
    {
        $transferOut = GoldNkTransfer::query()
            ->where('organization_id', $row->organization_id)
            ->where('source_inventory_id', $row->id)
            ->count();
        $transferIn = GoldNkTransfer::query()
            ->where('organization_id', $row->organization_id)
            ->where('target_inventory_id', $row->id)
            ->count();
        $transfers = $transferOut + $transferIn;

        return [
            'extra_movements_count' => $transfers,
            'adjustments_count' => 0,
            'gia_cards_count' => 0,
            'is_last_row_for_code' => true,
            'movement_types' => [
                'transfer_out' => $transferOut,
                'transfer_in' => $transferIn,
            ],
            'out_type' => $row->out_type,
            'deletable' => $transfers === 0,
        ];
    }

    private function dateString(mixed $value): ?string
    {
        if ($value instanceof \DateTimeInterface) {
            return $value->format('Y-m-d');
        }
        $text = trim((string) $value);

        return $text !== '' ? substr($text, 0, 10) : null;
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
            $raw = str_replace([',', ' '], '', trim($raw));
            if ($raw === '' || $raw === '-') {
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

        return $ts === false ? null : date('Y-m-d', $ts);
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
