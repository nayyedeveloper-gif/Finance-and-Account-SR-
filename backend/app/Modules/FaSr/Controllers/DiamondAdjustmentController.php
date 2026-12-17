<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\DiamondAdjustment;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Support\StaffEditWindow;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DiamondAdjustmentController extends Controller
{
    /** Writable columns for template / import. */
    private const EXPORT_HEADERS = [
        'Adjustment Date',
        'Repair Invoice',
        'Item Code',
        'Item Category',
        'Original Diamond Qty',
        'Original Gem Qty',
        'Original Diamond Carat',
        'Original Gem Carat',
        'Original Total Gram',
        'Original Amount',
        'Finish Diamond Qty',
        'Finish Gem Qty',
        'Finish Diamond Carat',
        'Finish Gem Carat',
        'Finish Total Gram',
        'Finish Amount',
        'Adj Diamond Qty',
        'Adj Gem Qty',
        'Adj Diamond Carat',
        'Adj Gem Carat',
        'Adj Total Gram',
        'Adj Amount',
        'Remark',
    ];

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $query = $this->orgQuery()->with('inventory:id,internal_purchase,stock_branch,stock_branch_id,branch_id');

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('item_code', 'like', "%{$search}%")
                    ->orWhere('repair_invoice', 'like', "%{$search}%")
                    ->orWhere('item_category', 'like', "%{$search}%")
                    ->orWhere('remark', 'like', "%{$search}%");
            });
        }

        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $orgId = $this->context->organizationId();
            $query->whereHas('inventory', function ($q) use ($locked, $orgId) {
                StaffStockBranch::scopeInventoryQuery($q, $locked, $orgId);
            });
        }

        return response()->json([
            'success' => true,
            'data' => $query->get(),
        ]);
    }

    /**
     * Lookups against Item Master by Item Code.
     *
     * D = item_category
     * E..I = dia_qty, gems_qty, diamond_carat, gems_carat, total_gram
     * J = ready_to_sale_price (fallback original_price)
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

        // Live stock rows for this code — the adjustment is bound to one
        // of them so each branch keeps its own adjustment. Each row also
        // carries its live Ready to Sale amount (original + GIA + latest
        // adjustment) — that is the Original Amount baseline, not the
        // Item Master's raw original price.
        $giaSum = $this->giaPriceSum($this->context->organizationId(), $code);

        $orgId = $this->context->organizationId();
        $stockQuery = DiamondInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code);
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            StaffStockBranch::scopeInventoryQuery($stockQuery, $locked, $orgId);
        }

        $stockRows = $stockQuery
            ->orderBy('created_at')
            ->get(['id', 'internal_purchase', 'stock_branch', 'stock_branch_id', 'branch_id', 'original_price', 'adjustment'])
            ->map(function (DiamondInventory $inv) use ($giaSum) {
                $rts = $inv->original_price === null && $inv->adjustment === null && $giaSum === null
                    ? null
                    : (float) ($inv->original_price ?? 0) + (float) ($giaSum ?? 0) + (float) ($inv->adjustment ?? 0);

                return [
                    'id' => $inv->id,
                    'branch' => trim((string) ($inv->stock_branch ?: $inv->internal_purchase)) ?: '—',
                    'ready_to_sale_price' => $rts,
                ];
            })
            ->values();

        return response()->json([
            'success' => true,
            'data' => [
                'rows' => $stockRows,
                'item_code' => $row->item_code,
                'item_category' => $row->item_category,
                'original_diamond_qty' => $row->dia_qty,
                'original_gem_qty' => $row->gems_qty,
                'original_diamond_carat' => $row->diamond_carat,
                'original_gem_carat' => $row->gems_carat,
                'original_total_gram' => $row->total_gram,
                'original_amount' => $stockRows->first()['ready_to_sale_price']
                    ?? $row->ready_to_sale_price
                    ?? $row->original_price,
            ],
        ]);
    }

    public function show(Request $request, string $id)
    {
        $row = $this->orgQuery()->with('inventory:id,internal_purchase,stock_branch,stock_branch_id,branch_id')->findOrFail($id);
        StaffStockBranch::abortUnlessInventoryAllowed(
            $row->inventory,
            StaffStockBranch::lockedId($request),
            $this->context->organizationId(),
        );

        return response()->json([
            'success' => true,
            'data' => $row,
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request);
        $this->assertStaffInventory($request, $validated['inventory_id'] ?? null);
        $maxSort = (int) $this->orgQuery()->max('sort_order');

        $row = DiamondAdjustment::create([
            ...$validated,
            'organization_id' => $orgId,
            'sort_order' => $validated['sort_order'] ?? ($maxSort + 10),
        ]);
        $this->resyncInventoryAdjustment($orgId, $row->item_code);

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Adjustment row created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $row = $this->orgQuery()->with('inventory:id,internal_purchase,stock_branch,stock_branch_id,branch_id')->findOrFail($id);
        StaffStockBranch::abortUnlessInventoryAllowed(
            $row->inventory,
            StaffStockBranch::lockedId($request),
            $this->context->organizationId(),
        );
        StaffEditWindow::assertEditable($request, $row->created_at);
        $oldCode = $row->item_code;
        $validated = $this->validatePayload($request);
        $this->assertStaffInventory($request, $validated['inventory_id'] ?? null);
        $row->update($validated);
        $orgId = $this->context->organizationId();
        $this->resyncInventoryAdjustment($orgId, $oldCode);
        if (trim((string) $row->item_code) !== trim((string) $oldCode)) {
            $this->resyncInventoryAdjustment($orgId, $row->item_code);
        }

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Adjustment row updated',
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $row = $this->orgQuery()->with('inventory:id,internal_purchase,stock_branch,stock_branch_id,branch_id')->findOrFail($id);
        StaffStockBranch::abortUnlessInventoryAllowed(
            $row->inventory,
            StaffStockBranch::lockedId($request),
            $this->context->organizationId(),
        );
        $code = $row->item_code;
        $row->delete();
        $this->resyncInventoryAdjustment($this->context->organizationId(), $code);

        return response()->json([
            'success' => true,
            'message' => 'Adjustment row deleted',
        ]);
    }

    private function assertStaffInventory(Request $request, ?string $inventoryId): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if (! $locked || ! $inventoryId) {
            return;
        }
        $orgId = $this->context->organizationId();
        $inv = DiamondInventory::query()
            ->where('organization_id', $orgId)
            ->where('id', $inventoryId)
            ->first(['id', 'stock_branch_id', 'stock_branch', 'branch_id', 'internal_purchase']);
        StaffStockBranch::assertInventoryAllowed($inv, $locked, $orgId);
    }

    public function template(): StreamedResponse
    {
        // Full table layout (same as export). Adj columns carry live
        // Finish−Original formulas mirroring the model's diff() accessors.
        return $this->streamSheet('Diamond Adjustment Template.xlsx', [
            self::EXPORT_HEADERS,
            [
                '2026-12-01',
                'RI-001',
                'MEE-10048262',
                'နားကပ်',
                1,
                '',
                0.03,
                '',
                0.88,
                969000,
                1,
                '',
                0.03,
                '',
                0.90,
                980000,
                '=K2-E2',
                '=L2-F2',
                '=M2-G2',
                '=N2-H2',
                '=O2-I2',
                '=P2-J2',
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

        $query = $this->orgQuery();
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('item_code', 'like', "%{$search}%")
                    ->orWhere('repair_invoice', 'like', "%{$search}%")
                    ->orWhere('item_category', 'like', "%{$search}%")
                    ->orWhere('remark', 'like', "%{$search}%");
            });
        }

        $data = [self::EXPORT_HEADERS];
        foreach ($query->get() as $row) {
            $data[] = [
                optional($row->adjustment_date)?->format('Y-m-d'),
                $row->repair_invoice,
                $row->item_code,
                $row->item_category,
                $row->original_diamond_qty,
                $row->original_gem_qty,
                $row->original_diamond_carat,
                $row->original_gem_carat,
                $row->original_total_gram,
                $row->original_amount,
                $row->finish_diamond_qty,
                $row->finish_gem_qty,
                $row->finish_diamond_carat,
                $row->finish_gem_carat,
                $row->finish_total_gram,
                $row->finish_amount,
                $row->adj_diamond_qty,
                $row->adj_gem_qty,
                $row->adj_diamond_carat,
                $row->adj_gem_carat,
                $row->adj_total_gram,
                $row->adj_amount,
                $row->remark,
            ];
        }

        return $this->streamSheet("Diamond Adjustment.{$format}", $data, $format);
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

        $headerProbe = trim((string) ($rows[0][16] ?? ''));
        $exportLayout = strcasecmp($headerProbe, 'Adj Diamond Qty') === 0;

        foreach ($rows as $i => $row) {
            $first = trim((string) ($row[0] ?? ''));
            $code = trim((string) ($row[2] ?? ''));

            if ($i === 0 && (
                strcasecmp($first, 'Adjustment Date') === 0
                || strcasecmp($code, 'Item Code') === 0
            )) {
                continue;
            }

            // Require at least item code or repair invoice or any finish value
            $invoice = $this->nullableStr($row[1] ?? null, 120);
            if ($code === '' && $invoice === null) {
                continue;
            }
            if ($code !== '' && mb_strlen($code) > 120) {
                continue;
            }

            $attrs = [
                'adjustment_date' => $this->nullableDate($row[0] ?? null),
                'repair_invoice' => $invoice,
                'item_code' => $code === '' ? null : $code,
                'item_category' => $this->nullableStr($row[3] ?? null, 120),
                'original_diamond_qty' => $this->nullableNum($row[4] ?? null),
                'original_gem_qty' => $this->nullableNum($row[5] ?? null),
                'original_diamond_carat' => $this->nullableNum($row[6] ?? null),
                'original_gem_carat' => $this->nullableNum($row[7] ?? null),
                'original_total_gram' => $this->nullableNum($row[8] ?? null),
                'original_amount' => $this->nullableNum($row[9] ?? null),
                'finish_diamond_qty' => $this->nullableNum($row[10] ?? null),
                'finish_gem_qty' => $this->nullableNum($row[11] ?? null),
                'finish_diamond_carat' => $this->nullableNum($row[12] ?? null),
                'finish_gem_carat' => $this->nullableNum($row[13] ?? null),
                'finish_total_gram' => $this->nullableNum($row[14] ?? null),
                'finish_amount' => $this->nullableNum($row[15] ?? null),
                'remark' => $this->nullableStr(
                    $exportLayout ? ($row[22] ?? null) : ($row[16] ?? null),
                    500
                ),
            ];

            // Fill Original from Item Master when item_code present and originals blank
            $autoFilled = $attrs['item_code'] && $this->originalsEmpty($attrs);
            if ($autoFilled) {
                $master = ItemMaster::query()
                    ->where('organization_id', $orgId)
                    ->where('item_code', $attrs['item_code'])
                    ->first();
                if ($master) {
                    $attrs['item_category'] = $attrs['item_category'] ?? $master->item_category;
                    $attrs['original_diamond_qty'] = $master->dia_qty;
                    $attrs['original_gem_qty'] = $master->gems_qty;
                    $attrs['original_diamond_carat'] = $master->diamond_carat;
                    $attrs['original_gem_carat'] = $master->gems_carat;
                    $attrs['original_total_gram'] = $master->total_gram;
                    $attrs['original_amount'] = $master->ready_to_sale_price ?? $master->original_price;
                }
            }

            // Adjustments must bind to a stock row — bind to the earliest
            // live row of the code, or skip when the code has none.
            $boundRow = $attrs['item_code']
                ? DiamondInventory::query()
                    ->where('organization_id', $orgId)
                    ->where('item_code', $attrs['item_code'])
                    ->orderBy('created_at')
                    ->first(['id', 'original_price', 'adjustment'])
                : null;
            if ($boundRow === null) {
                continue;
            }
            $inventoryId = $boundRow->id;

            // Auto-filled Original Amount tracks the bound row's live
            // Ready to Sale (original + GIA + adjustment), not the Item
            // Master's raw original price.
            if ($autoFilled) {
                $gia = $this->giaPriceSum($orgId, (string) $attrs['item_code']);
                if ($boundRow->original_price !== null || $boundRow->adjustment !== null || $gia !== null) {
                    $attrs['original_amount'] = (float) ($boundRow->original_price ?? 0)
                        + (float) ($gia ?? 0)
                        + (float) ($boundRow->adjustment ?? 0);
                }
            }

            $maxSort += 10;
            DiamondAdjustment::create([
                ...$attrs,
                'organization_id' => $orgId,
                'inventory_id' => $inventoryId,
                'sort_order' => $maxSort,
            ]);
            $imported++;
            $touchedCodes[] = $code;
        }

        foreach (array_unique(array_filter($touchedCodes ?? [])) as $code) {
            $this->resyncInventoryAdjustment($orgId, $code);
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} diamond adjustment row(s)",
        ]);
    }

    /**
     * Keep the inventory row's stored Adjustment amount equal to what
     * withAdjustment() displays — the latest surviving record's adj amount
     * (or cleared when none remain).
     */
    /**
     * Keep each inventory row's stored Adjustment amount equal to the latest
     * adjustment bound to that row, or null when none exists. The amount is
     * strictly derived per row — create, edit, rebind and delete all resync.
     */
    private function resyncInventoryAdjustment(string $orgId, ?string $itemCode): void
    {
        $code = trim((string) $itemCode);
        if ($code === '') {
            return;
        }

        $byRow = [];
        DiamondAdjustment::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->get()
            ->each(function (DiamondAdjustment $adj) use (&$byRow) {
                if ($adj->inventory_id !== null) {
                    $byRow[(string) $adj->inventory_id] ??= $adj;
                }
            });

        DiamondInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->get(['id'])
            ->each(function (DiamondInventory $row) use ($byRow) {
                $row->update(['adjustment' => ($byRow[(string) $row->id] ?? null)?->adj_amount]);
            });
    }

    /**
     * Live GIA Price sum for an item code — the parent's `price` is a
     * computed accessor (Σ(Q + W − X + Z) over cards), not a column, so it
     * must be summed in PHP. Mirrors DiamondInventoryController::giaPriceSums.
     */
    private function giaPriceSum(string $orgId, string $code): ?float
    {
        $code = trim($code);
        if ($code === '') {
            return null;
        }

        $sum = 0.0;
        $any = false;
        foreach (
            GiaPrice::query()
                ->where('organization_id', $orgId)
                ->where('item_code', $code)
                ->get() as $entry
        ) {
            if ($entry->price === null) {
                continue;
            }
            $any = true;
            $sum += (float) $entry->price;
        }

        return $any ? $sum : null;
    }

    private function orgQuery()
    {
        return DiamondAdjustment::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('sort_order')
            ->orderBy('created_at');
    }

    /** @param  array<string, mixed>  $attrs */
    private function originalsEmpty(array $attrs): bool
    {
        foreach ([
            'original_diamond_qty',
            'original_gem_qty',
            'original_diamond_carat',
            'original_gem_carat',
            'original_total_gram',
            'original_amount',
        ] as $key) {
            if ($attrs[$key] !== null) {
                return false;
            }
        }

        return true;
    }

    private function validatePayload(Request $request): array
    {
        $validated = $request->validate([
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:999999'],
            'adjustment_date' => ['nullable', 'date'],
            'repair_invoice' => ['nullable', 'string', 'max:120'],
            'item_code' => ['nullable', 'string', 'max:120'],
            'inventory_id' => [
                'required',
                'uuid',
                Rule::exists('fa_sr_diamond_inventories', 'id')
                    ->where('organization_id', $this->context->organizationId()),
            ],
            'item_category' => ['nullable', 'string', 'max:120'],
            'original_diamond_qty' => ['nullable', 'numeric'],
            'original_gem_qty' => ['nullable', 'numeric'],
            'original_diamond_carat' => ['nullable', 'numeric'],
            'original_gem_carat' => ['nullable', 'numeric'],
            'original_total_gram' => ['nullable', 'numeric'],
            'original_amount' => ['nullable', 'numeric'],
            'finish_diamond_qty' => ['nullable', 'numeric'],
            'finish_gem_qty' => ['nullable', 'numeric'],
            'finish_diamond_carat' => ['nullable', 'numeric'],
            'finish_gem_carat' => ['nullable', 'numeric'],
            'finish_total_gram' => ['nullable', 'numeric'],
            'finish_amount' => ['nullable', 'numeric'],
            'remark' => ['nullable', 'string', 'max:500'],
        ]);

        // The bound stock row must belong to the same item code.
        if (($validated['inventory_id'] ?? null) && trim((string) ($validated['item_code'] ?? '')) !== '') {
            $rowCode = DiamondInventory::query()
                ->where('id', $validated['inventory_id'])
                ->value('item_code');
            if (trim((string) $rowCode) !== trim((string) $validated['item_code'])) {
                throw ValidationException::withMessages([
                    'inventory_id' => 'The selected stock row does not belong to this item code.',
                ]);
            }
        }

        foreach ([
            'repair_invoice',
            'item_code',
            'item_category',
            'remark',
        ] as $key) {
            if (array_key_exists($key, $validated)) {
                $v = trim((string) ($validated[$key] ?? ''));
                $validated[$key] = $v === '' ? null : $v;
            }
        }

        return $validated;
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
