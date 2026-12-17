<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\GoldAdjustment;
use App\Modules\FaSr\Models\GoldInventory;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Support\GoldWeight;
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

class GoldAdjustmentController extends Controller
{
    private const EXPORT_HEADERS = [
        'Adjustment Date',
        'Repair Invoice',
        'Item Code',
        'Item Category',
        'Original ကျပ်',
        'Original ပဲ',
        'Original ရွေး',
        'Original Gram',
        'Finish ကျပ်',
        'Finish ပဲ',
        'Finish ရွေး',
        'Finish Gram',
        'Adjustment ကျပ်',
        'Adjustment ပဲ',
        'Adjustment ရွေး',
        'Adjustment Gram',
        'Remark',
    ];

    /** Writable column header => [attr, type] for import. */
    private const IMPORT_FIELD_MAP = [
        'Adjustment Date' => ['adjustment_date', 'date'],
        'Repair Invoice' => ['repair_invoice', 'str'],
        'Item Code' => ['item_code', 'str'],
        'Item Category' => ['item_category', 'str'],
        'Original ကျပ်' => ['original_kyat', 'num'],
        'Original ပဲ' => ['original_pe', 'num'],
        'Original ရွေး' => ['original_ywe', 'num'],
        'Finish ကျပ်' => ['finish_kyat', 'num'],
        'Finish ပဲ' => ['finish_pe', 'num'],
        'Finish ရွေး' => ['finish_ywe', 'num'],
        'Remark' => ['remark', 'str'],
        // Legacy English header names (older templates) still import.
        'Original Kyat' => ['original_kyat', 'num'],
        'Original Pe' => ['original_pe', 'num'],
        'Original Ywe' => ['original_ywe', 'num'],
        'Finish Kyat' => ['finish_kyat', 'num'],
        'Finish Pe' => ['finish_pe', 'num'],
        'Finish Ywe' => ['finish_ywe', 'num'],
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
     * Excel lookup: Original Weight = SUMIFS('Gold Inventory'!M:O, 'Gold Inventory'!C:C, ItemCode)
     * summed per kyat/pe/ywe column. Item Category falls back to the latest
     * inventory row, then Item Master.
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

        $orgId = $this->context->organizationId();

        $sums = GoldInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->selectRaw('sum(original_kyat) as kyat, sum(original_pe) as pe, sum(original_ywe) as ywe')
            ->first();

        $latest = GoldInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->orderByDesc('created_at')
            ->first();

        $master = ItemMaster::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->first();

        if (! $latest && ! $master) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => 'Item code not found in Gold Inventory or Item Master',
            ]);
        }

        // Fall back to the master's total gram (decomposed) when no inventory rows.
        $hasInventoryWeight = $latest !== null
            && ((float) ($sums->kyat ?? 0) !== 0.0 || (float) ($sums->pe ?? 0) !== 0.0 || (float) ($sums->ywe ?? 0) !== 0.0);
        $original = $hasInventoryWeight
            ? ['kyat' => (float) $sums->kyat, 'pe' => (float) $sums->pe, 'ywe' => (float) $sums->ywe]
            : (GoldWeight::decompose($master?->total_gram) ?? ['kyat' => null, 'pe' => null, 'ywe' => null]);

        $stockQuery = GoldInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code);
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            StaffStockBranch::scopeInventoryQuery($stockQuery, $locked, $orgId);
        }

        $stockRows = $stockQuery
            ->get(['id', 'internal_purchase', 'stock_branch', 'stock_branch_id', 'branch_id'])
            ->map(fn (GoldInventory $inv) => [
                'id' => $inv->id,
                'branch' => trim((string) ($inv->stock_branch ?: $inv->internal_purchase)) ?: '—',
            ])
            ->values();

        return response()->json([
            'success' => true,
            'data' => [
                'rows' => $stockRows,
                'item_code' => $code,
                'item_category' => $latest?->item_category ?? $master?->item_category,
                'original_kyat' => $original['kyat'],
                'original_pe' => $original['pe'],
                'original_ywe' => $original['ywe'],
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

        $row = GoldAdjustment::create([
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

    private function assertStaffInventory(Request $request, ?string $inventoryId): void
    {
        $locked = StaffStockBranch::lockedId($request);
        if (! $locked || ! $inventoryId) {
            return;
        }
        $orgId = $this->context->organizationId();
        $inv = GoldInventory::query()
            ->where('organization_id', $orgId)
            ->where('id', $inventoryId)
            ->first(['id', 'stock_branch_id', 'stock_branch', 'branch_id', 'internal_purchase']);
        StaffStockBranch::assertInventoryAllowed($inv, $locked, $orgId);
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

    public function template(): StreamedResponse
    {
        // Full sheet layout; gram columns carry live kpy→gram formulas and the
        // Adj block decomposes P = L − H like the workbook's TRUNC pattern.
        return $this->streamSheet('Gold Adjustment Template.xlsx', [
            self::EXPORT_HEADERS,
            [
                '2026-12-07',
                'RI-001',
                'GLD-1001',
                'လက်စွပ်',
                1,
                7,
                5.2,
                '=((((G2/8)+F2)/16)+E2)*16.329',
                1,
                8,
                2.1,
                '=((((K2/8)+J2)/16)+I2)*16.329',
                '=TRUNC(P2/16.329)',
                '=TRUNC(((P2/16.329)-M2)*16)',
                '=((((P2/16.329)-M2)*16)-N2)*8',
                '=L2-H2',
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
                $row->original_kyat,
                $row->original_pe,
                $row->original_ywe,
                $row->original_gram,
                $row->finish_kyat,
                $row->finish_pe,
                $row->finish_ywe,
                $row->finish_gram,
                $row->adj_kyat,
                $row->adj_pe,
                $row->adj_ywe,
                $row->adj_gram,
                $row->remark,
            ];
        }

        return $this->streamSheet("Gold Adjustment.{$format}", $data, $format);
    }

    public function import(Request $request)
    {
        $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:10240'],
        ]);

        $rows = IOFactory::load($request->file('file')->getRealPath())
            ->getActiveSheet()
            ->toArray(null, true, true, false);

        if ($rows === []) {
            return response()->json(['success' => true, 'data' => ['imported' => 0]]);
        }

        $headerMap = [];
        foreach (($rows[0] ?? []) as $i => $rawHeader) {
            $name = trim((string) $rawHeader);
            if (isset(self::IMPORT_FIELD_MAP[$name])) {
                $headerMap[$i] = self::IMPORT_FIELD_MAP[$name];
            }
        }
        if ($headerMap === []) {
            return response()->json([
                'success' => false,
                'message' => 'Unrecognized column layout. Expected the gold adjustment export format or the import template.',
                'data' => ['expected' => self::EXPORT_HEADERS],
            ], 422);
        }

        $orgId = $this->context->organizationId();
        $imported = 0;
        $maxSort = (int) $this->orgQuery()->max('sort_order');

        foreach ($rows as $i => $row) {
            if ($i === 0) {
                continue;
            }

            $attrs = [];
            foreach ($headerMap as $col => [$attr, $type]) {
                $raw = $row[$col] ?? null;
                $attrs[$attr] = match ($type) {
                    'date' => $this->nullableDate($raw),
                    'num' => $this->nullableNum($raw),
                    default => $this->nullableStr($raw, $attr === 'remark' ? 500 : 120),
                };
            }

            // Require at least item code or repair invoice or any finish value
            if (($attrs['item_code'] ?? null) === null && ($attrs['repair_invoice'] ?? null) === null) {
                continue;
            }

            // Fill Original Weight from Gold Inventory when all parts are blank
            if (($attrs['item_code'] ?? null) !== null
                && ($attrs['original_kyat'] ?? null) === null
                && ($attrs['original_pe'] ?? null) === null
                && ($attrs['original_ywe'] ?? null) === null) {
                $sums = GoldInventory::query()
                    ->where('organization_id', $orgId)
                    ->where('item_code', $attrs['item_code'])
                    ->selectRaw('sum(original_kyat) as kyat, sum(original_pe) as pe, sum(original_ywe) as ywe')
                    ->first();
                if ($sums && ((float) $sums->kyat !== 0.0 || (float) $sums->pe !== 0.0 || (float) $sums->ywe !== 0.0)) {
                    $attrs['original_kyat'] = (float) $sums->kyat;
                    $attrs['original_pe'] = (float) $sums->pe;
                    $attrs['original_ywe'] = (float) $sums->ywe;
                }
                if (($attrs['item_category'] ?? null) === null) {
                    $attrs['item_category'] = GoldInventory::query()
                        ->where('organization_id', $orgId)
                        ->where('item_code', $attrs['item_code'])
                        ->orderByDesc('created_at')
                        ->value('item_category');
                }
            }

            // Adjustments must bind to a stock row — bind to the earliest
            // live row of the code, or skip when the code has none.
            $inventoryId = $attrs['item_code']
                ? GoldInventory::query()
                    ->where('organization_id', $orgId)
                    ->where('item_code', $attrs['item_code'])
                    ->orderBy('created_at')
                    ->value('id')
                : null;
            if ($inventoryId === null) {
                continue;
            }

            $maxSort += 10;
            GoldAdjustment::create([
                ...$attrs,
                'organization_id' => $orgId,
                'inventory_id' => $inventoryId,
                'sort_order' => $maxSort,
            ]);
            $imported++;
            $touchedCodes[] = trim((string) ($attrs['item_code'] ?? ''));
        }

        foreach (array_unique(array_filter($touchedCodes ?? [])) as $code) {
            $this->resyncInventoryAdjustment($orgId, $code);
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} gold adjustment row(s)",
        ]);
    }

    /**
     * Keep the inventory row's stored Adjustment weight equal to what
     * withAdjustment() displays — the latest surviving record's adj gram
     * (or cleared when none remain).
     */
    private function resyncInventoryAdjustment(string $orgId, ?string $itemCode): void
    {
        $code = trim((string) $itemCode);
        if ($code === '') {
            return;
        }

        $byRow = [];
        GoldAdjustment::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->get()
            ->each(function (GoldAdjustment $adj) use (&$byRow) {
                if ($adj->inventory_id !== null) {
                    $byRow[(string) $adj->inventory_id] ??= $adj;
                }
            });

        GoldInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->get(['id'])
            ->each(function (GoldInventory $row) use ($byRow) {
                $row->update(['adjustment_gram' => ($byRow[(string) $row->id] ?? null)?->adj_gram]);
            });
    }

    private function orgQuery()
    {
        return GoldAdjustment::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('sort_order')
            ->orderBy('created_at');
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
                Rule::exists('fa_sr_gold_inventories', 'id')
                    ->where('organization_id', $this->context->organizationId()),
            ],
            'item_category' => ['nullable', 'string', 'max:120'],
            'original_kyat' => ['nullable', 'numeric'],
            'original_pe' => ['nullable', 'numeric'],
            'original_ywe' => ['nullable', 'numeric'],
            'finish_kyat' => ['nullable', 'numeric'],
            'finish_pe' => ['nullable', 'numeric'],
            'finish_ywe' => ['nullable', 'numeric'],
            'remark' => ['nullable', 'string', 'max:500'],
        ]);

        // The bound stock row must belong to the same item code.
        if (($validated['inventory_id'] ?? null) && trim((string) ($validated['item_code'] ?? '')) !== '') {
            $rowCode = GoldInventory::query()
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
