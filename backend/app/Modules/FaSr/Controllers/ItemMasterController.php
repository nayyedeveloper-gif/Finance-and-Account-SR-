<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\ItemMaster;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ItemMasterController extends Controller
{
    private const HEADERS = [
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
        'Ready to Sale Price',
    ];

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $this->allowLargeList();
        $query = $this->orgQuery();

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('item_code', 'like', "%{$search}%")
                    ->orWhere('item_name', 'like', "%{$search}%")
                    ->orWhere('item_group', 'like', "%{$search}%")
                    ->orWhere('item_type', 'like', "%{$search}%")
                    ->orWhere('item_category', 'like', "%{$search}%")
                    ->orWhere('smith_name', 'like', "%{$search}%")
                    ->orWhere('density', 'like', "%{$search}%");
            });
        }

        return response()->json([
            'success' => true,
            'data' => $query->get(),
        ]);
    }

    /**
     * Resolve identity, physical specs, and reference prices by Item Code.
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

        $row = $this->orgQuery()->where('item_code', $code)->first();
        if (! $row) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => 'Item code not found in Item Master',
            ]);
        }

        return response()->json([
            'success' => true,
            'data' => $row,
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $row = ItemMaster::create([
            ...$this->validatePayload($request, $orgId),
            'organization_id' => $orgId,
        ]);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'Item master created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $row = $this->orgQuery()->findOrFail($id);
        $row->update($this->validatePayload($request, $orgId, $row->id));

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Item master updated',
        ]);
    }

    public function destroy(string $id)
    {
        $this->orgQuery()->findOrFail($id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Item master deleted',
        ]);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Item Master Template.xlsx', [
            self::HEADERS,
            [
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
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $this->allowLargeList();
        $data = [self::HEADERS];
        foreach ($this->orgQuery()->get() as $row) {
            $data[] = [
                $row->item_code,
                $row->item_group,
                $row->item_type,
                $row->item_category,
                $row->item_name,
                $row->density,
                $row->density_prefix,
                $row->production_type,
                $row->smith_name,
                $row->every_long_string_ring,
                $row->dia_qty,
                $row->gems_qty,
                $row->diamond_carat,
                $row->gems_carat,
                $row->total_gram,
                $row->original_price,
                $row->ready_to_sale_price,
            ];
        }

        return $this->streamSheet("Item Masters.{$format}", $data, $format);
    }

    public function import(Request $request)
    {
        $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:5120'],
        ]);

        $rows = IOFactory::load($request->file('file')->getRealPath())
            ->getActiveSheet()
            ->toArray(null, true, true, false);
        $orgId = $this->context->organizationId();
        $imported = 0;

        foreach ($rows as $i => $row) {
            $code = trim((string) ($row[0] ?? ''));
            if ($i === 0 && strcasecmp($code, 'Item Code') === 0) {
                continue;
            }
            if ($code === '' || mb_strlen($code) > 120) {
                continue;
            }

            $attrs = [
                'item_group' => $this->nullableStr($row[1] ?? null, 120),
                'item_type' => $this->nullableStr($row[2] ?? null, 120),
                'item_category' => $this->nullableStr($row[3] ?? null, 120),
                'item_name' => $this->nullableStr($row[4] ?? null, 255),
                'density' => $this->nullableStr($row[5] ?? null, 120),
                'density_prefix' => $this->nullableStr($row[6] ?? null, 30),
                'production_type' => $this->nullableStr($row[7] ?? null, 120),
                'smith_name' => $this->nullableStr($row[8] ?? null, 180),
                'every_long_string_ring' => $this->nullableStr($row[9] ?? null, 255),
                'dia_qty' => $this->nullableNum($row[10] ?? null),
                'gems_qty' => $this->nullableNum($row[11] ?? null),
                'diamond_carat' => $this->nullableNum($row[12] ?? null),
                'gems_carat' => $this->nullableNum($row[13] ?? null),
                'total_gram' => $this->nullableNum($row[14] ?? null),
                'original_price' => $this->nullableNum($row[15] ?? null),
                'ready_to_sale_price' => $this->nullableNum($row[16] ?? null),
            ];
            $item = ItemMaster::firstOrNew([
                'organization_id' => $orgId,
                'item_code' => $code,
            ]);
            $wasNew = ! $item->exists;
            $item->fill($attrs);
            $item->save();
            if ($wasNew) {
                $imported++;
            }
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} item master(s)",
        ]);
    }

    private function orgQuery()
    {
        return ItemMaster::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('item_code');
    }

    /** The master list is unbounded (tens of thousands of codes) — lift the cap like the inventory lists. */
    private function allowLargeList(): void
    {
        if (ini_get('memory_limit') === '-1') {
            return;
        }

        ini_set('memory_limit', '512M');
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

    private function validatePayload(Request $request, string $orgId, ?string $ignoreId = null): array
    {
        $request->merge([
            'item_code' => trim((string) $request->input('item_code')),
        ]);

        $unique = Rule::unique('fa_sr_item_masters', 'item_code')
            ->where(fn ($q) => $q->where('organization_id', $orgId));
        if ($ignoreId) {
            $unique = $unique->ignore($ignoreId);
        }

        $validated = $request->validate([
            'item_code' => ['required', 'string', 'max:120', $unique],
            'item_group' => ['nullable', 'string', 'max:120'],
            'item_type' => ['nullable', 'string', 'max:120'],
            'item_category' => ['nullable', 'string', 'max:120'],
            'item_name' => ['nullable', 'string', 'max:255'],
            'density' => ['nullable', 'string', 'max:120'],
            'density_prefix' => ['nullable', 'string', 'max:30'],
            'production_type' => ['nullable', 'string', 'max:120'],
            'smith_name' => ['nullable', 'string', 'max:180'],
            'every_long_string_ring' => ['nullable', 'string', 'max:255'],
            'dia_qty' => ['nullable', 'numeric'],
            'gems_qty' => ['nullable', 'numeric'],
            'diamond_carat' => ['nullable', 'numeric'],
            'gems_carat' => ['nullable', 'numeric'],
            'total_gram' => ['nullable', 'numeric'],
            'original_price' => ['nullable', 'numeric'],
            'ready_to_sale_price' => ['nullable', 'numeric'],
        ]);

        foreach ([
            'item_group',
            'item_type',
            'item_category',
            'item_name',
            'density',
            'density_prefix',
            'production_type',
            'smith_name',
            'every_long_string_ring',
        ] as $key) {
            if (array_key_exists($key, $validated)) {
                $v = trim((string) ($validated[$key] ?? ''));
                $validated[$key] = $v === '' ? null : $v;
            }
        }

        return $validated;
    }
}
