<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\ItemMaster;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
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

        $data = $rows->map(function (DiamondInventory $row) use ($giaSums) {
            $code = trim((string) ($row->item_code ?? ''));
            $sum = $code !== '' ? ($giaSums[$code] ?? null) : null;

            return $row->withGiaPrice($sum);
        });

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

        if (! $item) {
            return response()->json([
                'success' => true,
                'data' => [
                    'item_code' => $code,
                    'found_in_item_master' => false,
                    'gia_price' => $giaSum,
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
                'diamond_qty' => $item->dia_qty,
                'gem_qty' => $item->gems_qty,
                'diamond_carat' => $item->diamond_carat,
                'gem_carat' => $item->gems_carat,
                'total_gram' => $item->total_gram,
                'original_price' => $item->original_price,
                'gia_price' => $giaSum,
            ],
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request);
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
        $row->update($this->validatePayload($request));

        return response()->json([
            'success' => true,
            'data' => $this->enrich($row->fresh()),
            'message' => 'Diamond inventory row updated',
        ]);
    }

    public function destroy(string $id)
    {
        $this->orgQuery()->findOrFail($id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Diamond inventory row deleted',
        ]);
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

        $data = [self::EXPORT_HEADERS];
        foreach ($rows as $row) {
            $code = trim((string) ($row->item_code ?? ''));
            $enriched = $row->withGiaPrice($code !== '' ? ($giaSums[$code] ?? null) : null);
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
            $headerProbe = trim((string) ($rows[0][18] ?? ''));
            $exportLayout = strcasecmp($headerProbe, 'GIA Price') === 0;

            if ($exportLayout) {
                $attrs['adjustment'] = $this->nullableNum($row[19] ?? null);
                $attrs['internal_purchase'] = $this->nullableStr($row[21] ?? null, 120);
                $attrs['opening_qty'] = $this->nullableNum($row[22] ?? null);
                $attrs['purchase_qty'] = $this->nullableNum($row[23] ?? null);
                $attrs['out_of_date'] = $this->nullableDate($row[24] ?? null);
                $attrs['out_qty'] = $this->nullableNum($row[25] ?? null);
                $attrs['out_type'] = $this->nullableStr($row[26] ?? null, 120);
            } else {
                $attrs['adjustment'] = $this->nullableNum($row[18] ?? null);
                $attrs['internal_purchase'] = $this->nullableStr($row[19] ?? null, 120);
                $attrs['opening_qty'] = $this->nullableNum($row[20] ?? null);
                $attrs['purchase_qty'] = $this->nullableNum($row[21] ?? null);
                $attrs['out_of_date'] = $this->nullableDate($row[22] ?? null);
                $attrs['out_qty'] = $this->nullableNum($row[23] ?? null);
                $attrs['out_type'] = $this->nullableStr($row[24] ?? null, 120);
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

        return $query;
    }

    private function enrich(DiamondInventory $row): DiamondInventory
    {
        $code = trim((string) ($row->item_code ?? ''));
        $sum = $code !== '' ? ($this->giaPriceSums([$code])[$code] ?? null) : null;

        return $row->withGiaPrice($sum);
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
            'opening_qty' => ['nullable', 'numeric'],
            'purchase_qty' => ['nullable', 'numeric'],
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
