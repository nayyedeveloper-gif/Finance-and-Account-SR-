<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\AdvancePayment;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GoldAcInventory;
use App\Modules\FaSr\Models\GoldInventory;
use App\Modules\FaSr\Models\GoldNkInventory;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Models\PlatinumInventory;
use App\Modules\FaSr\Models\SaleAdvanceLine;
use App\Modules\FaSr\Models\SaleAdvanceVoucher;
use App\Modules\FaSr\Support\AccessoryStockService;
use App\Modules\FaSr\Support\AdvancePaymentService;
use App\Modules\FaSr\Support\GoldAcItemCode;
use App\Modules\FaSr\Support\GoldWeight;
use App\Modules\FaSr\Support\SaleAdvanceService;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Go-live Opening tabs other than Cash Book rows.
 * Stock writes inventory opening quantities. Advance Payment and Sale Advance
 * record outstanding balances without posting cash again.
 */
class OpeningSetupController extends Controller
{
    private const METALS = ['diamond', 'platinum', 'gold', 'gold-ac', 'gold-nk', 'accessories'];

    public function __construct(
        private OrganizationContext $context,
        private AccessoryStockService $accessories,
        private AdvancePaymentService $advances,
        private SaleAdvanceService $saleAdvances,
    ) {}

    public function stockIndex(Request $request)
    {
        $metal = $this->metal($request->query('metal', 'diamond'));
        $orgId = $this->context->organizationId();
        $locked = StaffStockBranch::lockedId($request);
        $branchId = $locked ?: trim((string) $request->query('branch_id', ''));
        $search = trim((string) $request->query('search', ''));

        if ($metal === 'accessories') {
            if ($branchId === '') {
                return response()->json([
                    'success' => true,
                    'data' => [
                        'metal' => $metal,
                        'branch_required' => true,
                        'rows' => [],
                        'summary' => ['items' => 0, 'opening_qty' => 0],
                    ],
                ]);
            }
            $this->accessories->ensureCatalog($orgId);
            $rows = collect($this->accessories->balanceRows($orgId, $branchId, null, null, $search ?: null))
                ->map(fn (array $row) => [
                    'id' => $row['id'],
                    'metal' => 'accessories',
                    'item_code' => $row['item_code'],
                    'item_name' => $row['item_name'],
                    'branch_id' => $branchId,
                    'branch_name' => $this->branchLabel($orgId, $branchId),
                    'opening_qty' => (float) $row['opening_balance'],
                    'weight' => null,
                    'closing_qty' => (float) $row['closing_balance'],
                    'can_delete' => (float) $row['opening_balance'] != 0.0,
                ])
                ->filter(fn (array $row) => (float) $row['opening_qty'] != 0.0)
                ->values();
        } else {
            $rows = $this->jewelleryQuery($metal, $orgId, $request, $branchId, $search)
                ->get()
                ->filter(fn (Model $row) => (float) ($row->opening_qty ?? 0) > 0)
                ->map(fn (Model $row) => $this->serializeStock($metal, $row, $orgId))
                ->values();
        }

        return response()->json([
            'success' => true,
            'data' => [
                'metal' => $metal,
                'branch_required' => false,
                'rows' => $rows,
                'summary' => [
                    'items' => $rows->count(),
                    'opening_qty' => round($rows->sum(fn ($row) => (float) $row['opening_qty']), 4),
                ],
            ],
        ]);
    }

    public function stockStore(Request $request)
    {
        $orgId = $this->context->organizationId();
        $metal = $this->metal($request->input('metal'));
        $data = $this->validateStock($request, $orgId, $metal);
        StaffStockBranch::forceValidatedBranch($request, $data);

        $row = DB::transaction(function () use ($orgId, $metal, $data) {
            if ($metal === 'accessories') {
                $item = $this->accessories->itemByCode($orgId, $data['item_code']);
                $this->accessories->setOpening(
                    $orgId,
                    $item,
                    $data['branch_id'],
                    (float) $data['opening_qty'],
                    $data['opening_date'] ?? null,
                );

                return ['id' => $item->id, 'metal' => 'accessories'];
            }

            $existing = $this->findActiveJewellery($metal, $orgId, $data['item_code'], $data['branch_id']);
            if ($existing) {
                $this->applyJewelleryOpening($metal, $existing, $data);

                return $this->serializeStock($metal, $existing->fresh(), $orgId);
            }

            $created = $this->createJewelleryOpening($metal, $orgId, $data);

            return $this->serializeStock($metal, $created, $orgId);
        });

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'Stock opening saved',
        ], 201);
    }

    public function stockUpdate(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $metal = $this->metal($request->input('metal'));
        $data = $this->validateStock($request, $orgId, $metal, updating: true);
        StaffStockBranch::forceValidatedBranch($request, $data);

        $saved = DB::transaction(function () use ($orgId, $metal, $id, $data, $request) {
            if ($metal === 'accessories') {
                $branchId = $data['branch_id'] ?? StaffStockBranch::lockedId($request);
                if (! $branchId) {
                    throw ValidationException::withMessages([
                        'branch_id' => ['Select a branch before saving accessory opening quantities.'],
                    ]);
                }
                StaffStockBranch::abortUnlessBranchAllowed($request, $branchId);
                $item = $this->accessories->itemByCode($orgId, $data['item_code']);
                if ($item->id !== $id) {
                    abort(404);
                }
                $this->accessories->setOpening(
                    $orgId,
                    $item,
                    $branchId,
                    (float) $data['opening_qty'],
                    $data['opening_date'] ?? null,
                );

                return ['id' => $item->id, 'metal' => 'accessories'];
            }

            $row = $this->jewelleryModel($metal)::query()
                ->where('organization_id', $orgId)
                ->findOrFail($id);
            $this->assertJewelleryBranch($request, $metal, $row, $orgId);
            $this->applyJewelleryOpening($metal, $row, $data);

            return $this->serializeStock($metal, $row->fresh(), $orgId);
        });

        return response()->json([
            'success' => true,
            'data' => $saved,
            'message' => 'Stock opening updated',
        ]);
    }

    public function stockDestroy(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $metal = $this->metal($request->query('metal'));

        DB::transaction(function () use ($orgId, $metal, $id, $request) {
            if ($metal === 'accessories') {
                $branchId = StaffStockBranch::lockedId($request) ?: trim((string) $request->query('branch_id', ''));
                if ($branchId === '') {
                    throw ValidationException::withMessages([
                        'branch_id' => ['Select a branch before clearing an accessory opening quantity.'],
                    ]);
                }
                StaffStockBranch::abortUnlessBranchAllowed($request, $branchId);
                $item = \App\Modules\FaSr\Models\AccessoryItem::query()
                    ->where('organization_id', $orgId)
                    ->findOrFail($id);
                $this->accessories->setOpening($orgId, $item, $branchId, 0);

                return;
            }

            $row = $this->jewelleryModel($metal)::query()
                ->where('organization_id', $orgId)
                ->findOrFail($id);
            $this->assertJewelleryBranch($request, $metal, $row, $orgId);

            $purchase = (float) ($row->purchase_qty ?? 0);
            $out = (float) ($row->out_qty ?? 0);
            if ($purchase > 0 || $out > 0) {
                $row->opening_qty = 0;
                $row->save();

                return;
            }

            $row->delete();
        });

        return response()->json(['success' => true, 'message' => 'Stock opening removed']);
    }

    public function advanceIndex(Request $request)
    {
        $rows = $this->advanceQuery($request)
            ->with(['branch:id,name,mtl_shop_no', 'lines'])
            ->orderByDesc('advance_date')
            ->orderByDesc('created_at')
            ->get();

        return response()->json([
            'success' => true,
            'data' => [
                'rows' => $rows->map(fn (AdvancePayment $row) => $this->serializeAdvance($row))->values(),
                'summary' => [
                    'count' => $rows->count(),
                    'total_amount' => round((float) $rows->sum('advance_amount'), 2),
                    'total_balance' => round((float) $rows->sum(fn ($row) => $row->balance), 2),
                ],
            ],
        ]);
    }

    public function advanceStore(Request $request)
    {
        $orgId = $this->context->organizationId();
        $data = $this->validateAdvance($request, $orgId);

        $advance = DB::transaction(function () use ($orgId, $data, $request) {
            $advance = AdvancePayment::create([
                'organization_id' => $orgId,
                'book_target' => $data['book_target'],
                'branch_id' => $data['branch_id'],
                'advance_date' => $data['advance_date'],
                'advance_vr' => $this->advances->nextVr(
                    $orgId, 'EXP', $data['book_target'], $data['branch_id'], $data['advance_date'],
                ),
                'name' => $data['name'],
                'descriptions' => $data['descriptions'] ?? 'Opening Balance',
                'advance_amount' => $data['amount'],
                'remark' => $data['remark'] ?? null,
                'due_date' => $data['due_date'] ?? AdvancePayment::defaultDueDate($data['advance_date']),
                'status' => 'open',
                'is_opening' => true,
                'created_by' => $request->user()?->id,
            ]);
            $this->replaceAdvanceLine($advance, $data);
            $this->advances->syncPaymentLedger($advance->fresh('lines'));

            return $advance;
        });

        return response()->json([
            'success' => true,
            'data' => $this->serializeAdvance($advance->fresh(['branch', 'lines'])),
            'message' => 'Opening advance payment saved',
        ], 201);
    }

    public function advanceUpdate(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $advance = $this->openingAdvance($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $advance->branch_id);
        $data = $this->validateAdvance($request, $orgId);

        if ((float) $advance->receipt_amount > 0 && abs($data['amount'] - (float) $advance->advance_amount) > 0.005) {
            throw ValidationException::withMessages([
                'amount' => ['Opening advance amount cannot change after a receipt has been posted.'],
            ]);
        }

        DB::transaction(function () use ($advance, $data) {
            $advance->update([
                'book_target' => $data['book_target'],
                'branch_id' => $data['branch_id'],
                'advance_date' => $data['advance_date'],
                'name' => $data['name'],
                'descriptions' => $data['descriptions'] ?? 'Opening Balance',
                'advance_amount' => $data['amount'],
                'remark' => $data['remark'] ?? null,
                'due_date' => $data['due_date'] ?? $advance->due_date,
            ]);
            $this->replaceAdvanceLine($advance, $data);
            $advance->refreshReceiptState();
            $this->advances->syncPaymentLedger($advance->fresh('lines'));
        });

        return response()->json([
            'success' => true,
            'data' => $this->serializeAdvance($advance->fresh(['branch', 'lines'])),
            'message' => 'Opening advance payment updated',
        ]);
    }

    public function advanceDestroy(Request $request, string $id)
    {
        $advance = $this->openingAdvance($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $advance->branch_id);
        if ((float) $advance->receipt_amount > 0) {
            throw ValidationException::withMessages([
                'advance' => ['Cannot delete an opening advance that already has a receipt.'],
            ]);
        }
        $this->advances->deleteAdvance($advance);

        return response()->json(['success' => true, 'message' => 'Opening advance payment deleted']);
    }

    public function saleAdvanceIndex(Request $request)
    {
        $rows = $this->saleAdvanceQuery($request)
            ->with(['branch:id,name,mtl_shop_no', 'lines'])
            ->orderByDesc('entry_date')
            ->orderByDesc('created_at')
            ->get();

        return response()->json([
            'success' => true,
            'data' => [
                'rows' => $rows->map(fn (SaleAdvanceVoucher $row) => $this->serializeSaleAdvance($row))->values(),
                'summary' => [
                    'count' => $rows->count(),
                    'total_amount' => round((float) $rows->sum('total_receipt_amount'), 2),
                    'total_balance' => round((float) $rows->sum('balance_amount'), 2),
                ],
            ],
        ]);
    }

    public function saleAdvanceStore(Request $request)
    {
        $orgId = $this->context->organizationId();
        $data = $this->validateSaleAdvance($request, $orgId);

        $voucher = DB::transaction(function () use ($orgId, $data, $request) {
            $voucher = SaleAdvanceVoucher::create([
                'organization_id' => $orgId,
                'voucher_no' => $this->saleAdvances->nextVoucherNo(
                    $orgId, $data['coa_id'], $data['branch_id'], $data['entry_date'],
                ),
                'coa_id' => $data['coa_id'],
                'book_target' => SaleAdvanceVoucher::bookTargetForCoa($data['coa_id']),
                'jewellery_type' => $data['jewellery_type'],
                'entry_date' => $data['entry_date'],
                'branch_id' => $data['branch_id'],
                'customer_name' => $data['customer_name'],
                'phone' => $data['phone'] ?? null,
                'total_receipt_amount' => $data['amount'],
                'used_amount' => 0,
                'refund_amount' => 0,
                'is_opening' => true,
                'created_by' => $request->user()?->id,
            ]);
            $this->replaceSaleAdvanceLine($voucher, $data);
            $voucher->refreshTotals();
            $voucher->save();
            $this->saleAdvances->syncLedger($voucher);

            return $voucher;
        });

        return response()->json([
            'success' => true,
            'data' => $this->serializeSaleAdvance($voucher->fresh(['branch', 'lines'])),
            'message' => 'Opening sale advance saved',
        ], 201);
    }

    public function saleAdvanceUpdate(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $voucher = $this->openingSaleAdvance($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $voucher->branch_id);
        $data = $this->validateSaleAdvance($request, $orgId);

        $touched = (float) $voucher->used_amount > 0 || (float) $voucher->refund_amount > 0;
        if ($touched && abs($data['amount'] - (float) $voucher->total_receipt_amount) > 0.005) {
            throw ValidationException::withMessages([
                'amount' => ['Opening sale advance amount cannot change after it is used or refunded.'],
            ]);
        }

        DB::transaction(function () use ($voucher, $data) {
            $voucher->update([
                'coa_id' => $data['coa_id'],
                'book_target' => SaleAdvanceVoucher::bookTargetForCoa($data['coa_id']),
                'jewellery_type' => $data['jewellery_type'],
                'entry_date' => $data['entry_date'],
                'branch_id' => $data['branch_id'],
                'customer_name' => $data['customer_name'],
                'phone' => $data['phone'] ?? null,
                'total_receipt_amount' => $data['amount'],
            ]);
            $this->replaceSaleAdvanceLine($voucher, $data);
            $voucher->refreshTotals();
            $voucher->save();
            $this->saleAdvances->syncLedger($voucher);
        });

        return response()->json([
            'success' => true,
            'data' => $this->serializeSaleAdvance($voucher->fresh(['branch', 'lines'])),
            'message' => 'Opening sale advance updated',
        ]);
    }

    public function saleAdvanceDestroy(Request $request, string $id)
    {
        $voucher = $this->openingSaleAdvance($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $voucher->branch_id);
        if ((float) $voucher->used_amount > 0 || (float) $voucher->refund_amount > 0) {
            throw ValidationException::withMessages([
                'voucher' => ['Cannot delete an opening sale advance that has been used or refunded.'],
            ]);
        }

        DB::transaction(function () use ($voucher) {
            $this->saleAdvances->unsyncLedger($voucher);
            $voucher->lines()->delete();
            $voucher->delete();
        });

        return response()->json(['success' => true, 'message' => 'Opening sale advance deleted']);
    }

    private function metal(mixed $value): string
    {
        $metal = strtolower(trim((string) $value));
        if (! in_array($metal, self::METALS, true)) {
            throw ValidationException::withMessages([
                'metal' => ['Choose Diamond, Platinum, Gold, AC Gold, Shan Shan NK, or Accessories.'],
            ]);
        }

        return $metal;
    }

    private function validateStock(Request $request, string $orgId, string $metal, bool $updating = false): array
    {
        $rules = [
            'item_code' => [$metal === 'gold-ac' && ! $updating ? 'nullable' : 'required', 'string', 'max:120'],
            'item_name' => ['nullable', 'string', 'max:255'],
            'branch_id' => [
                $metal === 'accessories' || ! $updating ? 'required' : 'nullable',
                'uuid',
                Rule::exists('branches', 'id')->where('organization_id', $orgId),
            ],
            'opening_qty' => ['required', 'numeric', 'min:0'],
            'weight' => ['nullable', 'numeric', 'min:0'],
            'opening_date' => ['nullable', 'date'],
        ];
        if ($metal === 'accessories') {
            $rules['branch_id'][0] = 'required';
        }

        return $request->validate($rules);
    }

    private function validateAdvance(Request $request, string $orgId): array
    {
        $data = $request->validate([
            'book_target' => ['required', 'string', Rule::in(['cash_book', 'director_office_book'])],
            'branch_id' => [
                'required', 'uuid',
                Rule::exists('branches', 'id')->where('organization_id', $orgId),
            ],
            'advance_date' => ['required', 'date'],
            'name' => ['required', 'string', 'max:160'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'due_date' => ['nullable', 'date'],
            'descriptions' => ['nullable', 'string', 'max:500'],
            'remark' => ['nullable', 'string', 'max:500'],
        ]);
        StaffStockBranch::forceValidatedBranch($request, $data);
        $data['amount'] = round((float) $data['amount'], 2);
        $data['name'] = trim($data['name']);

        return $data;
    }

    private function validateSaleAdvance(Request $request, string $orgId): array
    {
        if ($request->exists('jewellery_type')) {
            $normalized = SaleAdvanceVoucher::normalizeJewelleryType(
                (string) $request->input('jewellery_type'),
                false,
            );
            if ($normalized) {
                $request->merge(['jewellery_type' => $normalized]);
            }
        }

        $data = $request->validate([
            'coa_id' => ['required', 'string', Rule::in(['2003', '2037'])],
            'jewellery_type' => ['required', 'string', Rule::in(SaleAdvanceVoucher::JEWELLERY_TYPES)],
            'entry_date' => ['required', 'date'],
            'branch_id' => [
                'required', 'uuid',
                Rule::exists('branches', 'id')->where('organization_id', $orgId),
            ],
            'customer_name' => ['required', 'string', 'max:160'],
            'phone' => ['nullable', 'string', 'max:40'],
            'amount' => ['required', 'numeric', 'gt:0'],
            'remark' => ['nullable', 'string', 'max:500'],
        ]);
        StaffStockBranch::forceValidatedBranch($request, $data);
        $data['amount'] = round((float) $data['amount'], 2);
        $data['customer_name'] = trim($data['customer_name']);
        $phone = trim((string) ($data['phone'] ?? ''));
        $data['phone'] = $phone === '' ? null : $phone;

        return $data;
    }

    private function jewelleryQuery(string $metal, string $orgId, Request $request, string $branchId, string $search): Builder
    {
        $query = $this->jewelleryModel($metal)::query()
            ->where('organization_id', $orgId)
            ->orderBy('item_code')
            ->orderBy('created_at');

        if ($search !== '') {
            $query->where(function ($q) use ($search) {
                $q->where('item_code', 'like', "%{$search}%")
                    ->orWhere('item_name', 'like', "%{$search}%");
            });
        }

        if ($branchId !== '') {
            if (in_array($metal, ['gold-ac', 'gold-nk'], true)) {
                $this->scopeLocalBranch($query, $orgId, $branchId);
            } else {
                StaffStockBranch::scopeInventoryQuery($query, $branchId, $orgId);
            }
        } elseif ($locked = StaffStockBranch::lockedId($request)) {
            if (in_array($metal, ['gold-ac', 'gold-nk'], true)) {
                $this->scopeLocalBranch($query, $orgId, $locked);
            } else {
                StaffStockBranch::scopeInventoryQuery($query, $locked, $orgId);
            }
        }

        return $query;
    }

    private function scopeLocalBranch(Builder $query, string $orgId, string $branchId): void
    {
        $branch = Branch::query()
            ->where('organization_id', $orgId)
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

    /** @return class-string<Model> */
    private function jewelleryModel(string $metal): string
    {
        return match ($metal) {
            'platinum' => PlatinumInventory::class,
            'gold' => GoldInventory::class,
            'gold-ac' => GoldAcInventory::class,
            'gold-nk' => GoldNkInventory::class,
            default => DiamondInventory::class,
        };
    }

    private function findActiveJewellery(string $metal, string $orgId, string $itemCode, string $branchId): ?Model
    {
        $rows = $this->jewelleryModel($metal)::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $itemCode)
            ->orderByDesc('created_at')
            ->get();

        return $rows->first(function (Model $row) use ($metal, $branchId, $orgId) {
            $closing = $row->closing_qty;
            if ($closing === null || (float) $closing <= 0) {
                return false;
            }
            if (in_array($metal, ['gold-ac', 'gold-nk'], true)) {
                return (string) ($row->branch_id ?? '') === $branchId;
            }

            return StaffStockBranch::inventoryMatches($row, $branchId, $orgId);
        });
    }

    private function createJewelleryOpening(string $metal, string $orgId, array $data): Model
    {
        $branch = $this->branch($orgId, $data['branch_id']);
        $label = $this->shopLabel($branch);
        $code = trim((string) ($data['item_code'] ?? ''));
        if ($metal === 'gold-ac' && $code === '') {
            $code = GoldAcItemCode::next($orgId, $data['opening_date'] ?? null);
        }
        if ($code === '') {
            throw ValidationException::withMessages([
                'item_code' => ['Item code is required.'],
            ]);
        }

        $active = $this->findActiveJewellery($metal, $orgId, $code, $data['branch_id']);
        if ($active) {
            throw ValidationException::withMessages([
                'item_code' => ['This item code is already in stock at the selected branch.'],
            ]);
        }

        $maxSort = (int) $this->jewelleryModel($metal)::query()->where('organization_id', $orgId)->max('sort_order');
        $payload = [
            'organization_id' => $orgId,
            'sort_order' => $maxSort + 10,
            'register_date' => $data['opening_date'] ?? now('Asia/Yangon')->toDateString(),
            'item_code' => $code,
            'item_name' => $data['item_name'] ?? null,
            'opening_qty' => (float) $data['opening_qty'],
            'purchase_qty' => 0,
        ];

        if (in_array($metal, ['gold-ac', 'gold-nk'], true)) {
            $payload['branch_id'] = $branch->id;
            $payload['branch_name'] = $label;
            $payload['internal_purchase'] = $label;
        } else {
            $payload['branch_id'] = $branch->id;
            $payload['stock_branch_id'] = $branch->id;
            $payload['stock_branch'] = $label;
            $payload['internal_purchase'] = $label;
        }

        $row = $this->jewelleryModel($metal)::query()->create($payload);
        $this->applyWeight($metal, $row, $data['weight'] ?? null);
        $row->save();

        if ($metal === 'diamond') {
            ItemMaster::query()->firstOrCreate(
                ['organization_id' => $orgId, 'item_code' => $code],
                [
                    'item_name' => $data['item_name'] ?? null,
                    'total_gram' => $data['weight'] ?? null,
                ],
            );
        }

        return $row->fresh();
    }

    private function applyJewelleryOpening(string $metal, Model $row, array $data): void
    {
        $opening = (float) $data['opening_qty'];
        $closing = (float) ($row->opening_qty ?? 0)
            + (float) ($row->purchase_qty ?? 0)
            - (float) ($row->out_qty ?? 0);
        $nextClosing = $closing - (float) ($row->opening_qty ?? 0) + $opening;
        if ($nextClosing < -0.0001) {
            throw ValidationException::withMessages([
                'opening_qty' => ['Opening quantity would make closing stock negative.'],
            ]);
        }

        $row->opening_qty = $opening;
        if (array_key_exists('item_name', $data) && trim((string) $data['item_name']) !== '') {
            $row->item_name = trim((string) $data['item_name']);
        }
        if (! empty($data['branch_id'])) {
            $branch = $this->branch((string) $row->organization_id, $data['branch_id']);
            $label = $this->shopLabel($branch);
            if (in_array($metal, ['gold-ac', 'gold-nk'], true)) {
                $row->branch_id = $branch->id;
                $row->branch_name = $label;
            } else {
                $row->stock_branch_id = $branch->id;
                $row->stock_branch = $label;
            }
        }
        if (array_key_exists('weight', $data)) {
            $this->applyWeight($metal, $row, $data['weight']);
        }
        $row->save();
    }

    private function applyWeight(string $metal, Model $row, mixed $weight): void
    {
        if ($weight === null || $weight === '') {
            return;
        }
        $gram = (float) $weight;
        if ($metal === 'diamond') {
            $row->total_gram = $gram;

            return;
        }
        if ($metal === 'platinum') {
            $row->original_gram = $gram;

            return;
        }

        $parts = GoldWeight::decompose($gram) ?? ['kyat' => 0, 'pe' => 0, 'ywe' => 0];
        if ($metal === 'gold') {
            $row->original_kyat = $parts['kyat'];
            $row->original_pe = $parts['pe'];
            $row->original_ywe = $parts['ywe'];

            return;
        }

        $row->original_k = $parts['kyat'];
        $row->original_p = $parts['pe'];
        $row->original_y = $parts['ywe'];
    }

    private function serializeStock(string $metal, Model $row, string $orgId): array
    {
        $branchId = in_array($metal, ['gold-ac', 'gold-nk'], true)
            ? ($row->branch_id ?: null)
            : ($row->stock_branch_id ?: $row->branch_id);
        $branchName = in_array($metal, ['gold-ac', 'gold-nk'], true)
            ? ($row->branch_name ?: $this->branchLabel($orgId, $branchId))
            : ($row->stock_branch ?: $this->branchLabel($orgId, $branchId));

        $weight = match ($metal) {
            'diamond' => $row->total_gram,
            'platinum' => $row->original_gram,
            'gold' => $row->original_gram,
            default => $row->original_gram,
        };

        $purchase = (float) ($row->purchase_qty ?? 0);
        $out = (float) ($row->out_qty ?? 0);

        return [
            'id' => $row->id,
            'metal' => $metal,
            'item_code' => $row->item_code,
            'item_name' => $row->item_name,
            'branch_id' => $branchId,
            'branch_name' => $branchName,
            'opening_qty' => (float) ($row->opening_qty ?? 0),
            'weight' => $weight !== null ? (float) $weight : null,
            'closing_qty' => $row->closing_qty !== null ? (float) $row->closing_qty : null,
            'can_delete' => $purchase <= 0 && $out <= 0,
        ];
    }

    private function assertJewelleryBranch(Request $request, string $metal, Model $row, string $orgId): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if (! $locked) {
            return;
        }
        if (in_array($metal, ['gold-ac', 'gold-nk'], true)) {
            StaffStockBranch::abortUnlessBranchAllowed($request, $row->branch_id);

            return;
        }
        if (! StaffStockBranch::inventoryMatches($row, $locked, $orgId)) {
            abort(403, 'You can only access records for your assigned branch.');
        }
    }

    private function advanceQuery(Request $request): Builder
    {
        $query = AdvancePayment::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('is_opening', true);
        StaffStockBranch::applyLockedBranch($request, $query);
        if ($request->filled('branch_id') && ! StaffStockBranch::lockedId($request)) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('advance_vr', 'like', "%{$search}%")
                    ->orWhere('remark', 'like', "%{$search}%");
            });
        }

        return $query;
    }

    private function saleAdvanceQuery(Request $request): Builder
    {
        $query = SaleAdvanceVoucher::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('is_opening', true);
        StaffStockBranch::applyLockedBranch($request, $query);
        if ($request->filled('branch_id') && ! StaffStockBranch::lockedId($request)) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('customer_name', 'like', "%{$search}%")
                    ->orWhere('voucher_no', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%");
            });
        }

        return $query;
    }

    private function openingAdvance(string $id): AdvancePayment
    {
        return AdvancePayment::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('is_opening', true)
            ->with('lines')
            ->findOrFail($id);
    }

    private function openingSaleAdvance(string $id): SaleAdvanceVoucher
    {
        return SaleAdvanceVoucher::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('is_opening', true)
            ->findOrFail($id);
    }

    private function replaceAdvanceLine(AdvancePayment $advance, array $data): void
    {
        $advance->lines()->delete();
        $advance->lines()->create([
            'line_no' => 1,
            'descriptions' => $data['descriptions'] ?? 'Opening Balance',
            'amount' => $data['amount'],
            'coa_id' => '1609',
            'coa_name' => 'Advance Payment',
            'paid_type' => 'Cash',
            'remark' => $data['remark'] ?? null,
        ]);
    }

    private function replaceSaleAdvanceLine(SaleAdvanceVoucher $voucher, array $data): void
    {
        $voucher->lines()->delete();
        SaleAdvanceLine::create([
            'sale_advance_voucher_id' => $voucher->id,
            'line_no' => 1,
            'descriptions' => $data['remark'] ?? 'Opening Balance',
            'method' => 'Cash',
            'receipt_amount' => $data['amount'],
            'remark' => $data['remark'] ?? null,
        ]);
    }

    private function serializeAdvance(AdvancePayment $row): array
    {
        return [
            'id' => $row->id,
            'book_target' => $row->book_target,
            'book_type' => $row->book_type,
            'branch_id' => $row->branch_id,
            'branch_name' => $row->branch?->mtl_shop_no ?: $row->branch?->name,
            'advance_date' => optional($row->advance_date)?->format('Y-m-d'),
            'advance_vr' => $row->advance_vr,
            'name' => $row->name,
            'descriptions' => $row->descriptions,
            'advance_amount' => (float) $row->advance_amount,
            'receipt_amount' => (float) $row->receipt_amount,
            'balance' => (float) $row->balance,
            'due_date' => optional($row->due_date)?->format('Y-m-d'),
            'remark' => $row->remark,
            'status' => $row->status,
            'is_opening' => true,
        ];
    }

    private function serializeSaleAdvance(SaleAdvanceVoucher $row): array
    {
        return [
            'id' => $row->id,
            'voucher_no' => $row->voucher_no,
            'coa_id' => $row->coa_id,
            'book_target' => $row->book_target,
            'jewellery_type' => $row->jewellery_type,
            'entry_date' => optional($row->entry_date)?->format('Y-m-d'),
            'branch_id' => $row->branch_id,
            'branch_name' => $row->branch?->mtl_shop_no ?: $row->branch?->name,
            'customer_name' => $row->customer_name,
            'phone' => $row->phone,
            'total_receipt_amount' => (float) $row->total_receipt_amount,
            'used_amount' => (float) $row->used_amount,
            'refund_amount' => (float) $row->refund_amount,
            'balance_amount' => (float) $row->balance_amount,
            'status' => $row->status,
            'remark' => $row->relationLoaded('lines')
                ? $row->lines->pluck('remark')->filter()->first()
                : null,
            'is_opening' => true,
        ];
    }

    private function branch(string $orgId, string $branchId): Branch
    {
        $branch = Branch::query()
            ->where('organization_id', $orgId)
            ->whereKey($branchId)
            ->first();
        if (! $branch) {
            throw ValidationException::withMessages([
                'branch_id' => ['Unknown branch.'],
            ]);
        }

        return $branch;
    }

    private function shopLabel(Branch $branch): string
    {
        return trim((string) ($branch->mtl_shop_no ?: $branch->name));
    }

    private function branchLabel(string $orgId, ?string $branchId): ?string
    {
        if (! $branchId) {
            return null;
        }
        $branch = Branch::query()
            ->where('organization_id', $orgId)
            ->whereKey($branchId)
            ->first(['name', 'mtl_shop_no']);

        return $branch ? $this->shopLabel($branch) : null;
    }
}
