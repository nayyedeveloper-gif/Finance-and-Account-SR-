<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\MasterLookup;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class MasterLookupController extends Controller
{
    /** @var array<string, array{kind: string, label: string, template_code: string, template_name: string, template_name_en: string}> */
    private const TYPES = [
        'transaction-types' => [
            'kind' => MasterLookup::KIND_TRANSACTION_TYPE,
            'label' => 'Transaction Type',
            'template_code' => 'SALE',
            'template_name' => 'Sale',
            'template_name_en' => 'Sale',
        ],
    ];

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request, string $lookupType)
    {
        $meta = $this->meta($lookupType);
        $query = MasterLookup::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('kind', $meta['kind']);

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('code', 'like', "%{$search}%")
                    ->orWhere('name', 'like', "%{$search}%")
                    ->orWhere('name_en', 'like', "%{$search}%");
            });
        }

        $active = $request->query('active');
        if ($active === 'yes') {
            $query->where('status', 'active');
        } elseif ($active === 'no') {
            $query->where('status', '!=', 'active');
        }

        $rows = $query->orderBy('sort_order')->orderBy('name')->get();

        return response()->json(['success' => true, 'data' => $rows]);
    }

    public function store(Request $request, string $lookupType)
    {
        $meta = $this->meta($lookupType);
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request, $orgId, $meta['kind']);

        $row = MasterLookup::create([
            ...$validated,
            'organization_id' => $orgId,
            'kind' => $meta['kind'],
        ]);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => "{$meta['label']} created",
        ], 201);
    }

    public function update(Request $request, string $lookupType, string $id)
    {
        $meta = $this->meta($lookupType);
        $orgId = $this->context->organizationId();
        $row = $this->findRow($orgId, $meta['kind'], $id);
        $validated = $this->validatePayload($request, $orgId, $meta['kind'], $row->id);
        $row->update($validated);

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => "{$meta['label']} updated",
        ]);
    }

    public function destroy(string $lookupType, string $id)
    {
        $meta = $this->meta($lookupType);
        $row = $this->findRow($this->context->organizationId(), $meta['kind'], $id);
        $row->delete();

        return response()->json([
            'success' => true,
            'message' => "{$meta['label']} deleted",
        ]);
    }

    public function template(string $lookupType): StreamedResponse
    {
        $meta = $this->meta($lookupType);

        return $this->streamSheet(
            "{$meta['label']} Template.xlsx",
            [
                ['Code', 'Name', 'Name EN', 'Sort Order', 'Active'],
                [
                    $meta['template_code'],
                    $meta['template_name'],
                    $meta['template_name_en'],
                    10,
                    'Yes',
                ],
            ],
        );
    }

    public function export(Request $request, string $lookupType): StreamedResponse
    {
        $meta = $this->meta($lookupType);
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $rows = MasterLookup::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('kind', $meta['kind'])
            ->orderBy('sort_order')
            ->orderBy('name')
            ->get();

        $data = [['Code', 'Name', 'Name EN', 'Sort Order', 'Active']];
        foreach ($rows as $row) {
            $data[] = [
                $row->code,
                $row->name,
                $row->name_en,
                $row->sort_order,
                $row->status === 'active' ? 'Yes' : 'No',
            ];
        }

        $ext = $format === 'csv' ? 'csv' : 'xlsx';

        return $this->streamSheet("{$meta['label']}s.{$ext}", $data, $format);
    }

    public function import(Request $request, string $lookupType)
    {
        $meta = $this->meta($lookupType);
        $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:5120'],
        ]);

        $path = $request->file('file')->getRealPath();
        $sheet = IOFactory::load($path)->getActiveSheet();
        $rows = $sheet->toArray(null, true, true, false);
        $orgId = $this->context->organizationId();
        $imported = 0;

        foreach ($rows as $i => $row) {
            if ($i === 0) {
                continue;
            }
            $code = trim((string) ($row[0] ?? ''));
            $name = trim((string) ($row[1] ?? ''));
            if ($code === '' || $name === '' || strcasecmp($code, 'Code') === 0) {
                continue;
            }

            $payload = [
                'name' => $name,
                'name_en' => $this->nullableStr($row[2] ?? null),
                'sort_order' => is_numeric($row[3] ?? null) ? (int) $row[3] : 0,
                'status' => $this->yesNo($row[4] ?? 'Yes', defaultYes: true) ? 'active' : 'inactive',
            ];

            $existing = MasterLookup::withTrashed()
                ->where('organization_id', $orgId)
                ->where('kind', $meta['kind'])
                ->where('code', $code)
                ->first();

            if ($existing) {
                if ($existing->trashed()) {
                    $existing->restore();
                }
                $nameTaken = MasterLookup::query()
                    ->where('organization_id', $orgId)
                    ->where('kind', $meta['kind'])
                    ->where('name', $name)
                    ->where('id', '!=', $existing->id)
                    ->exists();
                if ($nameTaken) {
                    unset($payload['name']);
                }
                $existing->update($payload);
            } else {
                $nameTaken = MasterLookup::query()
                    ->where('organization_id', $orgId)
                    ->where('kind', $meta['kind'])
                    ->where('name', $name)
                    ->exists();
                if ($nameTaken) {
                    continue;
                }
                MasterLookup::create([
                    ...$payload,
                    'organization_id' => $orgId,
                    'kind' => $meta['kind'],
                    'code' => $code,
                ]);
            }
            $imported++;
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} {$meta['label']}(s)",
        ]);
    }

    /** @return array{kind: string, label: string, template_code: string, template_name: string, template_name_en: string} */
    private function meta(string $lookupType): array
    {
        if (! isset(self::TYPES[$lookupType])) {
            abort(404, 'Unknown master lookup type');
        }

        return self::TYPES[$lookupType];
    }

    private function validatePayload(Request $request, string $orgId, string $kind, ?string $ignoreId = null): array
    {
        $uniqueCode = Rule::unique('fa_sr_master_lookups', 'code')
            ->where(fn ($q) => $q->where('organization_id', $orgId)->where('kind', $kind)->whereNull('deleted_at'));
        $uniqueName = Rule::unique('fa_sr_master_lookups', 'name')
            ->where(fn ($q) => $q->where('organization_id', $orgId)->where('kind', $kind)->whereNull('deleted_at'));
        if ($ignoreId) {
            $uniqueCode = $uniqueCode->ignore($ignoreId);
            $uniqueName = $uniqueName->ignore($ignoreId);
        }

        $validated = $request->validate([
            'code' => ['required', 'string', 'max:40', $uniqueCode],
            'name' => ['required', 'string', 'max:180', $uniqueName],
            'name_en' => ['nullable', 'string', 'max:180'],
            'sort_order' => ['nullable', 'integer', 'min:0', 'max:99999'],
            'status' => ['nullable', 'string', 'in:active,inactive'],
        ]);

        $validated['status'] = ($validated['status'] ?? 'active') === 'inactive' ? 'inactive' : 'active';
        $validated['sort_order'] = (int) ($validated['sort_order'] ?? 0);
        $validated['name_en'] = $validated['name_en'] ?? null;

        return $validated;
    }

    private function findRow(string $orgId, string $kind, string $id): MasterLookup
    {
        return MasterLookup::query()
            ->where('organization_id', $orgId)
            ->where('kind', $kind)
            ->findOrFail($id);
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

    private function yesNo(mixed $raw, bool $defaultYes = false): bool
    {
        if ($raw === null || $raw === '') {
            return $defaultYes;
        }
        $v = strtolower(trim((string) $raw));

        return in_array($v, ['1', 'yes', 'y', 'true', 'active'], true);
    }

    private function nullableStr(mixed $raw): ?string
    {
        $v = trim((string) ($raw ?? ''));

        return $v === '' ? null : $v;
    }
}
