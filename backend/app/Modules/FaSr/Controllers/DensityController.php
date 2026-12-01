<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\Density;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class DensityController extends Controller
{
    private const HEADERS = ['Density', 'Prefix'];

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
        $row = Density::create([
            ...$this->validatePayload($request, $orgId),
            'organization_id' => $orgId,
        ]);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'Density created',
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
            'message' => 'Density updated',
        ]);
    }

    public function destroy(string $id)
    {
        $this->orgQuery()->findOrFail($id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Density deleted',
        ]);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Density Template.xlsx', [self::HEADERS, ['၁၅ ပဲရည်', '15']]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $data = [self::HEADERS];
        foreach ($this->orgQuery()->get(['name', 'prefix']) as $density) {
            $data[] = [$density->name, $density->prefix];
        }

        return $this->streamSheet("Densities.{$format}", $data, $format);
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
            $prefix = trim((string) ($row[1] ?? ''));
            if (
                $name === ''
                || $prefix === ''
                || mb_strlen($name) > 120
                || mb_strlen($prefix) > 30
                || strcasecmp($name, self::HEADERS[0]) === 0
            ) {
                continue;
            }

            $density = Density::firstOrCreate(
                ['organization_id' => $orgId, 'name' => $name],
                ['prefix' => $prefix]
            );
            if ($density->wasRecentlyCreated) {
                $imported++;
            }
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} density(ies)",
        ]);
    }

    private function orgQuery()
    {
        return Density::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('created_at')
            ->orderBy('name');
    }

    private function validatePayload(Request $request, string $orgId, ?string $ignoreId = null): array
    {
        $request->merge([
            'name' => trim((string) $request->input('name')),
            'prefix' => trim((string) $request->input('prefix')),
        ]);

        $unique = Rule::unique('fa_sr_densities', 'name')
            ->where(fn ($q) => $q->where('organization_id', $orgId));
        if ($ignoreId) {
            $unique = $unique->ignore($ignoreId);
        }

        return $request->validate([
            'name' => ['required', 'string', 'max:120', $unique],
            'prefix' => ['required', 'string', 'max:30'],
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
