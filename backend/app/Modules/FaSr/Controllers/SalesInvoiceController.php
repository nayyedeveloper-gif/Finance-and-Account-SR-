<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\SalesInvoice;
use App\Modules\FaSr\Models\SalesInvoicePayment;
use App\Modules\FaSr\Models\StockMovement;
use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\StockTypes;
use App\Modules\FaSr\Support\GoldAcInvoiceSnapshot;
use App\Modules\FaSr\Support\Nrc;
use App\Modules\FaSr\Support\PhoneNumber;
use App\Modules\FaSr\Support\AccessorySaleService;
use App\Modules\FaSr\Support\AccessoryStockService;
use App\Modules\FaSr\Support\SaleInvoiceLedgerService;
use App\Modules\FaSr\Support\StaffEditWindow;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use App\Support\OrganizationValidationRules;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\Support\Facades\Validator;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SalesInvoiceController extends Controller
{
    /** Import/export columns for the Diamond tab of Voucher.xlsx. */
    private const EXPORT_FIELDS = [
        'invoice_no' => 'ပြေစာအမှတ်',
        'invoice_date' => 'ရက်စွဲ',
        'branch_name' => 'ဆိုင်ခွဲအမှတ်',
        'channel' => 'Online/Offline',
        'book_type' => 'BOOK TYPE',
        'customer_name' => 'ဝယ်ယူသူအမည်',
        'customer_phone' => 'ဖုန်းနံမှတ်',
        'nrc_no' => 'နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်',
        'item_code' => 'ITEM CODE',
        'item_category' => 'Item Category',
        'sale_amount' => 'SALE AMOUNT',
        'discount_amount' => 'DISCOUNT AMOUNT',
        'net_receipt_amount' => 'NET RECEIPT AMOUNT',
        'remark_note' => 'မှတ်ချက်',
    ];

    private const PAYMENT_FIELDS = [
        'account_id', 'account_name', 'paid_type', 'bank_code', 'bank_name',
        'holder_name', 'bank_account', 'receipt', 'payment', 'remark',
        'sale_advance_voucher_id',
    ];

    public function __construct(
        private OrganizationContext $context,
        private SaleInvoiceLedgerService $ledger,
        private \App\Modules\FaSr\Support\SaleAdvanceService $advance,
        private \App\Modules\FaSr\Support\AccountReceivableService $receivable,
        private AccessorySaleService $accessorySales,
        private AccessoryStockService $accessoryStock,
    ) {}

    public function index(Request $request)
    {
        $query = $this->filtered($request)->with('branch:id,name,code');

        $rows = $query->orderByDesc('invoice_date')->orderByDesc('created_at')->get();

        return response()->json([
            'success' => true,
            'data' => $rows->map(fn (SalesInvoice $row) => [
                ...$row->toArray(),
                'branch_name' => $row->branch?->name,
            ])->values(),
            'summary' => [
                'total_vouchers' => $rows->count(),
                'total_sale_amount' => (float) $rows->sum('sale_amount'),
                'net_receipt_amount' => (float) $rows->sum('net_receipt_amount'),
            ],
        ]);
    }

    public function show(string $id)
    {
        $row = $this->orgQuery()
            ->with(['payments.saleAdvanceVoucher:id,voucher_no', 'branch:id,name,code', 'accessoryLines'])
            ->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => [...$row->toArray(), 'branch_name' => $row->branch?->name],
        ]);
    }

    public function store(Request $request)
    {
        if (StockTypes::isAccessories($request->input('metal_type'))) {
            return $this->storeAccessory($request);
        }

        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request, $orgId);
        if (($validated['metal_type'] ?? '') === 'gold-ac') {
            $validated = GoldAcInvoiceSnapshot::apply($validated, $orgId);
        }
        $this->assertStaffSaleScope($request, $orgId, $validated);
        $payments = $this->validatedPayments($request) ?? $this->defaultPayments();
        if (count($payments) === 0) {
            throw ValidationException::withMessages([
                'payments' => ['At least one payment row is required.'],
            ]);
        }
        $this->validatePaymentRows($payments, $validated['total_due_voucher'] ?? null);
        $checked = collect($validated['sale_reason'] ?? [])
            ->filter(fn ($r) => ($r['on'] ?? false) === true)
            ->keys();
        if ($checked->isEmpty()) {
            throw ValidationException::withMessages([
                'sale_reason' => ['Select ပုံမှန်အရောင်း or Promotion အရောင်း.'],
            ]);
        }

        $this->advance->validateAdvanceLines(
            $orgId,
            $payments,
            $validated['branch_id'] ?? null,
            $validated['metal_type'] ?? null,
        );

        $row = DB::transaction(function () use ($orgId, $validated, $payments, $request) {
            $invoice = SalesInvoice::create([
                ...$validated,
                'organization_id' => $orgId,
                'created_by' => $request->user()?->id,
                'status' => $validated['status'] ?? 'issued',
            ]);
            $this->replacePayments($invoice, $payments);
            $this->advance->recomputeUsageFor(
                $orgId,
                collect($payments)->pluck('sale_advance_voucher_id'),
            );
            $this->syncItemSale($invoice);
            $this->ledger->sync($invoice);
            $this->receivable->syncInvoice($invoice);

            return $invoice;
        });

        return response()->json([
            'success' => true,
            'data' => $this->orgQuery()->with('payments.saleAdvanceVoucher:id,voucher_no')->findOrFail($row->id),
            'message' => 'Sale invoice created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $row = $this->orgQuery()->findOrFail($id);
        $locked = StaffStockBranch::lockedId($request);
        if ($locked && (string) ($row->branch_id ?? '') !== $locked) {
            abort(403, 'You can only edit sale invoices for your assigned branch.');
        }
        StaffEditWindow::assertEditable($request, $row->created_at);
        if (StockTypes::isAccessories($row->metal_type)) {
            return $this->updateAccessory($request, $row);
        }
        if (StockTypes::isAccessories($request->input('metal_type'))) {
            throw ValidationException::withMessages([
                'metal_type' => ['Jewellery invoices cannot be changed into accessory invoices.'],
            ]);
        }
        $validated = $this->validatePayload($request, $orgId, $row->id, $row->customer_phone);
        if (($row->metal_type ?: ($validated['metal_type'] ?? '')) === 'gold-ac') {
            $validated = GoldAcInvoiceSnapshot::preserve($row, $validated);
        }
        $this->assertStaffSaleScope($request, $orgId, $validated);
        $payments = $this->validatedPayments($request);
        if ($payments !== null && count($payments) === 0) {
            throw ValidationException::withMessages([
                'payments' => ['At least one payment row is required.'],
            ]);
        }

        if ($payments !== null) {
            $this->validatePaymentRows($payments, $validated['total_due_voucher'] ?? null);
            $this->advance->validateAdvanceLines(
                $orgId,
                $payments,
                $validated['branch_id'] ?? $row->branch_id,
                $validated['metal_type'] ?? $row->metal_type,
            );
        }

        DB::transaction(function () use ($row, $validated, $payments, $orgId) {
            $oldAdvanceIds = $row->payments()
                ->whereNotNull('sale_advance_voucher_id')
                ->pluck('sale_advance_voucher_id');
            $row->update($validated);
            if ($payments !== null) {
                $this->replacePayments($row, $payments);
            }
            // Recompute old ∪ new voucher ids — covers payment swaps AND
            // status-only voids (voided invoices release their advance usage).
            $this->advance->recomputeUsageFor(
                $orgId,
                $oldAdvanceIds->merge(
                    $row->payments()->whereNotNull('sale_advance_voucher_id')
                        ->pluck('sale_advance_voucher_id')
                ),
            );
            $this->syncItemSale($row);
            $this->ledger->sync($row->refresh());
            $this->receivable->syncInvoice($row);
        });

        return response()->json([
            'success' => true,
            'data' => $this->orgQuery()->with('payments.saleAdvanceVoucher:id,voucher_no')->findOrFail($row->id),
            'message' => 'Sale invoice updated',
        ]);
    }

    public function destroy(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);

        DB::transaction(function () use ($row) {
            $oldAdvanceIds = $row->payments()
                ->whereNotNull('sale_advance_voucher_id')
                ->pluck('sale_advance_voucher_id');
            $this->restoreItemSale($row);
            $row->accessoryLines()->delete();
            $this->ledger->unsync($row);
            $row->payments()->delete();
            $this->advance->recomputeUsageFor($row->organization_id, $oldAdvanceIds);
            $this->receivable->unsyncInvoice($row);
            $row->delete();
        });

        return response()->json([
            'success' => true,
            'message' => 'Sale invoice voided',
        ]);
    }

    public function bulkDestroy(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'uuid'],
        ]);

        $deleted = 0;
        DB::transaction(function () use ($validated, &$deleted) {
            $rows = $this->orgQuery()->whereIn('id', $validated['ids'])->get();
            foreach ($rows as $row) {
                $oldAdvanceIds = $row->payments()
                    ->whereNotNull('sale_advance_voucher_id')
                    ->pluck('sale_advance_voucher_id');
                $this->restoreItemSale($row);
                $row->accessoryLines()->delete();
                $this->ledger->unsync($row);
                $row->payments()->delete();
                $this->advance->recomputeUsageFor($row->organization_id, $oldAdvanceIds);
                $this->receivable->unsyncInvoice($row);
                $row->delete();
                $deleted++;
            }
        });

        return response()->json([
            'success' => true,
            'message' => "Voided {$deleted} sale invoice(s)",
            'data' => ['deleted' => $deleted],
        ]);
    }

    /**
     * Item auto-fill for the ပစ္စည်းအချက်အလက်များ group — returns the live
     * diamond stock row's values (with the bound adjustment applied) plus
     * the GIA-summed ready-to-sale price.
     */
    /** Distinct previously-used book types for the searchable combo. */
    public function bookTypes()
    {
        $values = $this->orgQuery()
            ->whereNotNull('book_type')
            ->where('book_type', '!=', '')
            ->distinct()
            ->orderBy('book_type')
            ->pluck('book_type');

        return response()->json(['success' => true, 'data' => $values]);
    }

    public function lookupItem(Request $request, string $itemCode)
    {
        $code = trim(urldecode($itemCode));
        if ($code === '') {
            return response()->json(['success' => true, 'data' => null]);
        }

        $orgId = $this->context->organizationId();
        $metal = StockTypes::normalizeMetalKey((string) $request->query('metal', 'diamond'));
        if (StockTypes::isAccessories($metal)) {
            $item = $this->accessoryStock->itemByCode($orgId, $code);
            $branchId = StaffStockBranch::lockedId($request) ?: $request->query('branch_id');
            $closing = $branchId
                ? $this->accessoryStock->closingQty($orgId, $item->id, (string) $branchId)
                : null;

            return response()->json([
                'success' => true,
                'data' => [
                    'inventory_id' => $item->id,
                    'item_code' => $item->item_code,
                    'item_category' => $item->item_name,
                    'item_name' => $item->item_name,
                    'unit' => $item->unit,
                    'price' => $item->price,
                    'closing_balance' => $closing,
                ],
            ]);
        }
        if (! StockTypes::isJewelleryMetal($metal)) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => "Unknown metal type: {$metal}",
            ]);
        }
        $cfg = StockTypes::requireJewellery($metal);
        $locked = StaffStockBranch::lockedId($request);

        if ($metal === 'gold') {
            return $this->lookupMetalItem(
                $orgId,
                $cfg['inventory_model'],
                $cfg['adjustment_model'],
                $code,
                $cfg['label'],
                $locked,
                function ($row) {
                    // Prefer အထည်ချိန် (Update); fall back to Original when Update is blank.
                    $useUpdate = $row->update_gram !== null
                        || $row->update_kyat !== null
                        || $row->update_pe !== null
                        || $row->update_ywe !== null;
                    $itemKyat = $useUpdate ? $row->update_kyat : $row->original_kyat;
                    $itemPe = $useUpdate ? $row->update_pe : $row->original_pe;
                    $itemYwe = $useUpdate ? $row->update_ywe : $row->original_ywe;
                    $goldGram = $useUpdate ? $row->update_gram : $row->original_gram;

                    // အလျော့တွက်: ပန်းတိမ်အလျော့, else လက္ကားအလျော့.
                    $hasPanTheim = $row->pan_theim_kyat !== null
                        || $row->pan_theim_pe !== null
                        || $row->pan_theim_ywe !== null
                        || $row->pan_theim_gram !== null;
                    $wastageKyat = $hasPanTheim ? $row->pan_theim_kyat : $row->let_khar_kyat;
                    $wastagePe = $hasPanTheim ? $row->pan_theim_pe : $row->let_khar_pe;
                    $wastageYwe = $hasPanTheim ? $row->pan_theim_ywe : $row->let_khar_ywe;
                    $deductionGram = $hasPanTheim ? $row->pan_theim_gram : $row->let_khar_gram;

                    return [
                        'item_kyat' => $itemKyat,
                        'item_pe' => $itemPe,
                        'item_ywe' => $itemYwe,
                        'wastage_kyat' => $wastageKyat,
                        'wastage_pe' => $wastagePe,
                        'wastage_ywe' => $wastageYwe,
                        'w_gold_gram' => $goldGram,
                        'w_deduction_gram' => $deductionGram,
                        'density_prefix' => $row->density_prefix,
                        'gold_rate' => $row->gold_price,
                        'let_khar_wastage' => $row->let_khar_ywe,
                        'let_lee_wastage' => $row->let_lee_ywe,
                        'let_khar_fee' => $row->let_khar_fee,
                        'let_lee_fee' => $row->let_lee_fee,
                        'fee_other_amount' => $row->pan_theim_fee,
                    ];
                },
            );
        }
        if ($metal === 'gold-nk') {
            return $this->lookupGoldNkItem($orgId, $code, $locked);
        }
        if ($metal === 'gold-ac') {
            return $this->lookupGoldAcItem($orgId, $code, $locked);
        }
        if ($metal === 'platinum') {
            return $this->lookupMetalItem(
                $orgId,
                $cfg['inventory_model'],
                $cfg['adjustment_model'],
                $code,
                $cfg['label'],
                $locked,
                fn ($row) => [
                    // Excel P = original + adjustment (accessor), not raw original_gram.
                    'ready_to_sale_gram' => $row->ready_to_sale_gram,
                    'pe1_gram_price' => $row->gram_price,
                ],
            );
        }

        // Diamond keeps GIA price enrichment (diamond-specific, not a metal fallback).
        $inventoryModel = $cfg['inventory_model'];
        $adjustmentModel = $cfg['adjustment_model'];
        $query = $inventoryModel::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code);
        if ($locked) {
            StaffStockBranch::scopeInventoryQuery($query, $locked, $orgId);
            $row = $this->firstInStockInventory($query);
        } else {
            $row = $query->orderByDesc('created_at')->first();
        }

        if (! $row) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => $locked
                    ? 'Item code is not in stock at your assigned branch'
                    : "Item code not found in {$cfg['label']} Inventory",
            ]);
        }

        $adjustment = $adjustmentModel::query()
            ->where('organization_id', $orgId)
            ->where('inventory_id', $row->id)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->first();

        $giaSum = GiaPrice::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->with('cards')
            ->get()
            ->reduce(fn ($carry, $entry) => $entry->price === null ? $carry : $carry + (float) $entry->price, 0.0);
        $giaSum = $giaSum ?: null;

        $row = $row->withAdjustment($adjustment)->withGiaPrice($giaSum);

        return response()->json([
            'success' => true,
            'data' => [
                'inventory_id' => $row->id,
                'item_code' => $row->item_code,
                'item_category' => $row->item_category,
                'item_name' => $row->item_name,
                'density' => trim(($row->density_prefix ?? '').' '.($row->density ?? '')) ?: $row->density,
                'production_type' => $row->production_type,
                'goldsmith_date' => $row->goldsmith_date?->format('Y-m-d'),
                'diamond_qty' => $row->diamond_qty,
                'gem_qty' => $row->gem_qty,
                'diamond_carat' => $row->diamond_carat,
                'gem_carat' => $row->gem_carat,
                'total_gram' => $row->total_gram,
                'ready_to_sale_price' => $row->ready_to_sale_price,
                'branch_id' => $row->stock_branch_id,
                'stock_branch' => $row->stock_branch,
            ],
        ]);
    }

    /**
     * Shan Shan NK stock uses original_k/p/y and branch_id, then the Gold
     * sale-invoice item block fills from those values.
     */
    private function lookupGoldNkItem(string $orgId, string $code, ?string $lockedBranchId)
    {
        $query = \App\Modules\FaSr\Models\GoldNkInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code);
        if ($lockedBranchId) {
            $this->scopeGoldNkBranch($query, $lockedBranchId, $orgId);
            $query->where('closing_qty', '>=', 1);
        }
        $row = $query->orderByDesc('created_at')->first();

        if (! $row) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => $lockedBranchId
                    ? 'Item code is not in stock at your assigned branch'
                    : 'Item code not found in Shan Shan NK Inventory',
            ]);
        }

        return response()->json([
            'success' => true,
            'data' => [
                'inventory_id' => $row->id,
                'item_code' => $row->item_code,
                'item_category' => $row->item_category,
                'item_name' => $row->item_name,
                'density' => trim(($row->density_prefix ?? '').' '.($row->density ?? '')) ?: $row->density,
                'production_type' => $row->production_type,
                'goldsmith_date' => $row->goldsmith_date?->format('Y-m-d'),
                'branch_id' => $row->branch_id,
                'stock_branch' => $row->branch_name ?: $row->internal_purchase,
                'item_kyat' => $row->original_k,
                'item_pe' => $row->original_p,
                'item_ywe' => $row->original_y,
                'w_gold_gram' => \App\Modules\FaSr\Support\GoldWeight::gramOf(
                    $row->original_k !== null ? (float) $row->original_k : null,
                    $row->original_p !== null ? (float) $row->original_p : null,
                    $row->original_y !== null ? (float) $row->original_y : null,
                ) ?? $row->original_gram,
                'density_prefix' => $row->density_prefix,
                'gold_rate' => $row->gold_price,
                'let_khar_fee' => $row->let_khar_fee,
                'let_lee_fee' => $row->let_lee_fee,
                'fee_other_amount' => $row->pan_theim_fee,
            ],
        ]);
    }

    /**
     * AC Gold stock uses original_k/p/y and a hidden ACG item_code.
     * Lookup fills the Gold sale-invoice item block plus the AC (...) label.
     */
    private function lookupGoldAcItem(string $orgId, string $code, ?string $lockedBranchId)
    {
        $query = \App\Modules\FaSr\Models\GoldAcInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->where('closing_qty', '>', 0);
        if ($lockedBranchId) {
            $this->scopeGoldNkBranch($query, $lockedBranchId, $orgId);
        }
        $row = $query->orderByDesc('created_at')->first();

        if (! $row) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => $lockedBranchId
                    ? 'Item code is not in stock at your assigned branch'
                    : 'Item code not found in AC Gold Inventory',
            ]);
        }

        $snapshot = GoldAcInvoiceSnapshot::fromInventory($row);

        return response()->json([
            'success' => true,
            'data' => [
                ...$snapshot,
                'production_type' => null,
                'goldsmith_date' => null,
                'branch_id' => $row->branch_id,
                'stock_branch' => $row->branch_name ?: $row->internal_purchase,
                'gold_rate' => $row->gold_price,
            ],
        ]);
    }

    private function scopeGoldNkBranch(Builder $query, string $branchId, string $orgId): void
    {
        $branch = \App\Modules\Core\Models\Branch::query()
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

    /**
     * Diamond, gold, and platinum closing qty is calculated from opening,
     * purchase, and out. Those tables have no closing_qty column, so locked
     * staff lookups must filter in PHP.
     */
    private function firstInStockInventory(Builder $query): ?Model
    {
        return $query
            ->orderByDesc('created_at')
            ->get()
            ->first(fn (Model $row) => $row->closing_qty !== null && (float) $row->closing_qty >= 1);
    }

    /**
     * Shared lookup for non-diamond metals — same shape as the diamond
     * lookup plus metal-specific fields for the invoice item block.
     */
    private function lookupMetalItem(
        string $orgId,
        string $inventoryModel,
        string $adjustmentModel,
        string $code,
        string $label,
        ?string $lockedBranchId,
        callable $metalFields,
    ) {
        $query = $inventoryModel::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code);
        if ($lockedBranchId) {
            StaffStockBranch::scopeInventoryQuery($query, $lockedBranchId, $orgId);
            $row = $this->firstInStockInventory($query);
        } else {
            $row = $query->orderByDesc('created_at')->first();
        }

        if (! $row) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => $lockedBranchId
                    ? 'Item code is not in stock at your assigned branch'
                    : "Item code not found in {$label} Inventory",
            ]);
        }

        $adjustment = $adjustmentModel::query()
            ->where('organization_id', $orgId)
            ->where('inventory_id', $row->id)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->first();

        $row = $row->withAdjustment($adjustment);

        return response()->json([
            'success' => true,
            'data' => [
                'inventory_id' => $row->id,
                'item_code' => $row->item_code,
                'item_category' => $row->item_category,
                'item_name' => $row->item_name,
                'density' => trim(($row->density_prefix ?? '').' '.($row->density ?? '')) ?: $row->density,
                'production_type' => $row->production_type,
                'goldsmith_date' => $row->goldsmith_date?->format('Y-m-d'),
                'branch_id' => $row->stock_branch_id,
                'stock_branch' => $row->stock_branch,
                ...$metalFields($row),
            ],
        ]);
    }

    public function template(Request $request): StreamedResponse
    {
        $metal = StockTypes::normalizeMetalKey((string) $request->query('metal', 'diamond'));
        $label = StockTypes::isAccessories($metal)
            ? 'Accessories'
            : (StockTypes::isJewelleryMetal($metal)
                ? StockTypes::label($metal)
                : 'Diamond');

        return $this->streamSheet("{$label} Sale Invoice Template.xlsx", [
            array_values(self::EXPORT_FIELDS),
            ['INV-0001', '2026-12-15', 'Main', 'Offline', 'BOOK-A', 'U Aung', '0912345678', 'MEE-10048262', 'Ring', '365000', '0', '383200', ''],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        abort_unless(in_array($format, ['xlsx', 'csv'], true), 422, 'format must be xlsx or csv');

        $metal = StockTypes::normalizeMetalKey((string) $request->query('metal', 'diamond'));
        $label = StockTypes::isAccessories($metal)
            ? 'Accessories'
            : (StockTypes::isJewelleryMetal($metal)
                ? StockTypes::label($metal)
                : 'Sale');

        $rows = [array_values(self::EXPORT_FIELDS)];
        $query = $this->filtered($request);
        $ids = array_filter(
            array_map('trim', explode(',', (string) $request->query('ids', ''))),
            fn ($id) => Str::isUuid($id),
        );
        if ($ids) {
            $query->whereIn('id', $ids);
        }
        $query->with('branch:id,name,code')
            ->orderByDesc('invoice_date')->orderByDesc('created_at')->get()
            ->each(function (SalesInvoice $row) use (&$rows) {
                $record = [...$row->toArray(), 'branch_name' => $row->branch?->name, 'remark_note' => $row->notes];
                $rows[] = array_map(fn ($field) => $record[$field] ?? '', array_keys(self::EXPORT_FIELDS));
            });

        return $this->streamSheet("{$label} Sale Invoices.{$format}", $rows, $format);
    }

    public function import(Request $request)
    {
        $request->validate(['file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:10240']]);
        $rows = IOFactory::load($request->file('file')->getRealPath())
            ->getActiveSheet()->toArray(null, true, true, false);

        $orgId = $this->context->organizationId();
        $imported = 0;
        $pending = [];
        $errors = [];
        $seenInvoiceNos = [];
        foreach ($rows as $i => $row) {
            $rowNumber = $i + 1;
            $invoiceNo = trim((string) ($row[0] ?? ''));
            if ($invoiceNo === '' || ($i === 0 && strcasecmp($invoiceNo, 'ပြေစာအမှတ်') === 0)) {
                continue;
            }

            [$invoiceDate, $branchName, $channel, $bookType, $customerName, $customerPhone,
                $nrcNo, $itemCode, $itemCategory, $saleAmount, $discountAmount, , $remark] = array_pad(
                array_slice($row, 1, 13), 13, null
            );

            if (isset($seenInvoiceNos[$invoiceNo])) {
                continue;
            }
            $seenInvoiceNos[$invoiceNo] = true;

            $branchId = null;
            $name = trim((string) $branchName);
            if ($name !== '') {
                $branchId = \App\Modules\Core\Models\Branch::query()
                    ->where('organization_id', $orgId)
                    ->where(fn ($q) => $q->where('name', $name)->orWhere('code', $name))
                    ->value('id');
                if ($branchId === null) {
                    $errors["rows.{$rowNumber}.branch_id"] = ['Branch does not exist in this organization.'];
                    continue;
                }
            }

            $parsedDate = $this->nullableDate($invoiceDate);
            if ($invoiceDate !== null && trim((string) $invoiceDate) !== '' && $parsedDate === null) {
                $errors["rows.{$rowNumber}.invoice_date"] = ['Must be a valid date.'];
                continue;
            }
            foreach (['sale_amount' => $saleAmount, 'discount_amount' => $discountAmount] as $field => $raw) {
                if ($raw !== null && trim((string) $raw) !== '' && $this->nullableNum($raw) === null) {
                    $errors["rows.{$rowNumber}.{$field}"] = ['Must be a valid number.'];
                }
            }
            if (isset($errors["rows.{$rowNumber}.sale_amount"]) || isset($errors["rows.{$rowNumber}.discount_amount"])) {
                continue;
            }

            $payload = [
                'invoice_no' => $invoiceNo,
                'branch_id' => $branchId,
                'invoice_date' => $parsedDate ?? now()->toDateString(),
                'sale_amount' => $this->nullableNum($saleAmount),
                'discount_amount' => $this->nullableNum($discountAmount),
            ];
            $validator = Validator::make($payload, [
                'invoice_no' => [
                    'required', 'string', 'max:60',
                    OrganizationValidationRules::unique(
                        'fa_sr_sales_invoices', 'invoice_no', $orgId, null, true,
                    ),
                ],
                'branch_id' => [
                    'nullable', 'uuid',
                    OrganizationValidationRules::exists('branches', 'id', $orgId, true),
                ],
                'invoice_date' => ['required', 'date'],
                'sale_amount' => ['nullable', 'numeric'],
                'discount_amount' => ['nullable', 'numeric', 'min:0'],
            ]);
            if ($validator->fails()) {
                $messages = $validator->errors()->messages();
                if (array_keys($messages) === ['invoice_no']) {
                    continue;
                }
                foreach ($messages as $field => $fieldMessages) {
                    $errors["rows.{$rowNumber}.{$field}"] = $fieldMessages;
                }
                continue;
            }
            $pending[] = [
                'payload' => $payload,
                'channel' => $channel,
                'book_type' => $bookType,
                'customer_name' => $customerName,
                'customer_phone' => $customerPhone,
                'nrc_no' => $nrcNo,
                'item_code' => $itemCode,
                'item_category' => $itemCategory,
                'remark' => $remark,
            ];
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        foreach ($pending as $candidate) {
            $payload = $candidate['payload'];
            $invoice = SalesInvoice::create([
                'organization_id' => $orgId,
                'invoice_no' => $payload['invoice_no'],
                'invoice_date' => $payload['invoice_date'],
                'branch_id' => $payload['branch_id'],
                'channel' => strtolower(trim((string) $candidate['channel'])) === 'online' ? 'online' : 'offline',
                'book_type' => LedgerEntry::BOOK_LABELS[LedgerEntry::bookTargetOf($candidate['book_type'])],
                'book_target' => LedgerEntry::bookTargetOf($candidate['book_type']),
                'customer_name' => $this->nullableStr($candidate['customer_name'], 160),
                'customer_phone' => $this->normalizePhone($candidate['customer_phone']),
                'nrc_no' => Nrc::normalizeBurmese($this->nullableStr($candidate['nrc_no'], 120)),
                'item_code' => $this->nullableStr($candidate['item_code'], 120),
                'item_category' => $this->nullableStr($candidate['item_category'], 120),
                'sale_amount' => $payload['sale_amount'],
                'discount_amount' => $payload['discount_amount'],
                'notes' => $this->nullableStr($candidate['remark'], 2000),
                'status' => 'issued',
                'created_by' => $request->user()?->id,
            ]);
            $this->replacePayments($invoice, $this->defaultPayments());
            $imported++;
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} sale invoice(s)",
        ]);
    }

    private function filtered(Request $request): Builder
    {
        $query = $this->orgQuery();

        if ($request->filled('metal')) {
            $query->where('metal_type', $request->query('metal'));
        }

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('invoice_no', 'like', "%{$search}%")
                    ->orWhere('item_code', 'like', "%{$search}%")
                    ->orWhere('display_label', 'like', "%{$search}%")
                    ->orWhere('customer_name', 'like', "%{$search}%")
                    ->orWhere('customer_phone', 'like', "%{$search}%");
            });
        }

        if (! StaffStockBranch::applyLockedBranch($request, $query) && $request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }

        if ($request->filled('channel')) {
            $query->where('channel', $request->query('channel'));
        }

        // Blank operation_group is treated as the form default, Operation Sale.
        $operationGroup = trim((string) $request->query('operation_group', ''));
        if ($operationGroup !== '' && $operationGroup !== 'all') {
            if ($operationGroup === 'Operation Sale') {
                $query->where(function (Builder $q) {
                    $q->where('operation_group', 'Operation Sale')
                        ->orWhereNull('operation_group')
                        ->orWhere('operation_group', '');
                });
            } else {
                $query->where('operation_group', $operationGroup);
            }
        }

        if ($request->filled('date_from')) {
            $query->whereDate('invoice_date', '>=', $request->query('date_from'));
        }

        if ($request->filled('date_to')) {
            $query->whereDate('invoice_date', '<=', $request->query('date_to'));
        }

        return $query;
    }

    /** @param  array<int, array<string, mixed>>  $payments */
    private function replacePayments(SalesInvoice $invoice, array $payments): void
    {
        $invoice->payments()->delete();

        $receipt = 0.0;
        $payment = 0.0;
        $sort = 0;
        foreach ($payments as $line) {
            $sort += 10;
            SalesInvoicePayment::create([
                ...$line,
                'invoice_id' => $invoice->id,
                'sort_order' => $sort,
            ]);
            // Credit rows document the receivable — not cash collected, so
            // they stay out of Grand/Net Receipt.
            if (($line['paid_type'] ?? '') === 'Credit') {
                continue;
            }
            $receipt += (float) ($line['receipt'] ?? 0);
            $payment += (float) ($line['payment'] ?? 0);
        }

        $invoice->update([
            'grand_receipt' => $receipt,
            'grand_payment' => $payment,
            'net_receipt_amount' => $receipt - $payment,
            'total_amount' => $receipt,
        ]);
    }

    /**
     * Keep the linked metal stock row in sync with this invoice:
     * mark it sold/out on save, restore it when the item is detached or
     * the invoice is deleted/cancelled, and keep the sale movement's
     * date/reference aligned with the invoice. metal_type resolves the
     * inventory model through StockTypes (no hardcoded diamond fallback).
     */
    private function syncItemSale(SalesInvoice $invoice): void
    {
        if (in_array($invoice->status, ['void', 'cancelled'], true)) {
            $this->restoreItemSale($invoice);

            return;
        }

        $orgId = $invoice->organization_id;
        $inventoryId = $invoice->inventory_id;
        $metal = StockTypes::normalizeMetalKey((string) ($invoice->metal_type ?: ''));
        if (StockTypes::isAccessories($metal)) {
            $this->accessoryStock->syncSaleIssue($invoice);

            return;
        }
        if (! StockTypes::isJewelleryMetal($metal)) {
            throw ValidationException::withMessages([
                'metal_type' => ['Unknown jewellery metal for stock sync.'],
            ]);
        }
        $model = StockTypes::inventoryModel($metal);
        $tz = 'Asia/Yangon';

        $movement = StockMovement::query()
            ->where('organization_id', $orgId)
            ->where('movement_type', 'sale')
            ->where('meta->sale_invoice_id', $invoice->id)
            ->latest('created_at')
            ->first();

        if ($movement && (! $inventoryId || $movement->inventory_id !== $inventoryId)) {
            // item detached or swapped — return the previously sold row to stock
            $this->restoreSaleMovement($movement);
            $movement = null;
        }

        if (! $inventoryId) {
            return;
        }

        if ($movement) {
            $date = $invoice->invoice_date?->format('Y-m-d') ?? $movement->movement_date;
            $movement->update([
                'movement_date' => $date,
                'reference_no' => $invoice->invoice_no,
                'meta' => array_merge($movement->meta ?? [], [
                    'event_date' => $date,
                ]),
            ]);
            $model::query()
                ->where('organization_id', $orgId)
                ->whereKey($inventoryId)
                ->update(['out_of_date' => $date]);

            return;
        }

        $row = $model::query()
            ->where('organization_id', $orgId)
            ->whereKey($inventoryId)
            ->lockForUpdate()
            ->first();
        if (! $row) {
            return;
        }
        if ((float) ($row->closing_qty ?? 0) < 1) {
            throw ValidationException::withMessages([
                'item_code' => ['Item is already sold out in stock inventory.'],
            ]);
        }

        $date = $invoice->invoice_date?->format('Y-m-d') ?? now($tz)->toDateString();
        $soldBranch = $row->stock_branch ?: ($row->branch_name ?: $row->internal_purchase);
        $row->out_qty = (float) ($row->out_qty ?? 0) + 1;
        $row->out_of_date = $date;
        $row->out_type = 'Sale';
        $row->save();

        // closing_qty is an accessor (opening + purchase − out); zero ⇒ Sold Out.
        StockMovement::create([
            'organization_id' => $orgId,
            'inventory_id' => $row->id,
            'item_code' => $row->item_code,
            'branch' => $soldBranch,
            'branch_id' => $row->stock_branch_id ?: $row->branch_id,
            'movement_type' => 'sale',
            'quantity' => 1,
            'movement_date' => $date,
            'reference_no' => $invoice->invoice_no,
            'notes' => 'Out — Sale '.$invoice->invoice_no,
            'meta' => [
                'out_type' => 'Sale',
                'sale_invoice_id' => $invoice->id,
                'metal' => $metal,
                'sold_branch' => $soldBranch,
                'event_date' => $date,
            ],
            'created_at' => now($tz),
            'updated_at' => now($tz),
        ]);
    }

    /** Return the item(s) sold by this invoice to stock (on delete/void/cancel). */
    private function restoreItemSale(SalesInvoice $invoice): void
    {
        if (StockTypes::isAccessories($invoice->metal_type)) {
            $this->accessoryStock->restoreSaleIssue($invoice);

            return;
        }

        StockMovement::query()
            ->where('organization_id', $invoice->organization_id)
            ->where('movement_type', 'sale')
            ->where('meta->sale_invoice_id', $invoice->id)
            ->get()
            ->each(fn (StockMovement $movement) => $this->restoreSaleMovement($movement));
    }

    private function restoreSaleMovement(StockMovement $movement): void
    {
        $row = $this->lockedInventoryRow($movement);
        if ($row) {
            $row->out_qty = max(0, (float) ($row->out_qty ?? 0) - 1);
            if ((float) $row->out_qty <= 0) {
                $row->out_of_date = null;
                $row->out_type = null; // restores In Stock when closing_qty > 0
            }
            $row->save();
        }
        $movement->delete();
    }

    /**
     * Resolve the movement's inventory row via StockTypes: the metal in
     * meta wins; legacy (meta-less) movements probe every jewellery metal.
     */
    private function lockedInventoryRow(StockMovement $movement): ?Model
    {
        $metal = $movement->meta['metal'] ?? null;
        $models = StockTypes::isJewelleryMetal($metal)
            ? [StockTypes::inventoryModel($metal)]
            : array_values(array_map(
                fn (array $cfg) => $cfg['inventory_model'],
                StockTypes::jewelleryMetals(),
            ));

        foreach ($models as $model) {
            $row = $model::query()
                ->where('organization_id', $movement->organization_id)
                ->whereKey($movement->inventory_id)
                ->lockForUpdate()
                ->first();
            if ($row) {
                return $row;
            }
        }

        return null;
    }

    /** New invoices start with blank payment lines (no pre-seeded COA rows). */
    private function defaultPayments(): array
    {
        return [];
    }

    /** @return array<int, array<string, mixed>>|null */
    private function validatedPayments(Request $request): ?array
    {
        if (! $request->has('payments')) {
            return null;
        }
        $lines = $request->input('payments', []);
        if (! is_array($lines)) {
            return null;
        }

        return collect($lines)->map(function ($line) {
            $out = [];
            foreach (self::PAYMENT_FIELDS as $field) {
                $out[$field] = $line[$field] ?? null;
            }
            $out['receipt'] = $this->nullableNum($line['receipt'] ?? null) ?? 0;
            $out['payment'] = $this->nullableNum($line['payment'] ?? null) ?? 0;
            foreach (['account_id', 'bank_code'] as $key) {
                $out[$key] = $this->nullableStr($out[$key], 40);
            }
            foreach (['account_name', 'bank_name', 'holder_name'] as $key) {
                $out[$key] = $this->nullableStr($out[$key], 255);
            }
            $out['bank_account'] = $this->nullableStr($out['bank_account'], 120);
            $out['paid_type'] = $this->nullableStr($out['paid_type'], 20);
            $out['remark'] = $this->nullableStr($out['remark'], 500);
            // Advance redemption is an inflow settling the invoice — the
            // redeemed amount always lives on receipt, never on payment.
            if ($out['paid_type'] === 'Advance') {
                if (! $out['receipt'] && $out['payment']) {
                    $out['receipt'] = $out['payment'];
                }
                $out['payment'] = 0;
            }
            // Credit rows record the unpaid remainder owed on the invoice —
            // an amount on receipt, never a payment, and no account/bank.
            if ($out['paid_type'] === 'Credit') {
                if (! $out['receipt'] && $out['payment']) {
                    $out['receipt'] = $out['payment'];
                }
                $out['payment'] = 0;
            }
            $out['sale_advance_voucher_id'] = ($out['paid_type'] === 'Advance')
                ? ($line['sale_advance_voucher_id'] ?? null)
                : null;

            return $out;
        })->filter(fn ($line) => $line['account_id'] !== null
            || $line['sale_advance_voucher_id'] !== null
            || $line['receipt'] != 0
            || $line['payment'] != 0)->values()->all();
    }

    /**
     * Strict financial rules on the payment grid — bank detail required for
     * Bank rows, COA for Cash/Bank rows, a Sale Advance voucher + positive
     * receipt for Advance rows, positive receipt for Credit rows, and a
     * settlement check: Grand Total Receipt (Cash + Bank + Advance + Credit)
     * must equal စုစုပေါင်းကျသင့်ငွေ Voucher Amount. Payment-column entries
     * (e.g. Tax Surplus / Shortage) are adjustments, not settlement.
     */
    private function validatePaymentRows(array $payments, ?float $voucherAmount): void
    {
        $errors = [];
        $receiptTotal = 0.0;
        $advanceByVoucher = [];

        foreach ($payments as $i => $p) {
            $type = $p['paid_type'] ?? 'Cash';
            $receipt = (float) ($p['receipt'] ?? 0);
            $payment = (float) ($p['payment'] ?? 0);
            $receiptTotal += $receipt;

            if ($type === 'Bank') {
                foreach (['bank_code', 'bank_name', 'holder_name', 'bank_account'] as $f) {
                    $v = trim((string) ($p[$f] ?? ''));
                    if ($v === '' || $v === '—') {
                        $errors["payments.{$i}.{$f}"] =
                            'Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank.';
                    }
                }
            }

            if ($type === 'Advance') {
                if (empty($p['sale_advance_voucher_id'])) {
                    $errors["payments.{$i}.sale_advance_voucher_id"] = 'Select a Sale Advance Voucher.';
                } else {
                    $advanceByVoucher[$p['sale_advance_voucher_id']] =
                        ($advanceByVoucher[$p['sale_advance_voucher_id']] ?? 0) + $receipt;
                }
                if ($receipt <= 0) {
                    $errors["payments.{$i}.receipt"] = 'Advance rows require Receipt > 0.';
                }
                if (abs($payment) > 0.005) {
                    $errors["payments.{$i}.payment"] = 'Advance rows cannot have a Payment amount.';
                }
            } elseif ($type === 'Credit') {
                if ($receipt <= 0) {
                    $errors["payments.{$i}.receipt"] = 'Credit rows require Receipt > 0.';
                }
                if (abs($payment) > 0.005) {
                    $errors["payments.{$i}.payment"] = 'Credit rows cannot have a Payment amount.';
                }
            } else {
                if (empty($p['account_id'])) {
                    $errors["payments.{$i}.account_id"] = 'Account ID is required.';
                }
                if ($receipt <= 0 && $payment <= 0) {
                    $errors["payments.{$i}.receipt"] = 'Receipt or Payment must be greater than zero.';
                }
            }
        }

        if ($voucherAmount !== null
            && abs(round($receiptTotal) - round($voucherAmount)) > 0.5) {
            $errors['settlement'] = sprintf(
                'Settlement mismatch: Grand Total Receipt (%s) must equal စုစုပေါင်းကျသင့်ငွေ Voucher Amount (%s).',
                number_format($receiptTotal),
                number_format($voucherAmount));
        }

        if ($errors) {
            throw ValidationException::withMessages($errors);
        }
    }

    private function storeAccessory(Request $request)
    {
        $orgId = $this->context->organizationId();
        $built = $this->accessorySales->validate($request, $orgId);
        $validated = $built['invoice'];
        $this->assertStaffSaleScope($request, $orgId, $validated);
        $payments = $this->validatedPayments($request) ?? $this->defaultPayments();
        if (count($payments) === 0) {
            throw ValidationException::withMessages([
                'payments' => ['At least one payment row is required.'],
            ]);
        }
        $this->validatePaymentRows($payments, $validated['total_due_voucher'] ?? null);
        $this->advance->validateAdvanceLines(
            $orgId,
            $payments,
            $validated['branch_id'] ?? null,
            $validated['metal_type'] ?? null,
        );

        $row = DB::transaction(function () use ($orgId, $validated, $built, $payments, $request) {
            $invoice = SalesInvoice::create([
                ...$validated,
                'organization_id' => $orgId,
                'created_by' => $request->user()?->id,
                'status' => $validated['status'] ?? 'issued',
            ]);
            $this->accessoryStock->replaceInvoiceLines($invoice, $built['lines']);
            $this->replacePayments($invoice, $payments);
            $this->advance->recomputeUsageFor(
                $orgId,
                collect($payments)->pluck('sale_advance_voucher_id'),
            );
            $this->syncItemSale($invoice);
            $this->ledger->sync($invoice);
            $this->receivable->syncInvoice($invoice);

            return $invoice;
        });

        return response()->json([
            'success' => true,
            'data' => $this->orgQuery()->with(['payments.saleAdvanceVoucher:id,voucher_no', 'accessoryLines'])->findOrFail($row->id),
            'message' => 'Sale invoice created',
        ], 201);
    }

    private function updateAccessory(Request $request, SalesInvoice $row)
    {
        $orgId = $this->context->organizationId();
        $built = $this->accessorySales->validate($request, $orgId, $row->id, $row->customer_phone);
        $validated = $built['invoice'];
        $this->assertStaffSaleScope($request, $orgId, $validated);
        $payments = $this->validatedPayments($request);
        if ($payments !== null && count($payments) === 0) {
            throw ValidationException::withMessages([
                'payments' => ['At least one payment row is required.'],
            ]);
        }
        if ($payments !== null) {
            $this->validatePaymentRows($payments, $validated['total_due_voucher'] ?? null);
            $this->advance->validateAdvanceLines(
                $orgId,
                $payments,
                $validated['branch_id'] ?? $row->branch_id,
                'accessories',
            );
        }

        DB::transaction(function () use ($row, $validated, $built, $payments, $orgId) {
            $oldAdvanceIds = $row->payments()
                ->whereNotNull('sale_advance_voucher_id')
                ->pluck('sale_advance_voucher_id');
            $this->accessoryStock->restoreSaleIssue($row);
            $row->update($validated);
            $this->accessoryStock->replaceInvoiceLines($row, $built['lines']);
            if ($payments !== null) {
                $this->replacePayments($row, $payments);
            }
            $this->advance->recomputeUsageFor(
                $orgId,
                $oldAdvanceIds->merge(
                    $row->payments()->whereNotNull('sale_advance_voucher_id')
                        ->pluck('sale_advance_voucher_id')
                ),
            );
            $this->syncItemSale($row->refresh());
            $this->ledger->sync($row->refresh());
            $this->receivable->syncInvoice($row);
        });

        return response()->json([
            'success' => true,
            'data' => $this->orgQuery()->with(['payments.saleAdvanceVoucher:id,voucher_no', 'accessoryLines'])->findOrFail($row->id),
            'message' => 'Sale invoice updated',
        ]);
    }

    private function validatePayload(
        Request $request,
        string $orgId,
        ?string $ignoreId = null,
        ?string $existingPhone = null,
    ): array {
        $metal = StockTypes::normalizeMetalKey((string) $request->input('metal_type', 'diamond'));
        if (! StockTypes::isJewelleryMetal($metal)) {
            throw ValidationException::withMessages([
                'metal_type' => ['Invalid jewellery metal type.'],
            ]);
        }
        $inventoryTable = StockTypes::inventoryTable($metal);

        // Normalize before validation; an unchanged legacy value skips the
        // format rule so historical rows stay editable.
        $incomingPhone = PhoneNumber::normalize($request->input('customer_phone'));
        $phoneUnchanged = $existingPhone !== null
            && $incomingPhone !== null
            && $incomingPhone === PhoneNumber::normalize($existingPhone);
        if ($request->exists('customer_phone')) {
            $request->merge(['customer_phone' => $incomingPhone]);
        }

        $validated = $request->validate([
            'invoice_no' => [
                'required', 'string', 'max:60',
                OrganizationValidationRules::unique(
                    'fa_sr_sales_invoices', 'invoice_no', $orgId, $ignoreId, true,
                ),
            ],
            'branch_id' => [
                'required', 'uuid',
                OrganizationValidationRules::exists('branches', 'id', $orgId, true),
            ],
            'invoice_date' => ['required', 'date'],
            'channel' => ['nullable', 'string', Rule::in(['online', 'offline'])],
            'book_type' => ['required', 'string', 'max:60'],
            'book_target' => ['nullable', 'string', Rule::in(['cash_book', 'director_office_book'])],
            'customer_name' => ['required', 'string', 'max:160'],
            'customer_phone' => array_filter([
                'required', 'string', 'max:40',
                $phoneUnchanged ? null : PhoneNumber::rule(),
            ]),
            'nrc_no' => ['nullable', 'string', 'max:120'],
            'township' => ['nullable', 'string', 'max:120'],
            'state_region' => ['nullable', 'string', 'max:120'],
            'address' => ['nullable', 'string', 'max:1000'],
            'metal_type' => ['nullable', 'string', Rule::in(StockTypes::metalKeys())],
            'inventory_id' => [
                'nullable', 'uuid',
                OrganizationValidationRules::exists($inventoryTable, 'id', $orgId, true),
            ],
            'item_code' => ['required', 'string', 'max:120'],
            'display_label' => ['nullable', 'string', 'max:160'],
            'item_category' => ['nullable', 'string', 'max:120'],
            'item_name' => ['nullable', 'string', 'max:255'],
            'density' => ['nullable', 'string', 'max:120'],
            'density_prefix' => ['nullable', 'string', 'max:40'],
            'production_type' => ['nullable', 'string', 'max:120'],
            'goldsmith_date' => ['nullable', 'date'],
            'descriptions' => ['nullable', 'string', 'max:2000'],
            'item_kyat' => ['nullable', 'numeric'],
            'item_pe' => ['nullable', 'numeric'],
            'item_ywe' => ['nullable', 'numeric'],
            'item_gram' => ['nullable', 'numeric'],
            'wastage_kyat' => ['nullable', 'numeric'],
            'wastage_pe' => ['nullable', 'numeric'],
            'wastage_ywe' => ['nullable', 'numeric'],
            'wastage_gram' => ['nullable', 'numeric'],
            'fee_other_amount' => ['nullable', 'numeric'],
            'item_weight_update' => ['nullable', 'numeric'],
            'let_khar_wastage' => ['nullable', 'numeric'],
            'let_lee_wastage' => ['nullable', 'numeric'],
            'let_khar_fee' => ['nullable', 'numeric'],
            'let_lee_fee' => ['nullable', 'numeric'],
            'kyauk_value' => ['nullable', 'numeric'],
            'nari_diamond_value' => ['nullable', 'numeric'],
            'pe16_price' => ['nullable', 'numeric'],
            'item_total_amount' => ['nullable', 'numeric'],
            'pe1_gram_price' => ['nullable', 'numeric'],
            'ready_to_sale_gram' => ['nullable', 'numeric'],
            'ready_to_sale_amount' => ['nullable', 'numeric'],
            'diamond_qty' => ['nullable', 'numeric'],
            'gem_qty' => ['nullable', 'numeric'],
            'diamond_carat' => ['nullable', 'numeric'],
            'gem_carat' => ['nullable', 'numeric'],
            'item_total_gram' => ['nullable', 'numeric'],
            'ready_to_sale_price' => ['nullable', 'numeric'],
            'w_diamond_gold_gram' => ['nullable', 'numeric'],
            'w_diamond_gram' => ['nullable', 'numeric'],
            'w_gold_gram' => ['nullable', 'numeric'],
            'w_deduction_gram' => ['nullable', 'numeric'],
            'w_total_gram' => ['nullable', 'numeric'],
            'gold_rate' => ['nullable', 'numeric'],
            'gold_price' => ['nullable', 'numeric'],
            'diamond_cost_calc' => ['nullable', 'numeric'],
            'service_cost_calc' => ['nullable', 'numeric'],
            'tax_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'gold_cost_voucher' => ['nullable', 'numeric'],
            'diamond_cost_voucher' => ['nullable', 'numeric'],
            'item_value_voucher' => ['nullable', 'numeric'],
            'deduction_cost_voucher' => ['nullable', 'numeric'],
            'service_cost_voucher' => ['nullable', 'numeric'],
            'tax_voucher' => ['nullable', 'numeric'],
            'total_due_voucher' => ['required', 'numeric', 'gt:0'],
            'sale_amount' => ['nullable', 'numeric'],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
            'discount_percent' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'cashier_name' => ['nullable', 'string', 'max:160'],
            'branch_manager_name' => ['nullable', 'string', 'max:160'],
            'sale_name' => ['nullable', 'string', 'max:160'],
            'operation_group' => ['nullable', 'string', 'max:160'],
            'sale_type' => ['nullable', 'string', Rule::in(['normal', 'promotion', 'exchange', 'sale'])],
            'sale_reason' => ['nullable', 'array'],
            'status' => ['nullable', 'string', Rule::in(['draft', 'issued', 'paid', 'cancelled', 'void'])],
            'notes' => ['nullable', 'string', 'max:2000'],
        ], [
            'invoice_no.unique' => 'This invoice number is already in use.',
        ]);

        foreach (['book_type', 'customer_name', 'customer_phone', 'nrc_no', 'township',
            'state_region', 'item_code', 'display_label', 'item_category', 'item_name', 'density',
            'density_prefix', 'production_type', 'descriptions', 'cashier_name', 'branch_manager_name', 'sale_name',
            'operation_group', 'notes'] as $key) {
            if (array_key_exists($key, $validated)) {
                $v = trim((string) ($validated[$key] ?? ''));
                $validated[$key] = $v === '' ? null : $v;
            }
        }
        if (array_key_exists('customer_phone', $validated)) {
            $validated['customer_phone'] = $this->normalizePhone($validated['customer_phone']);
        }
        if (array_key_exists('nrc_no', $validated)) {
            $validated['nrc_no'] = Nrc::normalizeBurmese($validated['nrc_no']);
        }

        // Canonical book target + matching label — legacy book_type strings
        // resolve to 'cash_book' unless they name the director office book.
        $target = $validated['book_target']
            ?? LedgerEntry::bookTargetOf($validated['book_type'] ?? null);
        $validated['book_target'] = $target;
        $validated['book_type'] = LedgerEntry::BOOK_LABELS[$target];

        if (array_key_exists('sale_reason', $validated)) {
            $validated['sale_reason'] = $this->sanitizeSaleReason($validated['sale_reason']);
            $checked = collect($validated['sale_reason'] ?? [])
                ->filter(fn ($r) => ($r['on'] ?? false) === true)
                ->keys();
            if ($checked->isEmpty()) {
                throw ValidationException::withMessages([
                    'sale_reason' => ['Select ပုံမှန်အရောင်း or Promotion အရောင်း.'],
                ]);
            }
            $validated['sale_type'] = $checked->count() === 1 ? $checked->first() : null;
        }

        $validated['metal_type'] = StockTypes::normalizeMetalKey(
            (string) ($validated['metal_type'] ?? $metal),
        );

        // tax_percent is a NOT NULL column (default 5) — an explicit null from
        // the client would violate the constraint on insert/update.
        $validated['tax_percent'] = $validated['tax_percent'] ?? 5;

        return $validated;
    }

    /** Staff may only sell stock currently at their assigned branch. */
    private function assertStaffSaleScope(Request $request, string $orgId, array $validated): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if (! $locked) {
            return;
        }
        if ((string) ($validated['branch_id'] ?? '') !== $locked) {
            throw ValidationException::withMessages([
                'branch_id' => ['You can only create sale invoices for your assigned branch.'],
            ]);
        }
        $inventoryId = $validated['inventory_id'] ?? null;
        if (! $inventoryId) {
            return;
        }
        $metal = StockTypes::normalizeMetalKey((string) ($validated['metal_type'] ?? ''));
        if (! StockTypes::isJewelleryMetal($metal)) {
            throw ValidationException::withMessages([
                'metal_type' => ['Invalid jewellery metal type.'],
            ]);
        }
        $model = StockTypes::inventoryModel($metal);
        $inv = $model::query()
            ->where('organization_id', $orgId)
            ->whereKey($inventoryId)
            ->first();
        StaffStockBranch::assertInventoryAllowed($inv, $locked, $orgId);
    }

    /**
     * Normalize the အကြောင်းအရာ rows: only ပုံမှန်အရောင်း / Promotion အရောင်း,
     * percent values clamped to 0–100, remark trimmed. Null when nothing
     * is selected and no value was entered.
     */
    private function sanitizeSaleReason(mixed $raw): ?array
    {
        if (! is_array($raw)) {
            return null;
        }
        $out = [];
        foreach (['normal', 'promotion'] as $type) {
            $row = $raw[$type] ?? null;
            if (! is_array($row)) {
                continue;
            }
            $clean = [
                'on' => filter_var($row['on'] ?? false, FILTER_VALIDATE_BOOLEAN),
                'exchange_pct' => $this->nullableNum($row['exchange_pct'] ?? null),
                'sale_pct' => $this->nullableNum($row['sale_pct'] ?? null),
                'remark' => $this->nullableStr($row['remark'] ?? null, 500),
            ];
            foreach (['exchange_pct', 'sale_pct'] as $key) {
                if ($clean[$key] !== null) {
                    $clean[$key] = min(100, max(0, $clean[$key]));
                }
            }
            if (! $clean['on'] && $clean['exchange_pct'] === null
                && $clean['sale_pct'] === null && $clean['remark'] === null) {
                continue;
            }
            $out[$type] = $clean;
        }

        return $out ?: null;
    }

    private function orgQuery(): Builder
    {
        return SalesInvoice::query()
            ->where('organization_id', $this->context->organizationId());
    }

    /** Myanmar digits → ASCII, `00…`/`95…` international → `+…`, etc. */
    private function normalizePhone(mixed $raw): ?string
    {
        return PhoneNumber::normalize($raw);
    }

    private function nullableStr(mixed $raw, int $max): ?string
    {
        $v = trim((string) ($raw ?? ''));

        return $v === '' ? null : mb_substr($v, 0, $max);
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

        return is_numeric($raw) ? (float) $raw : null;
    }

    private function nullableDate(mixed $raw): ?string
    {
        $v = trim((string) ($raw ?? ''));
        if ($v === '') {
            return null;
        }
        if (is_numeric($v)) {
            try {
                return \PhpOffice\PhpSpreadsheet\Shared\Date::excelToDateTimeObject((float) $v)->format('Y-m-d');
            } catch (\Throwable) {
                return null;
            }
        }
        foreach (['Y-m-d', 'd/m/Y', 'm/d/Y', 'Y/m/d'] as $fmt) {
            $dt = \DateTime::createFromFormat($fmt, $v);
            if ($dt) {
                return $dt->format('Y-m-d');
            }
        }

        return null;
    }

    private function streamSheet(string $filename, array $rows, string $format = 'xlsx'): StreamedResponse
    {
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $columns) {
            foreach ($columns as $c => $value) {
                $text = (string) ($value ?? '');
                if ($format === 'csv' && preg_match('/^[=+@\-\t\r]/', $text)) {
                    $text = "'".$text;
                }
                $sheet->setCellValueExplicit([$c + 1, $r + 1], $text, DataType::TYPE_STRING);
            }
        }
        $writer = $format === 'csv' ? new CsvWriter($book) : new XlsxWriter($book);

        return response()->streamDownload(function () use ($writer, $book) {
            $writer->save('php://output');
            $book->disconnectWorksheets();
        }, $filename, ['Content-Type' => $format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    }
}
