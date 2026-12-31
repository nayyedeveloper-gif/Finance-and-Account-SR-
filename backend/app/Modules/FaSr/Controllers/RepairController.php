<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\DiamondAdjustment;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\GoldAdjustment;
use App\Modules\FaSr\Models\GoldInventory;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Models\PlatinumAdjustment;
use App\Modules\FaSr\Models\PlatinumInventory;
use App\Modules\FaSr\Models\Repair;
use App\Modules\FaSr\Support\GoldWeight;
use App\Modules\FaSr\Support\RepairStockSync;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class RepairController extends Controller
{
    private const TYPES = ['diamond', 'platinum', 'gold'];

    private const PREFIX = [
        'diamond' => 'DRPRS',
        'platinum' => 'PRPRS',
        'gold' => 'GRPRS',
    ];

    public function __construct(
        private OrganizationContext $context,
        private RepairStockSync $stockSync,
    ) {}

    public function index(Request $request)
    {
        $query = $this->orgQuery()->with('branch:id,name,mtl_shop_no');

        if ($request->filled('jewellery_type')) {
            $query->where('jewellery_type', $request->query('jewellery_type'));
        }
        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }
        if ($request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('repair_no', 'like', "%{$search}%")
                    ->orWhere('item_code', 'like', "%{$search}%")
                    ->orWhere('sr_voucher_no', 'like', "%{$search}%")
                    ->orWhere('item_category', 'like', "%{$search}%")
                    ->orWhere('seller_name', 'like', "%{$search}%");
            });
        }

        StaffStockBranch::applyLockedBranch($request, $query);

        $rows = $query->orderByDesc('repair_date')->orderByDesc('created_at')->get()
            ->map(fn (Repair $row) => $this->present($row));

        return response()->json(['success' => true, 'data' => $rows]);
    }

    public function show(Request $request, string $id)
    {
        $row = $this->orgQuery()->with('branch:id,name,mtl_shop_no')->findOrFail($id);
        $this->assertBranch($request, $row);

        return response()->json(['success' => true, 'data' => $this->present($row)]);
    }

    public function nextNo(Request $request)
    {
        $data = $request->validate([
            'jewellery_type' => ['required', Rule::in(self::TYPES)],
            'branch_id' => ['required', 'uuid'],
            'repair_date' => ['required', 'date'],
        ]);
        $branch = $this->branchFor($request, $data['branch_id']);

        return response()->json([
            'success' => true,
            'data' => ['repair_no' => $this->allocateRepairNo($data['jewellery_type'], $branch, $data['repair_date'])],
        ]);
    }

    public function itemCodes(Request $request)
    {
        $type = (string) $request->query('jewellery_type', '');
        $branchId = trim((string) $request->query('branch_id', ''));
        if (! in_array($type, self::TYPES, true)) {
            return response()->json(['success' => true, 'data' => []]);
        }

        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $branchId = $locked;
        }

        if ($branchId === '') {
            return response()->json(['success' => true, 'data' => []]);
        }

        $orgId = $this->context->organizationId();
        $query = $this->inventoryQuery($type)
            ->where('organization_id', $orgId)
            ->whereNotNull('item_code')
            ->where('item_code', '!=', '');
        StaffStockBranch::scopeInventoryQuery($query, $branchId, $orgId);

        $data = $query
            ->orderBy('item_code')
            ->orderByDesc('created_at')
            ->get(['item_code', 'item_name', 'item_group', 'item_category', 'opening_qty', 'purchase_qty', 'out_qty'])
            ->filter(fn ($row) => $this->inStock($row))
            ->unique(fn ($row) => trim((string) $row->item_code))
            ->values()
            ->map(fn ($row) => [
                'item_code' => trim((string) $row->item_code),
                'item_name' => $row->item_name,
                'item_group' => $row->item_group,
                'item_category' => $row->item_category,
            ]);

        return response()->json(['success' => true, 'data' => $data]);
    }

    public function lookup(Request $request)
    {
        $type = (string) $request->query('jewellery_type', '');
        $code = trim((string) $request->query('item_code', ''));
        $branchId = trim((string) $request->query('branch_id', ''));
        if (! in_array($type, self::TYPES, true) || $code === '') {
            return response()->json(['success' => true, 'data' => null]);
        }

        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $branchId = $locked;
        }

        $orgId = $this->context->organizationId();
        $master = ItemMaster::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->first();

        $stock = $this->stockRow($type, $orgId, $code, $branchId);
        $stock = $this->withCurrentStock($type, $orgId, $code, $stock);
        if (! $stock) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => $master ? 'Item code is not in stock' : 'Item code not found',
            ]);
        }

        return response()->json([
            'success' => true,
            'data' => $this->lookupPayload($type, $code, $master, $stock),
        ]);
    }

    public function store(Request $request)
    {
        $data = $this->validatedRegister($request);
        $data = $this->bindShopStock($data);
        $branch = $this->branchFor($request, $data['branch_id']);
        $data['organization_id'] = $this->context->organizationId();
        $data['status'] = 'registered';
        $data['repair_no'] = $this->allocateRepairNo($data['jewellery_type'], $branch, $data['repair_date']);
        $data = $this->normalizeWeights($data);
        $data = $this->roundRegisterNumbers($data);

        $row = Repair::query()->create($data);

        return response()->json([
            'success' => true,
            'data' => $this->present($row->fresh('branch:id,name,mtl_shop_no')),
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $this->assertBranch($request, $row);
        if ($row->status === 'finished') {
            throw ValidationException::withMessages([
                'status' => ['Finished repairs can only be changed from the Repair Finished form.'],
            ]);
        }

        $data = $this->validatedRegister($request, $row);
        $data = $this->bindShopStock($data, $row);
        unset($data['jewellery_type'], $data['branch_id']);
        $data = $this->normalizeWeights($data + ['jewellery_type' => $row->jewellery_type]);
        unset($data['jewellery_type']);
        $data = $this->roundRegisterNumbers($data);
        $row->update($data);

        return response()->json([
            'success' => true,
            'data' => $this->present($row->fresh('branch:id,name,mtl_shop_no')),
        ]);
    }

    public function finish(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $this->assertBranch($request, $row);

        $data = $request->validate([
            'finished_date' => ['required', 'date'],
            'finished_payload' => ['required', 'array'],
        ]);

        $payload = $this->normalizeFinished($row->jewellery_type, $data['finished_payload']);
        DB::transaction(function () use ($row, $data, $payload) {
            $row->update([
                'status' => 'finished',
                'finished_date' => $data['finished_date'],
                'finished_payload' => $payload,
                'total_charges' => $payload['total_charges'],
            ]);
            $this->stockSync->apply($row->fresh());
        });

        return response()->json([
            'success' => true,
            'data' => $this->present($row->fresh('branch:id,name,mtl_shop_no')),
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $this->assertBranch($request, $row);
        DB::transaction(function () use ($row) {
            $this->stockSync->revert($row);
            $row->delete();
        });

        return response()->json(['success' => true, 'data' => null]);
    }

    private function orgQuery()
    {
        return Repair::query()->where('organization_id', $this->context->organizationId());
    }

    private function assertBranch(Request $request, Repair $row): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if ($locked && $row->branch_id !== $locked) {
            abort(404);
        }
    }

    private function branchFor(Request $request, string $branchId): Branch
    {
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $branchId = $locked;
        }

        return Branch::query()
            ->where('organization_id', $this->context->organizationId())
            ->findOrFail($branchId);
    }

    private function validatedRegister(Request $request, ?Repair $existing = null): array
    {
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $request->merge(['branch_id' => $locked]);
        }

        foreach (['due_date', 'repair_reason', 'sr_voucher_no', 'seller_name', 'manager_name', 'accounts_ack', 'item_code'] as $field) {
            if ($request->input($field) === '') {
                $request->merge([$field => null]);
            }
        }

        $data = $request->validate([
            'jewellery_type' => [$existing ? 'sometimes' : 'required', Rule::in(self::TYPES)],
            'repair_type' => ['required', Rule::in(['shop', 'customer'])],
            'branch_id' => [$existing ? 'sometimes' : 'required', 'uuid'],
            'repair_date' => ['required', 'date'],
            'inventory_id' => ['nullable', 'uuid'],
            'item_code' => ['nullable', 'string', 'max:120'],
            'item_group' => ['nullable', 'string', 'max:120'],
            'item_category' => ['nullable', 'string', 'max:120'],
            'diamond_qty' => ['nullable', 'numeric'],
            'gem_qty' => ['nullable', 'numeric'],
            'diamond_carat' => ['nullable', 'numeric'],
            'gem_carat' => ['nullable', 'numeric'],
            'total_gram' => ['nullable', 'numeric'],
            'ready_to_sale_price' => ['nullable', 'numeric'],
            'ready_to_sale_gram' => ['nullable', 'numeric'],
            'kyat' => ['nullable', 'numeric'],
            'pe' => ['nullable', 'numeric'],
            'ywe' => ['nullable', 'numeric'],
            'gram' => ['nullable', 'numeric'],
            'sr_voucher_no' => ['nullable', 'string', 'max:120'],
            'repair_reason' => ['nullable', 'string', 'max:500'],
            'due_date' => ['nullable', 'date'],
            'seller_name' => ['nullable', 'string', 'max:120'],
            'manager_name' => ['nullable', 'string', 'max:120'],
            'accounts_ack' => ['nullable', 'string', 'max:120'],
        ]);

        if (($data['repair_type'] ?? $existing?->repair_type) === 'shop' && trim((string) ($data['item_code'] ?? '')) === '') {
            throw ValidationException::withMessages([
                'item_code' => ['Item code is required for a shop repair.'],
            ]);
        }

        return $data;
    }

    private function normalizeWeights(array $data): array
    {
        if (($data['jewellery_type'] ?? null) === 'gold') {
            $gram = GoldWeight::gramOf(
                $this->num($data['kyat'] ?? null),
                $this->num($data['pe'] ?? null),
                $this->num($data['ywe'] ?? null),
            );
            if ($gram !== null) {
                $data['gram'] = $gram;
            }
        }

        return $data;
    }

    private function roundRegisterNumbers(array $data): array
    {
        foreach (['diamond_qty', 'gem_qty', 'diamond_carat', 'gem_carat', 'ready_to_sale_price'] as $field) {
            if (array_key_exists($field, $data)) {
                $data[$field] = $this->round2($this->num($data[$field]));
            }
        }
        foreach (['total_gram', 'ready_to_sale_gram', 'kyat', 'pe', 'ywe', 'gram'] as $field) {
            if (array_key_exists($field, $data)) {
                $data[$field] = $this->num($data[$field]);
            }
        }

        return $data;
    }

    private function round2(?float $value): ?float
    {
        return $value === null ? null : round($value, 2);
    }

    private function allocateRepairNo(string $type, Branch $branch, string $date): string
    {
        $shop = $this->shopNumber($branch);
        if ($shop === null) {
            throw ValidationException::withMessages([
                'branch_id' => ['This branch has no shop number for the repair number.'],
            ]);
        }

        $stamp = date('my', strtotime($date));
        $prefix = self::PREFIX[$type].$shop.'-'.$stamp.' ';
        $last = Repair::withTrashed()
            ->where('organization_id', $this->context->organizationId())
            ->where('repair_no', 'like', $prefix.'%')
            ->orderByDesc('repair_no')
            ->value('repair_no');
        $seq = 1;
        if (is_string($last) && preg_match('/(\d+)$/', $last, $m)) {
            $seq = ((int) $m[1]) + 1;
        }

        return $prefix.str_pad((string) $seq, 3, '0', STR_PAD_LEFT);
    }

    private function shopNumber(Branch $branch): ?int
    {
        $label = trim((string) ($branch->mtl_shop_no ?: $branch->name));
        $ascii = strtr($label, [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
        if (! preg_match('/\d+/', $ascii, $m)) {
            return null;
        }

        return (int) $m[0];
    }

    private function inventoryQuery(string $type)
    {
        return match ($type) {
            'platinum' => PlatinumInventory::query(),
            'gold' => GoldInventory::query(),
            default => DiamondInventory::query(),
        };
    }

    /** In Stock on Stock Inventory: closing qty is present and above zero. */
    private function inStock(DiamondInventory|GoldInventory|PlatinumInventory $row): bool
    {
        return $row->closing_qty !== null && (float) $row->closing_qty > 0;
    }

    private function stockRow(string $type, string $orgId, string $code, string $branchId)
    {
        $query = $this->inventoryQuery($type)
            ->where('organization_id', $orgId)
            ->where('item_code', $code);
        if ($branchId !== '') {
            StaffStockBranch::scopeInventoryQuery($query, $branchId, $orgId);
        }

        return $query->orderByDesc('created_at')->get()->first(fn ($row) => $this->inStock($row));
    }

    /**
     * Shop repairs may only use an item that is currently in stock at the repair branch.
     * An existing register keeps its own item when that item has since left stock.
     *
     * @param  array<string, mixed>  $data
     * @return array<string, mixed>
     */
    private function bindShopStock(array $data, ?Repair $existing = null): array
    {
        $repairType = $data['repair_type'] ?? $existing?->repair_type;
        if ($repairType !== 'shop') {
            return $data;
        }

        $type = (string) ($data['jewellery_type'] ?? $existing?->jewellery_type);
        $code = trim((string) ($data['item_code'] ?? $existing?->item_code));
        $branchId = (string) ($data['branch_id'] ?? $existing?->branch_id);
        $sameItem = $existing
            && $existing->repair_type === 'shop'
            && trim((string) $existing->item_code) === $code
            && (string) $existing->branch_id === $branchId;

        if ($sameItem) {
            $data['inventory_id'] = $existing->inventory_id;
            $data['item_code'] = $existing->item_code;

            return $data;
        }

        $stock = $this->stockRow($type, (string) $this->context->organizationId(), $code, $branchId);
        if (! $stock) {
            throw ValidationException::withMessages([
                'item_code' => ['Select an item code that is in stock.'],
            ]);
        }

        $data['inventory_id'] = $stock->id;
        $data['item_code'] = trim((string) $stock->item_code);

        return $data;
    }

    private function withCurrentStock(string $type, string $orgId, string $code, $stock)
    {
        if (! $stock) {
            return null;
        }

        if ($type === 'diamond' && $stock instanceof DiamondInventory) {
            $gia = GiaPrice::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->get()
                ->sum(fn (GiaPrice $entry) => (float) ($entry->price ?? 0));
            $adjustment = DiamondAdjustment::query()
                ->where('organization_id', $orgId)
                ->where('inventory_id', $stock->id)
                ->orderByDesc('adjustment_date')
                ->orderByDesc('created_at')
                ->first();

            return $stock->withAdjustment($adjustment)->withGiaPrice($gia ?: null);
        }

        if ($type === 'platinum' && $stock instanceof PlatinumInventory) {
            $adjustment = PlatinumAdjustment::query()
                ->where('organization_id', $orgId)
                ->where('inventory_id', $stock->id)
                ->orderByDesc('adjustment_date')
                ->orderByDesc('created_at')
                ->first();

            return $stock->withAdjustment($adjustment);
        }

        if ($type === 'gold' && $stock instanceof GoldInventory) {
            $adjustment = GoldAdjustment::query()
                ->where('organization_id', $orgId)
                ->where('inventory_id', $stock->id)
                ->orderByDesc('adjustment_date')
                ->orderByDesc('created_at')
                ->first();

            return $stock->withAdjustment($adjustment);
        }

        return $stock;
    }

    private function lookupPayload(string $type, string $code, ?ItemMaster $master, $stock): array
    {
        $payload = [
            'inventory_id' => $stock?->id,
            'item_code' => $code,
            'item_group' => $stock?->item_group ?: $master?->item_group,
            'item_category' => $stock?->item_category ?: $master?->item_category,
            'diamond_qty' => null,
            'gem_qty' => null,
            'diamond_carat' => null,
            'gem_carat' => null,
            'total_gram' => null,
            'ready_to_sale_price' => null,
            'ready_to_sale_gram' => null,
            'kyat' => null,
            'pe' => null,
            'ywe' => null,
            'gram' => null,
        ];

        if ($type === 'diamond') {
            $payload['diamond_qty'] = $stock?->diamond_qty ?? $master?->dia_qty;
            $payload['gem_qty'] = $stock?->gem_qty ?? $master?->gems_qty;
            $payload['diamond_carat'] = $stock?->diamond_carat ?? $master?->diamond_carat;
            $payload['gem_carat'] = $stock?->gem_carat ?? $master?->gems_carat;
            $payload['total_gram'] = $stock?->total_gram ?? $master?->total_gram;
            $payload['ready_to_sale_price'] = $stock?->ready_to_sale_price ?? $master?->ready_to_sale_price ?? $master?->original_price;
        } elseif ($type === 'platinum') {
            $payload['ready_to_sale_gram'] = $stock?->ready_to_sale_gram ?? $master?->total_gram;
        } else {
            $payload['kyat'] = $stock?->update_kyat ?? $stock?->original_kyat;
            $payload['pe'] = $stock?->update_pe ?? $stock?->original_pe;
            $payload['ywe'] = $stock?->update_ywe ?? $stock?->original_ywe;
            $payload['gram'] = $stock?->update_gram ?? $master?->total_gram;
            $payload['ready_to_sale_gram'] = $stock?->update_gram ?? $master?->total_gram;
        }

        return $payload;
    }

    private function normalizeFinished(string $type, array $payload): array
    {
        $charges = [];
        foreach (($payload['charges'] ?? []) as $line) {
            if (! is_array($line)) {
                continue;
            }
            $gram = $this->num($line['gram'] ?? null);
            $price = $this->round2($this->num($line['gram_price'] ?? null));
            $amount = $this->round2($this->num($line['amount'] ?? null));
            $kyat = $this->num($line['kyat'] ?? null);
            $pe = $this->num($line['pe'] ?? null);
            $ywe = $this->num($line['ywe'] ?? null);
            $goldPrice = $this->round2($this->num($line['gold_price'] ?? null));
            if ($type === 'gold' && ($kyat !== null || $pe !== null || $ywe !== null)) {
                $gram = GoldWeight::gramOf($kyat, $pe, $ywe);
            }
            if ($type !== 'gold' && $gram !== null && $price !== null) {
                $amount = $this->round2($gram * $price);
            } elseif (($line['formula'] ?? null) === 'gram_price') {
                $amount = null;
            }
            if ($type === 'gold') {
                $kyatTotal = GoldWeight::kyatTotalOf($kyat, $pe, $ywe);
                if ($kyatTotal !== null && $goldPrice !== null) {
                    $amount = $this->round2($kyatTotal * $goldPrice);
                } elseif (($line['formula'] ?? null) === 'gold_price') {
                    $amount = null;
                }
            }
            $charges[] = [
                'key' => (string) ($line['key'] ?? ''),
                'gram' => $gram,
                'gram_price' => $price,
                'amount' => $amount,
                'kyat' => $kyat,
                'pe' => $pe,
                'ywe' => $ywe,
                'gold_price' => $goldPrice,
                'formula' => $line['formula'] ?? null,
            ];
        }

        $wastage = [];
        foreach (($payload['wastage'] ?? []) as $line) {
            if (! is_array($line)) {
                continue;
            }
            $wastage[] = [
                'key' => (string) ($line['key'] ?? ''),
                'gram' => $this->num($line['gram'] ?? null),
            ];
        }

        $scrap = [];
        foreach (($payload['scrap'] ?? []) as $line) {
            if (! is_array($line)) {
                continue;
            }
            $kyat = $this->num($line['kyat'] ?? null);
            $pe = $this->num($line['pe'] ?? null);
            $ywe = $this->num($line['ywe'] ?? null);
            $gram = $this->num($line['gram'] ?? null) ?? GoldWeight::gramOf($kyat, $pe, $ywe);
            $scrap[] = [
                'label' => (string) ($line['label'] ?? ''),
                'gram' => $gram,
                'kyat' => $kyat,
                'pe' => $pe,
                'ywe' => $ywe,
            ];
        }

        $total = 0.0;
        foreach ($charges as $line) {
            $total += (float) ($line['amount'] ?? 0);
        }
        $wastageTotal = 0.0;
        foreach ($wastage as $line) {
            $wastageTotal += (float) ($line['gram'] ?? 0);
        }

        return [
            'charges' => $charges,
            'wastage' => $wastage,
            'scrap' => $scrap,
            'total_charges' => $this->round2($total),
            'total_wastage' => $wastageTotal,
        ];
    }

    private function present(Repair $row): array
    {
        $data = $row->toArray();
        $data['branch_label'] = $row->branch?->mtl_shop_no ?: $row->branch?->name;
        $data['repair_date'] = optional($row->repair_date)?->format('Y-m-d');
        $data['due_date'] = optional($row->due_date)?->format('Y-m-d');
        $data['finished_date'] = optional($row->finished_date)?->format('Y-m-d');

        return $data;
    }

    private function num(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }

        return (float) $value;
    }
}
