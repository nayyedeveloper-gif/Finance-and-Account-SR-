<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class BranchController extends Controller
{
    public const LICENSE_STATUSES = ['လျှောက်ရန်', 'လိပ်စာပြောင်း လျှောက်ထားဆဲ'];

    private const LICENSE_NUMBER_PATTERN = '/^[A-Z]{2,4}-\d{3,5}\/\d{4}$/';

    /** Sheet columns, in the same order as the shop master Excel file. */
    private const SHEET_COLUMNS = [
        'name' => 'ဆိုင်အမှတ်',
        'mtl_shop_no' => 'သတလ ဆိုင်အမှတ်',
        'address' => 'ဆိုင်လိပ်စာ',
        'township' => 'မြို့နယ်',
        'license_form_1a' => 'အမှတ်(၂) သတ္တုတွင်းလိုင်စင် ပုံစံ(၁-က)',
        'license_form_2a' => 'အမှတ်(၂) သတ္တုတွင်းလိုင်စင် ပုံစံ(၂-က)',
        'license_form_4a' => 'အမှတ်(၂) သတ္တုတွင်းလိုင်စင် ပုံစံ(၄-က)',
    ];

    private const LICENSE_FIELDS = ['license_form_1a', 'license_form_2a', 'license_form_4a'];

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $query = Branch::query()
            ->where('organization_id', $this->context->organizationId());

        // Branch-scoped users only ever see their own branch in dropdowns.
        \App\Modules\Auth\Support\BranchAccess::scopeQuery($query, 'id');

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                foreach (array_keys(self::SHEET_COLUMNS) as $column) {
                    $q->orWhere($column, 'like', "%{$search}%");
                }
            });
        }

        $active = $request->query('active');
        if ($active === 'yes') {
            $query->where('status', 'active');
        } elseif ($active === 'no') {
            $query->where('status', '!=', 'active');
        }

        $rows = $query
            ->orderByDesc('is_head_office')
            ->orderBy('code')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $rows,
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request, $orgId);

        $branch = Branch::create([
            ...$validated,
            'organization_id' => $orgId,
            'code' => $this->nextCode($orgId),
            'status' => 'active',
        ]);

        return response()->json([
            'success' => true,
            'data' => $branch,
            'message' => 'Branch created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $branch = $this->findBranch($orgId, $id);
        $validated = $this->validatePayload($request, $orgId, $branch->id);

        $branch->update($validated);

        return response()->json([
            'success' => true,
            'data' => $branch->fresh(),
            'message' => 'Branch updated',
        ]);
    }

    public function destroy(string $id)
    {
        $branch = $this->findBranch($this->context->organizationId(), $id);
        $branch->delete();

        return response()->json([
            'success' => true,
            'message' => 'Branch deleted',
        ]);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet(
            'Branch Template.xlsx',
            [
                array_values(self::SHEET_COLUMNS),
                ['ဆိုင်အမှတ်-၁', 'ဆိုင်အမှတ်-၁', 'တာမွေမြို့နယ်၊ ...', 'တာမွေမြို့နယ်', 'YGN-0051/2025', 'လျှောက်ရန်', ''],
            ],
        );
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $rows = Branch::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderByDesc('is_head_office')
            ->orderBy('code')
            ->get();

        $data = [array_values(self::SHEET_COLUMNS)];
        foreach ($rows as $row) {
            $data[] = array_map(fn (string $column) => $row->{$column}, array_keys(self::SHEET_COLUMNS));
        }

        return $this->streamSheet(
            $format === 'csv' ? 'Branches.csv' : 'Branches.xlsx',
            $data,
            $format,
        );
    }

    public function import(Request $request)
    {
        $request->validate([
            'file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:5120'],
            'replace' => ['sometimes', 'boolean'],
        ]);

        $sheet = IOFactory::load($request->file('file')->getRealPath())->getActiveSheet();
        $imported = $this->importRows(
            $sheet->toArray(null, true, true, false),
            $this->context->organizationId(),
            $request->boolean('replace'),
        );

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} branch(es)",
        ]);
    }

    /**
     * Upserts shop rows by သတလ ဆိုင်အမှတ်. Header and blank rows are skipped; a blank
     * ဆိုင်အမှတ် (merged cell in Excel) repeats the one above. With $replace, every
     * existing branch of the organization is soft-deleted first.
     *
     * @param  list<list<mixed>>  $rows
     */
    public function importRows(array $rows, string $orgId, bool $replace = false): int
    {
        return DB::transaction(function () use ($rows, $orgId, $replace) {
            if ($replace) {
                Branch::query()->where('organization_id', $orgId)->delete();
            }

            $columns = array_keys(self::SHEET_COLUMNS);
            $headers = array_values(self::SHEET_COLUMNS);
            $imported = 0;
            $lastName = null;

            foreach ($rows as $row) {
                $values = [];
                foreach ($columns as $i => $column) {
                    $values[$column] = $this->nullableStr($row[$i] ?? null);
                }

                if (count(array_filter($values)) === 0
                    || $values['name'] === $headers[0]
                    || $values['mtl_shop_no'] === $headers[1]) {
                    continue;
                }

                $values['name'] ??= $lastName ?? $values['mtl_shop_no'];
                $values['mtl_shop_no'] ??= $values['name'];
                if ($values['name'] === null) {
                    continue;
                }
                $lastName = $values['name'];

                foreach (self::LICENSE_FIELDS as $field) {
                    $values[$field] = $this->normalizeLicense($values[$field]);
                }

                $existing = Branch::withTrashed()
                    ->where('organization_id', $orgId)
                    ->where('mtl_shop_no', $values['mtl_shop_no'])
                    ->first();

                if ($existing) {
                    if ($existing->trashed()) {
                        $existing->restore();
                    }
                    $existing->update($values);
                } else {
                    Branch::create([
                        ...$values,
                        'organization_id' => $orgId,
                        'code' => $this->nextCode($orgId),
                        'status' => 'active',
                    ]);
                }
                $imported++;
            }

            return $imported;
        });
    }

    private function validatePayload(Request $request, string $orgId, ?string $ignoreId = null): array
    {
        $uniqueMtl = Rule::unique('branches', 'mtl_shop_no')
            ->where(fn ($q) => $q->where('organization_id', $orgId)->whereNull('deleted_at'));
        if ($ignoreId) {
            $uniqueMtl = $uniqueMtl->ignore($ignoreId);
        }

        $license = ['nullable', 'string', 'max:120', function (string $attribute, mixed $value, \Closure $fail) {
            $v = trim((string) $value);
            if ($v !== '' && ! in_array($v, self::LICENSE_STATUSES, true)
                && ! preg_match(self::LICENSE_NUMBER_PATTERN, strtoupper($v))) {
                $fail("The {$attribute} must be a license number like YGN-0051/2025 or one of: ".implode(', ', self::LICENSE_STATUSES).'.');
            }
        }];

        $validated = $request->validate([
            'name' => ['required', 'string', 'max:180'],
            'mtl_shop_no' => ['required', 'string', 'max:80', $uniqueMtl],
            'address' => ['required', 'string', 'max:400'],
            'township' => ['required', 'string', 'max:120'],
            'license_form_1a' => $license,
            'license_form_2a' => $license,
            'license_form_4a' => $license,
        ]);

        foreach (array_keys(self::SHEET_COLUMNS) as $key) {
            $validated[$key] = $this->nullableStr($validated[$key] ?? null);
        }
        foreach (self::LICENSE_FIELDS as $field) {
            $validated[$field] = $this->normalizeLicense($validated[$field]);
        }

        return $validated;
    }

    private function normalizeLicense(?string $value): ?string
    {
        if ($value === null || in_array($value, self::LICENSE_STATUSES, true)) {
            return $value;
        }

        return strtoupper($value);
    }

    private function nextCode(string $orgId): string
    {
        $max = Branch::withTrashed()
            ->where('organization_id', $orgId)
            ->pluck('code')
            ->map(fn ($code) => preg_match('/^BR(\d+)$/', (string) $code, $m) ? (int) $m[1] : 0)
            ->max() ?? 0;

        return sprintf('BR%02d', $max + 1);
    }

    private function findBranch(string $orgId, string $id): Branch
    {
        return Branch::query()
            ->where('organization_id', $orgId)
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

    private function nullableStr(mixed $raw): ?string
    {
        $v = trim((string) ($raw ?? ''));

        return $v === '' ? null : $v;
    }
}
