<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\DiamondAdjustment;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Models\StockMovement;
use App\Support\OrganizationContext;
use Carbon\CarbonInterface;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DiamondInventoryController extends Controller
{
    /** Writable columns for template / import (computed S/U/AB/AC are export-only). */
    private const IMPORT_HEADERS = [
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
        'Adjustment',
        'Internal Purchase',
        'Opening Qty',
        'Purchase Qty',
        'Out Of Date',
        'Out Qty',
        'Out Type',
    ];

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
        'Opening Qty',
        'Purchase Qty',
        'Out Of Date',
        'Out Qty',
        'Out Type',
        'Closing Qty',
        'Closing Amount',
    ];

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $query = $this->filteredQuery($request);

        $rows = $query->get();
        $giaSums = $this->giaPriceSums($rows->pluck('item_code')->all());
        $adjustments = $this->latestAdjustments($rows->pluck('item_code')->all());

        $stockView = $this->stockViewMode($request);
        $data = $rows->map(function (DiamondInventory $row) use ($giaSums, $adjustments) {
            $code = trim((string) ($row->item_code ?? ''));
            $sum = $code !== '' ? ($giaSums[$code] ?? null) : null;

            return $row->withAdjustment($adjustments[$code] ?? null)->withGiaPrice($sum);
        })->filter(fn (DiamondInventory $row) => $this->visibleInStockView($row, $stockView))->values();

        $branches = DiamondInventory::query()
            ->where('organization_id', $this->context->organizationId())
            ->whereNotNull('internal_purchase')
            ->where('internal_purchase', '!=', '')
            ->distinct()
            ->orderBy('internal_purchase')
            ->pluck('internal_purchase')
            ->values();

        return response()->json([
            'success' => true,
            'data' => $data,
            'available_branches' => $branches,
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
        $adjustment = $this->latestAdjustments([$code])[$code] ?? null;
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
        $validated = $this->syncBranchFields($orgId, $validated);
        $maxSort = (int) $this->orgQuery()->max('sort_order');

        $row = DiamondInventory::create([
            ...$validated,
            'organization_id' => $orgId,
            'sort_order' => $validated['sort_order'] ?? ($maxSort + 10),
        ]);

        return response()->json([
            'success' => true,
            'data' => $this->enrich($row->fresh()),
            'message' => 'Diamond inventory row created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $validated = $this->validatePayload($request);
        unset($validated['transfer_in_qty'], $validated['transfer_out_qty']);
        $validated = $this->syncBranchFields($this->context->organizationId(), $validated);
        $row->update($validated);

        return response()->json([
            'success' => true,
            'data' => $this->enrich($row->fresh()),
            'message' => 'Diamond inventory row updated',
        ]);
    }

    public function destroy(string $id)
    {
        return DB::transaction(function () use ($id) {
            $row = $this->orgQuery()->findOrFail($id);
            $orgId = $this->context->organizationId();
            $code = trim((string) ($row->item_code ?? ''));

            StockMovement::query()
                ->where('organization_id', $orgId)
                ->where('inventory_id', $row->id)
                ->delete();

            $row->delete();

            // When no inventory rows remain for this physical item, remove the item code registry too.
            if ($code !== '' && ! $this->orgQuery()->where('item_code', $code)->exists()) {
                ItemMaster::query()
                    ->where('organization_id', $orgId)
                    ->where('item_code', $code)
                    ->delete();

                StockMovement::query()
                    ->where('organization_id', $orgId)
                    ->where('item_code', $code)
                    ->delete();
            }

            return response()->json([
                'success' => true,
                'message' => 'Diamond inventory row deleted',
            ]);
        });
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
        $validated = $this->syncBranchFields($orgId, $validated);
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
                'branch' => $row->internal_purchase,
                'branch_id' => $row->branch_id,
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

        $destBranch = $this->resolveBranch($orgId, $data['destination_branch_id'] ?? null, $data['destination_branch'] ?? null);
        if (! $destBranch) {
            throw ValidationException::withMessages(['destination_branch' => ['Branch not found or the name is shared by multiple branches — select it from the list.']]);
        }
        $destination = $destBranch->name;

        // Identity is the branch UUID; fall back to the legacy name only for unlinked rows.
        $sameBranch = $source->branch_id
            ? $source->branch_id === $destBranch->id
            : strcasecmp(trim((string) $source->internal_purchase), $destBranch->name) === 0;
        if ($sameBranch) {
            throw ValidationException::withMessages(['destination_branch' => ['Choose a different destination branch.']]);
        }
        if ((float) ($source->closing_qty ?? 0) < 1) {
            throw ValidationException::withMessages(['item_code' => ['Only in-stock physical items can be transferred.']]);
        }

        return DB::transaction(function () use ($source, $destination, $destBranch, $data, $orgId) {
            $source = $this->orgQuery()->whereKey($source->id)->lockForUpdate()->firstOrFail();
            if ((float) ($source->closing_qty ?? 0) < 1) {
                throw ValidationException::withMessages(['item_code' => ['Only in-stock physical items can be transferred.']]);
            }

            $date = $data['movement_date'] ?? now()->toDateString();
            $group = (string) Str::uuid();

            // Clear source stock without transfer_in/out columns (closing = opening + purchase − out).
            $source->opening_qty = 0;
            $source->purchase_qty = 0;
            $source->transfer_in_qty = null;
            $source->transfer_out_qty = null;
            $source->save();

            $maxSort = (int) $this->orgQuery()->max('sort_order');
            $attrs = $source->only([
                'item_code', 'item_group', 'item_type', 'item_category', 'item_name',
                'density', 'density_prefix', 'production_type', 'smith_name',
                'every_long_string_ring', 'diamond_qty', 'gem_qty', 'diamond_carat',
                'gem_carat', 'total_gram', 'original_price', 'adjustment',
            ]);
            $target = DiamondInventory::create([
                ...$attrs,
                'organization_id' => $orgId,
                'sort_order' => $maxSort + 10,
                'register_date' => $date,
                'goldsmith_date' => $source->goldsmith_date,
                'internal_purchase' => $destination,
                'branch_id' => $destBranch->id,
                'opening_qty' => 0,
                'purchase_qty' => 1,
                'transfer_in_qty' => null,
                'transfer_out_qty' => null,
                'out_of_date' => null,
                'out_qty' => null,
                'out_type' => null,
            ]);

            foreach ([
                ['inventory_id' => $source->id, 'branch' => $source->internal_purchase, 'branch_id' => $source->branch_id, 'movement_type' => 'transfer_out'],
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
                        : ['source_branch' => $source->internal_purchase],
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
        $rowId = $this->orgQuery()->findOrFail($id)->id;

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
                'branch' => $row->internal_purchase,
                'branch_id' => $row->branch_id,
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
        return $this->streamSheet('Diamond Inventory Template.xlsx', [
            self::IMPORT_HEADERS,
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
                '',
                'ဆိုင်အမှတ်-၁',
                '',
                1,
                '',
                '',
                '',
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
        $giaSums = $this->giaPriceSums($rows->pluck('item_code')->all());
        $adjustments = $this->latestAdjustments($rows->pluck('item_code')->all());

        $stockView = $this->stockViewMode($request);
        $data = [self::EXPORT_HEADERS];
        foreach ($rows as $row) {
            $code = trim((string) ($row->item_code ?? ''));
            $enriched = $row->withAdjustment($adjustments[$code] ?? null)
                ->withGiaPrice($code !== '' ? ($giaSums[$code] ?? null) : null);
            if (! $this->visibleInStockView($enriched, $stockView)) {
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
        $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:10240'],
        ]);

        $rows = IOFactory::load($request->file('file')->getRealPath())
            ->getActiveSheet()
            ->toArray(null, true, true, false);

        $orgId = $this->context->organizationId();
        $imported = 0;
        $maxSort = (int) $this->orgQuery()->max('sort_order');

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

            // Template: [18]=Adjustment, [19]=Internal Purchase …
            // Export:   [18]=GIA Price, [19]=Adjustment, [20]=Ready, [21]=Internal …
            // Legacy files may still include Transfer In/Out — fold those into purchase/out.
            $headerProbe = trim((string) ($rows[0][18] ?? ''));
            $exportLayout = strcasecmp($headerProbe, 'GIA Price') === 0;
            $transferHeaderIndex = $exportLayout ? 24 : 22;
            $hasTransferColumns = strcasecmp(trim((string) ($rows[0][$transferHeaderIndex] ?? '')), 'Transfer In') === 0;
            $transferIn = null;
            $transferOut = null;

            if ($exportLayout) {
                $attrs['adjustment'] = $this->nullableNum($row[19] ?? null);
                $attrs['internal_purchase'] = $this->nullableStr($row[21] ?? null, 120);
                $attrs['opening_qty'] = $this->nullableNum($row[22] ?? null);
                $attrs['purchase_qty'] = $this->nullableNum($row[23] ?? null);
                if ($hasTransferColumns) {
                    $transferIn = $this->nullableNum($row[24] ?? null);
                    $transferOut = $this->nullableNum($row[25] ?? null);
                }
                $offset = $hasTransferColumns ? 2 : 0;
                $attrs['out_of_date'] = $this->nullableDate($row[24 + $offset] ?? null);
                $attrs['out_qty'] = $this->nullableNum($row[25 + $offset] ?? null);
                $attrs['out_type'] = $this->nullableStr($row[26 + $offset] ?? null, 120);
            } else {
                $attrs['adjustment'] = $this->nullableNum($row[18] ?? null);
                $attrs['internal_purchase'] = $this->nullableStr($row[19] ?? null, 120);
                $attrs['opening_qty'] = $this->nullableNum($row[20] ?? null);
                $attrs['purchase_qty'] = $this->nullableNum($row[21] ?? null);
                if ($hasTransferColumns) {
                    $transferIn = $this->nullableNum($row[22] ?? null);
                    $transferOut = $this->nullableNum($row[23] ?? null);
                }
                $offset = $hasTransferColumns ? 2 : 0;
                $attrs['out_of_date'] = $this->nullableDate($row[22 + $offset] ?? null);
                $attrs['out_qty'] = $this->nullableNum($row[23 + $offset] ?? null);
                $attrs['out_type'] = $this->nullableStr($row[24 + $offset] ?? null, 120);
            }

            // Link to a branch UUID only when the name is unambiguous in this org.
            $attrs = $this->syncBranchFields($orgId, $attrs);

            if ($transferIn !== null) {
                $attrs['purchase_qty'] = (float) ($attrs['purchase_qty'] ?? 0) + (float) $transferIn;
            }
            if ($transferOut !== null) {
                $attrs['out_qty'] = (float) ($attrs['out_qty'] ?? 0) + (float) $transferOut;
            }
            $attrs['transfer_in_qty'] = null;
            $attrs['transfer_out_qty'] = null;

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
            if ($wasNew) {
                $imported++;
            }
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} diamond inventory row(s)",
        ]);
    }

    private function orgQuery()
    {
        return DiamondInventory::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('sort_order')
            ->orderBy('created_at');
    }

    private function filteredQuery(Request $request)
    {
        $query = $this->orgQuery();

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('item_code', 'like', "%{$search}%")
                    ->orWhere('item_name', 'like', "%{$search}%")
                    ->orWhere('item_category', 'like', "%{$search}%")
                    ->orWhere('item_group', 'like', "%{$search}%")
                    ->orWhere('smith_name', 'like', "%{$search}%")
                    ->orWhere('internal_purchase', 'like', "%{$search}%")
                    ->orWhere('out_type', 'like', "%{$search}%");
            });
        }

        if ($request->filled('branch')) {
            $branch = trim((string) $request->query('branch'));
            $query->where('internal_purchase', $branch);
        }

        // UUID filter: linked rows match exactly; unlinked legacy rows fall back to the shared name.
        if ($request->filled('branch_id')) {
            $branchId = trim((string) $request->query('branch_id'));
            $name = Branch::query()
                ->where('organization_id', $this->context->organizationId())
                ->where('id', $branchId)
                ->value('name');
            $query->where(function ($q) use ($branchId, $name) {
                $q->where('branch_id', $branchId);
                if ($name) {
                    $q->orWhere(function ($legacy) use ($name) {
                        $legacy->whereNull('branch_id')->where('internal_purchase', $name);
                    });
                }
            });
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

    /** branch_id is authoritative; internal_purchase mirrors the canonical name. */
    private function syncBranchFields(string $orgId, array $attrs): array
    {
        $branch = $this->resolveBranch($orgId, $attrs['branch_id'] ?? null, $attrs['internal_purchase'] ?? null);
        if ($branch) {
            $attrs['branch_id'] = $branch->id;
            $attrs['internal_purchase'] = $branch->name;
        }

        return $attrs;
    }

    /** all | in_stock | sold_out — transferred-out leftovers stay hidden in every mode. */
    private function stockViewMode(Request $request): string
    {
        $mode = strtolower(trim((string) $request->query('stock_view', '')));
        if (in_array($mode, ['all', 'in_stock', 'sold_out'], true)) {
            return $mode;
        }

        // Legacy query flags mapped to All.
        if (filter_var($request->query('include_sold', false), FILTER_VALIDATE_BOOLEAN)
            || filter_var($request->query('include_zero', false), FILTER_VALIDATE_BOOLEAN)) {
            return 'all';
        }

        return 'in_stock';
    }

    private function visibleInStockView(DiamondInventory $row, string $mode): bool
    {
        $inStock = $row->closing_qty === null || (float) $row->closing_qty > 0;
        $soldOut = ! $inStock && (float) ($row->out_qty ?? 0) > 0;

        return match ($mode) {
            'sold_out' => $soldOut,
            'all' => $inStock || $soldOut,
            default => $inStock,
        };
    }

    private function enrich(DiamondInventory $row): DiamondInventory
    {
        $code = trim((string) ($row->item_code ?? ''));
        $sum = $code !== '' ? ($this->giaPriceSums([$code])[$code] ?? null) : null;

        $adjustment = $this->latestAdjustments([$code])[$code] ?? null;

        return $row->withAdjustment($adjustment)->withGiaPrice($sum);
    }

    private function latestAdjustments(array $codes): array
    {
        $codes = array_values(array_unique(array_filter(array_map(
            fn ($code) => trim((string) $code),
            $codes
        ), fn ($code) => $code !== '')));
        if ($codes === []) {
            return [];
        }

        $rows = DiamondAdjustment::query()
            ->where('organization_id', $this->context->organizationId())
            ->whereIn('item_code', $codes)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->get();

        $latest = [];
        foreach ($rows as $row) {
            $latest[$row->item_code] ??= $row;
        }

        return $latest;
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
            'out_type',
        ] as $key) {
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
