<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\StockItem;
use App\Modules\FaSr\Services\StockImportExportService;
use App\Modules\FaSr\StockTypes;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Storage;
use Symfony\Component\HttpFoundation\StreamedResponse;

class StockItemController extends Controller
{
    public function __construct(
        private OrganizationContext $context,
        private StockImportExportService $importExport,
    ) {}

    public function stockTypes()
    {
        return response()->json([
            'success' => true,
            'data' => StockTypes::all(),
        ]);
    }

    public function index(Request $request, string $stock)
    {
        $this->assertStock($stock);

        $query = StockItem::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('stock_type', $stock);

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('item_code', 'like', "%{$search}%")
                    ->orWhere('item_name', 'like', "%{$search}%")
                    ->orWhere('item_category', 'like', "%{$search}%")
                    ->orWhere('customer_name', 'like', "%{$search}%")
                    ->orWhere('voucher_no', 'like', "%{$search}%")
                    ->orWhere('branch', 'like', "%{$search}%");
            });
        }

        $valueColumn = $this->closingValueColumn($stock);
        $qtyColumn = $stock === 'ac' ? 'gs_gram' : 'closing_qty'; // AC: Purchase Gram
        $summary = [
            'total_items' => (clone $query)->count(),
            'closing_qty' => (float) ((clone $query)->sum($qtyColumn) ?? 0),
            'closing_value' => (float) ((clone $query)->sum($valueColumn) ?? 0),
            'value_field' => $valueColumn,
            'qty_field' => $qtyColumn,
        ];

        $perPage = min(100, max(10, (int) $request->query('per_page', 25)));
        $paginator = $query
            ->orderByDesc('register_date')
            ->orderBy('item_code')
            ->paginate($perPage);

        $payload = $paginator->toArray();
        $payload['summary'] = $summary;

        return response()->json([
            'success' => true,
            'data' => $payload,
        ]);
    }

    public function show(string $stock, string $id)
    {
        $this->assertStock($stock);

        $item = $this->findItem($stock, $id);

        return response()->json([
            'success' => true,
            'data' => $item,
        ]);
    }

    public function store(Request $request, string $stock)
    {
        $this->assertStock($stock, requireAvailable: true);

        $validated = $this->validatePayload($request);

        $item = StockItem::create([
            ...$validated,
            'organization_id' => $this->context->organizationId(),
            'stock_type' => $stock,
        ]);

        return response()->json([
            'success' => true,
            'data' => $item,
            'message' => 'Stock item created',
        ], 201);
    }

    public function update(Request $request, string $stock, string $id)
    {
        $this->assertStock($stock, requireAvailable: true);

        $item = $this->findItem($stock, $id);
        $validated = $this->validatePayload($request, partial: true);
        $item->update($validated);

        return response()->json([
            'success' => true,
            'data' => $item->fresh(),
            'message' => 'Stock item updated',
        ]);
    }

    public function destroy(string $stock, string $id)
    {
        $this->assertStock($stock, requireAvailable: true);

        $item = $this->findItem($stock, $id);
        $item->delete();

        return response()->json([
            'success' => true,
            'message' => 'Stock item deleted',
        ]);
    }

    public function export(Request $request, string $stock): StreamedResponse
    {
        $this->assertStock($stock, requireAvailable: true);

        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        return $this->importExport->export(
            $stock,
            $this->context->organizationId(),
            $format,
        );
    }

    public function import(Request $request, string $stock)
    {
        $this->assertStock($stock, requireAvailable: true);

        $validated = $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:10240'],
            'fresh' => ['sometimes', 'boolean'],
        ]);

        $fresh = $request->boolean('fresh', false);
        $uploaded = $validated['file'];
        $ext = strtolower($uploaded->getClientOriginalExtension() ?: 'xlsx');
        $tmp = $uploaded->storeAs(
            'fa_sr/imports',
            $stock.'_'.now()->format('Ymd_His').'.'.$ext
        );
        $path = Storage::path($tmp);

        try {
            $result = $this->importExport->import(
                $stock,
                $this->context->organizationId(),
                $path,
                $fresh,
            );
        } finally {
            if ($tmp) {
                Storage::delete($tmp);
            }
        }

        return response()->json([
            'success' => true,
            'data' => $result,
            'message' => "Imported {$result['imported']} item(s)",
        ]);
    }

    private function findItem(string $stock, string $id): StockItem
    {
        return StockItem::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('stock_type', $stock)
            ->findOrFail($id);
    }

    private function assertStock(string $stock, bool $requireAvailable = false): void
    {
        if (! StockTypes::isValid($stock)) {
            abort(404, 'Unknown stock type');
        }

        if ($requireAvailable && ! StockTypes::isAvailable($stock)) {
            abort(422, 'This stock type is not available yet');
        }
    }

    /** Column used as inventory value for summary cards. */
    private function closingValueColumn(string $stock): string
    {
        return match ($stock) {
            'platinum' => 'pt_amount',
            'gold', 'gold_shan_shan' => 'purchase_amount',
            'ac' => 'w_gram', // Opening Gram total
            default => 'closing_amount',
        };
    }

    private function validatePayload(Request $request, bool $partial = false): array
    {
        $required = $partial ? ['sometimes', 'required'] : ['required'];

        return $request->validate([
            'register_date' => ['nullable', 'date'],
            'item_code' => [...$required, 'string', 'max:100'],
            'goldsmith_date' => ['nullable', 'date'],
            'item_category' => ['nullable', 'string', 'max:120'],
            'item_name' => ['nullable', 'string', 'max:255'],
            'diamond_gem' => ['nullable', 'string', 'max:80'],
            'new_return' => ['nullable', 'string', 'max:80'],
            'smith_name' => ['nullable', 'string', 'max:120'],
            'original_density' => ['nullable', 'string', 'max:120'],
            'density' => ['nullable', 'string', 'max:120'],
            'gem_pieces' => ['nullable', 'numeric'],
            'gem_value' => ['nullable', 'numeric'],
            'item_type' => ['nullable', 'string', 'max:120'],
            'colour' => ['nullable', 'string', 'max:80'],
            'every_long_string_ring' => ['nullable', 'string', 'max:120'],
            'dia_qty' => ['nullable', 'numeric'],
            'gems_qty' => ['nullable', 'numeric'],
            'diamond_carat' => ['nullable', 'numeric'],
            'gems_carat' => ['nullable', 'numeric'],
            'gram' => ['nullable', 'numeric'],
            'repair' => ['nullable', 'numeric'],
            'repair_finish_gram' => ['nullable', 'numeric'],
            'w_k' => ['nullable', 'numeric'],
            'w_p' => ['nullable', 'numeric'],
            'w_y' => ['nullable', 'numeric'],
            'w_gram' => ['nullable', 'numeric'],
            'gs_k' => ['nullable', 'numeric'],
            'gs_p' => ['nullable', 'numeric'],
            'gs_y' => ['nullable', 'numeric'],
            'gs_gram' => ['nullable', 'numeric'],
            'ws_k' => ['nullable', 'numeric'],
            'ws_p' => ['nullable', 'numeric'],
            'ws_y' => ['nullable', 'numeric'],
            'ws_gram' => ['nullable', 'numeric'],
            'sa_k' => ['nullable', 'numeric'],
            'sa_p' => ['nullable', 'numeric'],
            'sa_y' => ['nullable', 'numeric'],
            'sa_gram' => ['nullable', 'numeric'],
            'sa2_k' => ['nullable', 'numeric'],
            'sa2_p' => ['nullable', 'numeric'],
            'sa2_y' => ['nullable', 'numeric'],
            'sa2_gram' => ['nullable', 'numeric'],
            'goldsmith_fee' => ['nullable', 'numeric'],
            'lakka_fee' => ['nullable', 'numeric'],
            'sales_fee' => ['nullable', 'numeric'],
            'purchase_gold_price' => ['nullable', 'numeric'],
            'purchase_amount' => ['nullable', 'numeric'],
            'original_price' => ['nullable', 'numeric'],
            'gia_price' => ['nullable', 'numeric'],
            'ready_to_sale_price' => ['nullable', 'numeric'],
            'branch' => ['nullable', 'string', 'max:180'],
            'branch_prefix' => ['nullable', 'string', 'max:80'],
            'rang' => ['nullable', 'string', 'max:80'],
            'opening' => ['nullable', 'numeric'],
            'purchase' => ['nullable', 'numeric'],
            'inventory_out' => ['nullable', 'numeric'],
            'sale_date' => ['nullable', 'date'],
            'voucher_no' => ['nullable', 'string', 'max:80'],
            'purchase_vr' => ['nullable', 'string', 'max:80'],
            'customer_name' => ['nullable', 'string', 'max:180'],
            'nrc_no' => ['nullable', 'string', 'max:80'],
            'phone_number' => ['nullable', 'string', 'max:60'],
            'address' => ['nullable', 'string', 'max:255'],
            'closing_qty' => ['nullable', 'numeric'],
            'closing_gram' => ['nullable', 'numeric'],
            'pt_amount' => ['nullable', 'numeric'],
            'closing_amount' => ['nullable', 'numeric'],
            'purchase_supplier' => ['nullable', 'string', 'max:180'],
            'gs_date' => ['nullable', 'date'],
            'remark' => ['nullable', 'string'],
            'dial_box_fee' => ['nullable', 'numeric'],
            'gender_wear' => ['nullable', 'string', 'max:80'],
        ]);
    }
}
