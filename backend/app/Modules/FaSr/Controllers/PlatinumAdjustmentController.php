<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Models\PlatinumAdjustment;
use App\Modules\FaSr\Models\PlatinumInventory;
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

class PlatinumAdjustmentController extends Controller
{
    /** Writable columns for template / import (computed Adjustment Gram is export-only). */
    private const EXPORT_HEADERS = [
        'Adjustment Date',
        'Repair Invoice',
        'Item Code',
        'Item Category',
        'Original Gram',
        'Repair Finish Gram',
        'Adjustment Gram',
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
     * Excel lookup: E = SUMIFS('Platinum Inventory'!N:N, 'Platinum Inventory'!C:C, ItemCode)
     * Item Category falls back to the latest inventory row, then Item Master.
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

        $sum = (float) PlatinumInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->sum('original_gram');

        $latest = PlatinumInventory::query()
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
                'message' => 'Item code not found in Platinum Inventory or Item Master',
            ]);
        }

        $stockQuery = PlatinumInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code);
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            StaffStockBranch::scopeInventoryQuery($stockQuery, $locked, $orgId);
        }

        $stockRows = $stockQuery
            ->get(['id', 'internal_purchase', 'stock_branch', 'stock_branch_id', 'branch_id'])
            ->map(fn (PlatinumInventory $inv) => [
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
                'original_gram' => $sum > 0 ? $sum : ($latest?->original_gram ?? $master?->total_gram),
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

        $row = PlatinumAdjustment::create([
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
        $inv = PlatinumInventory::query()
            ->where('organization_id', $orgId)
            ->where('id', $inventoryId)
            ->first(['id', 'stock_branch_id', 'stock_branch', 'branch_id', 'internal_purchase']);
        StaffStockBranch::assertInventoryAllowed($inv, $locked, $orgId);
    }

    public function template(): StreamedResponse
    {
        // Full table layout (same as export). Adjustment Gram is a live
        // Finish−Original formula mirroring the model's diff() accessor.
        return $this->streamSheet('Platinum Adjustment Template.xlsx', [
            self::EXPORT_HEADERS,
            [
                '2026-12-05',
                'RI-001',
                'PLT-1001',
                'လက်စွပ်',
                5.5,
                5.62,
                '=F2-E2',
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
                $row->original_gram,
                $row->finish_gram,
                $row->adj_gram,
                $row->remark,
            ];
        }

        return $this->streamSheet("Platinum Adjustment.{$format}", $data, $format);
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

        // Import layout: Remark at index 6. Export layout inserts Adjustment Gram at 6, Remark at 7.
        $headerProbe = trim((string) ($rows[0][6] ?? ''));
        $exportLayout = strcasecmp($headerProbe, 'Adjustment Gram') === 0;
        $remarkIndex = $exportLayout ? 7 : 6;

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
                'original_gram' => $this->nullableNum($row[4] ?? null),
                'finish_gram' => $this->nullableNum($row[5] ?? null),
                'remark' => $this->nullableStr($row[$remarkIndex] ?? null, 500),
            ];

            // Fill Original Gram from Platinum Inventory (SUMIFS by Item Code) when blank
            if ($attrs['item_code'] && $attrs['original_gram'] === null) {
                $sum = (float) PlatinumInventory::query()
                    ->where('organization_id', $orgId)
                    ->where('item_code', $attrs['item_code'])
                    ->sum('original_gram');
                if ($sum > 0) {
                    $attrs['original_gram'] = $sum;
                }
                if ($attrs['item_category'] === null) {
                    $attrs['item_category'] = PlatinumInventory::query()
                        ->where('organization_id', $orgId)
                        ->where('item_code', $attrs['item_code'])
                        ->orderByDesc('created_at')
                        ->value('item_category');
                }
            }

            // Adjustments must bind to a stock row — bind to the earliest
            // live row of the code, or skip when the code has none.
            $inventoryId = $attrs['item_code']
                ? PlatinumInventory::query()
                    ->where('organization_id', $orgId)
                    ->where('item_code', $attrs['item_code'])
                    ->orderBy('created_at')
                    ->value('id')
                : null;
            if ($inventoryId === null) {
                continue;
            }

            $maxSort += 10;
            PlatinumAdjustment::create([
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
            'message' => "Imported {$imported} platinum adjustment row(s)",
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
        PlatinumAdjustment::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->orderByDesc('adjustment_date')
            ->orderByDesc('created_at')
            ->orderByDesc('sort_order')
            ->orderByDesc('id')
            ->get()
            ->each(function (PlatinumAdjustment $adj) use (&$byRow) {
                if ($adj->inventory_id !== null) {
                    $byRow[(string) $adj->inventory_id] ??= $adj;
                }
            });

        PlatinumInventory::query()
            ->where('organization_id', $orgId)
            ->where('item_code', $code)
            ->get(['id'])
            ->each(function (PlatinumInventory $row) use ($byRow) {
                $row->update(['adjustment_gram' => ($byRow[(string) $row->id] ?? null)?->adj_gram]);
            });
    }

    private function orgQuery()
    {
        return PlatinumAdjustment::query()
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
                Rule::exists('fa_sr_platinum_inventories', 'id')
                    ->where('organization_id', $this->context->organizationId()),
            ],
            'item_category' => ['nullable', 'string', 'max:120'],
            'original_gram' => ['nullable', 'numeric'],
            'finish_gram' => ['nullable', 'numeric'],
            'remark' => ['nullable', 'string', 'max:500'],
        ]);

        // The bound stock row must belong to the same item code.
        if (($validated['inventory_id'] ?? null) && trim((string) ($validated['item_code'] ?? '')) !== '') {
            $rowCode = PlatinumInventory::query()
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
