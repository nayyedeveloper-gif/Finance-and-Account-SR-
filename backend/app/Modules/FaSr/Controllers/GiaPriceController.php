<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Support\StaffEditWindow;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class GiaPriceController extends Controller
{
    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $query = $this->orgQuery();

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('item_code', 'like', "%{$search}%")
                    ->orWhere('item_category', 'like', "%{$search}%")
                    ->orWhereHas('cards', function ($cq) use ($search) {
                        $cq->where('gia_report_number', 'like', "%{$search}%")
                            ->orWhere('colour_grade', 'like', "%{$search}%")
                            ->orWhere('clarity_grade', 'like', "%{$search}%")
                            ->orWhere('cut_grade', 'like', "%{$search}%");
                    });
            });
        }

        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $codes = $this->staffBranchItemCodes($locked);
            $query->whereIn('item_code', $codes === [] ? ['__none__'] : $codes);
        }

        $rows = $query->get()->each(fn (GiaPrice $row) => $this->hydrateCardParents($row));

        return response()->json([
            'success' => true,
            'data' => $rows,
        ]);
    }

    /**
     * Lookups against Item Master by Item Code.
     *
     * C = item_category
     * E = total_gram
     * Y = original_price (ဘေးစိန်ဖိုး)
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

        $row = ItemMaster::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('item_code', $code)
            ->first();

        if (! $row) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => 'Item code not found in Item Master',
            ]);
        }

        $locked = StaffStockBranch::lockedId($request);
        if ($locked && ! $this->itemCodeAtStaffBranch($code, $locked)) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => 'Item code is not in stock at your assigned branch',
            ]);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'item_code' => $row->item_code,
                'item_category' => $row->item_category,
                'total_gram' => $row->total_gram,
                'side_diamond_value' => $row->original_price,
            ],
        ]);
    }

    public function show(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $locked = StaffStockBranch::lockedId($request);
        if ($locked && ! $this->itemCodeAtStaffBranch((string) ($row->item_code ?? ''), $locked)) {
            abort(403, 'You can only work with GIA prices for items in stock at your assigned branch.');
        }
        $this->hydrateCardParents($row);

        return response()->json([
            'success' => true,
            'data' => $row,
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request);
        $this->assertStaffItemCode($request, $validated['item_code'] ?? null);
        $maxSort = (int) $this->orgQuery()->max('sort_order');

        $row = DB::transaction(function () use ($orgId, $validated, $maxSort) {
            $entry = GiaPrice::create([
                'organization_id' => $orgId,
                'sort_order' => $validated['sort_order'] ?? ($maxSort + 10),
                'register_date' => $validated['register_date'] ?? null,
                'item_code' => $validated['item_code'] ?? null,
                'item_category' => $validated['item_category'] ?? null,
                'qty' => $validated['qty'] ?? null,
                'total_gram' => $validated['total_gram'] ?? null,
                'side_diamond_value' => $validated['side_diamond_value'] ?? null,
            ]);

            $cards = $validated['cards'] ?? [['sort_order' => 10]];
            foreach (array_values($cards) as $i => $card) {
                $entry->cards()->create([
                    ...$this->cardAttributes($card),
                    'sort_order' => $card['sort_order'] ?? (($i + 1) * 10),
                ]);
            }

            return $entry->fresh();
        });

        $this->hydrateCardParents($row);
        $this->syncInventoryOriginalPrice($row);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'GIA price row created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $this->assertStaffItemCode($request, $row->item_code);
        StaffEditWindow::assertEditable($request, $row->created_at);
        $validated = $this->validatePayload($request);
        $this->assertStaffItemCode($request, $validated['item_code'] ?? null);

        DB::transaction(function () use ($row, $validated) {
            $row->update([
                'sort_order' => $validated['sort_order'] ?? $row->sort_order,
                'register_date' => $validated['register_date'] ?? null,
                'item_code' => $validated['item_code'] ?? null,
                'item_category' => $validated['item_category'] ?? null,
                'qty' => $validated['qty'] ?? null,
                'total_gram' => $validated['total_gram'] ?? null,
                'side_diamond_value' => $validated['side_diamond_value'] ?? null,
            ]);

            if (array_key_exists('cards', $validated)) {
                $keptIds = [];
                foreach (array_values($validated['cards'] ?? []) as $i => $card) {
                    $attrs = [
                        ...$this->cardAttributes($card),
                        'sort_order' => $card['sort_order'] ?? (($i + 1) * 10),
                    ];
                    if (! empty($card['id'])) {
                        $existing = $row->cards()->whereKey($card['id'])->first();
                        if ($existing) {
                            $existing->update($attrs);
                            $keptIds[] = $existing->id;

                            continue;
                        }
                    }
                    $created = $row->cards()->create($attrs);
                    $keptIds[] = $created->id;
                }
                $row->cards()->whereNotIn('id', $keptIds)->delete();
            }
        });

        $fresh = $row->fresh();
        $this->hydrateCardParents($fresh);
        $this->syncInventoryOriginalPrice($fresh);

        return response()->json([
            'success' => true,
            'data' => $fresh,
            'message' => 'GIA price row updated',
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        $this->assertStaffItemCode($request, $row->item_code);
        $row->delete();

        return response()->json([
            'success' => true,
            'message' => 'GIA price row deleted',
        ]);
    }

    private function orgQuery()
    {
        return GiaPrice::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('sort_order')
            ->orderBy('created_at');
    }

    /** @return list<string> */
    private function staffBranchItemCodes(string $branchId): array
    {
        $orgId = $this->context->organizationId();
        $q = DiamondInventory::query()->where('organization_id', $orgId);
        StaffStockBranch::scopeInventoryQuery($q, $branchId, $orgId);

        return $q->pluck('item_code')
            ->map(fn ($c) => trim((string) $c))
            ->filter()
            ->unique()
            ->values()
            ->all();
    }

    private function itemCodeAtStaffBranch(string $code, string $branchId): bool
    {
        $code = trim($code);
        if ($code === '') {
            return false;
        }
        $orgId = $this->context->organizationId();
        $q = DiamondInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code);
        StaffStockBranch::scopeInventoryQuery($q, $branchId, $orgId);

        return $q->exists();
    }

    private function assertStaffItemCode(Request $request, ?string $itemCode): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if (! $locked) {
            return;
        }
        $code = trim((string) ($itemCode ?? ''));
        if ($code === '' || ! $this->itemCodeAtStaffBranch($code, $locked)) {
            throw ValidationException::withMessages([
                'item_code' => ['You can only work with GIA prices for items in stock at your assigned branch.'],
            ]);
        }
    }

    private function hydrateCardParents(GiaPrice $row): void
    {
        foreach ($row->cards as $card) {
            $card->setRelation('giaPrice', $row);
        }
    }

    /**
     * GIA lookup fills ဘေးစိန်ဖိုး from Item Master. Inventory rows imported
     * without Original Price should pick that amount up when the GIA row is saved,
     * so Ready to Sale and Closing Amount include it.
     */
    private function syncInventoryOriginalPrice(GiaPrice $row): void
    {
        $code = trim((string) ($row->item_code ?? ''));
        if ($code === '') {
            return;
        }

        $price = $row->side_diamond_value;
        if ($price === null) {
            $price = ItemMaster::query()
                ->where('organization_id', $this->context->organizationId())
                ->where('item_code', $code)
                ->value('original_price');
        }
        if ($price === null) {
            return;
        }

        DiamondInventory::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('item_code', $code)
            ->whereNull('original_price')
            ->update(['original_price' => $price]);
    }

    private function validatePayload(Request $request): array
    {
        $validated = $request->validate([
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:999999'],
            'register_date' => ['nullable', 'date'],
            'item_code' => ['nullable', 'string', 'max:120'],
            'item_category' => ['nullable', 'string', 'max:120'],
            'qty' => ['nullable', 'numeric'],
            'total_gram' => ['nullable', 'numeric'],
            'side_diamond_value' => ['nullable', 'numeric'],
            'cards' => ['nullable', 'array'],
            'cards.*.id' => ['nullable', 'uuid'],
            'cards.*.sort_order' => ['nullable', 'integer', 'min:0', 'max:999999'],
            'cards.*.gia_card_qty' => ['nullable', 'numeric'],
            'cards.*.gia_date' => ['nullable', 'date'],
            'cards.*.gia_report_number' => ['nullable', 'string', 'max:120'],
            'cards.*.carat_weight' => ['nullable', 'numeric'],
            'cards.*.colour_grade' => ['nullable', 'string', 'max:40'],
            'cards.*.clarity_grade' => ['nullable', 'string', 'max:40'],
            'cards.*.cut_grade' => ['nullable', 'string', 'max:40'],
            'cards.*.rapaport_dia_price' => ['nullable', 'numeric'],
            'cards.*.dollar_price' => ['nullable', 'numeric'],
            'cards.*.pe16_price' => ['nullable', 'numeric'],
            'cards.*.gold_value_minus' => ['nullable', 'numeric'],
            'cards.*.other_plus' => ['nullable', 'numeric'],
        ]);

        foreach (['item_code', 'item_category'] as $key) {
            if (array_key_exists($key, $validated)) {
                $v = trim((string) ($validated[$key] ?? ''));
                $validated[$key] = $v === '' ? null : $v;
            }
        }

        if (isset($validated['cards']) && is_array($validated['cards'])) {
            foreach ($validated['cards'] as &$card) {
                foreach (['gia_report_number', 'colour_grade', 'clarity_grade', 'cut_grade'] as $key) {
                    if (array_key_exists($key, $card)) {
                        $v = trim((string) ($card[$key] ?? ''));
                        $card[$key] = $v === '' ? null : $v;
                    }
                }
            }
            unset($card);
        }

        return $validated;
    }

    /** @param  array<string, mixed>  $card */
    private function cardAttributes(array $card): array
    {
        return [
            'gia_card_qty' => $card['gia_card_qty'] ?? null,
            'gia_date' => $card['gia_date'] ?? null,
            'gia_report_number' => $card['gia_report_number'] ?? null,
            'carat_weight' => $card['carat_weight'] ?? null,
            'colour_grade' => $card['colour_grade'] ?? null,
            'clarity_grade' => $card['clarity_grade'] ?? null,
            'cut_grade' => $card['cut_grade'] ?? null,
            'rapaport_dia_price' => $card['rapaport_dia_price'] ?? null,
            'dollar_price' => $card['dollar_price'] ?? null,
            'pe16_price' => $card['pe16_price'] ?? null,
            'gold_value_minus' => $card['gold_value_minus'] ?? null,
            'other_plus' => $card['other_plus'] ?? null,
        ];
    }
}
