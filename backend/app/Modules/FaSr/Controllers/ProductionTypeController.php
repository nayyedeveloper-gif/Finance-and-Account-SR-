<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\ProductionType;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ProductionTypeController extends Controller
{
    private const HEADER = 'Name';

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $query = $this->orgQuery();

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where('name', 'like', "%{$search}%");
        }

        return response()->json([
            'success' => true,
            'data' => $query->get(),
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $row = ProductionType::create([
            ...$this->validatePayload($request, $orgId),
            'organization_id' => $orgId,
        ]);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'Production type created',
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
            'message' => 'Production type updated',
        ]);
    }

    public function destroy(string $id)
    {
        $this->orgQuery()->findOrFail($id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Production type deleted',
        ]);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Production Type Template.xlsx', [[self::HEADER], ['Internal - New']]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $data = [[self::HEADER]];
        foreach ($this->orgQuery()->pluck('name') as $name) {
            $data[] = [$name];
        }

        return $this->streamSheet("Production Types.{$format}", $data, $format);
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

        foreach ($rows as $row) {
            $name = trim((string) ($row[0] ?? ''));
            if ($name === '' || mb_strlen($name) > 120 || strcasecmp($name, self::HEADER) === 0) {
                continue;
            }
            $productionType = ProductionType::firstOrCreate(['organization_id' => $orgId, 'name' => $name]);
            if ($productionType->wasRecentlyCreated) {
                $imported++;
            }
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} production type(s)",
        ]);
    }

    private function orgQuery()
    {
        return ProductionType::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('created_at')
            ->orderBy('name');
    }

    private function validatePayload(Request $request, string $orgId, ?string $ignoreId = null): array
    {
        $request->merge(['name' => trim((string) $request->input('name'))]);

        $unique = Rule::unique('fa_sr_production_types', 'name')
            ->where(fn ($q) => $q->where('organization_id', $orgId));
        if ($ignoreId) {
            $unique = $unique->ignore($ignoreId);
        }

        return $request->validate([
            'name' => ['required', 'string', 'max:120', $unique],
        ]);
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
