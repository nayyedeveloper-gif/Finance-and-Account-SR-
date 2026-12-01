<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\SmithName;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SmithNameController extends Controller
{
    private const HEADERS = ['Name', 'Phone Number', 'Address'];

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $query = $this->orgQuery();

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('phone_number', 'like', "%{$search}%")
                    ->orWhere('address', 'like', "%{$search}%");
            });
        }

        return response()->json([
            'success' => true,
            'data' => $query->get(),
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $row = SmithName::create([
            ...$this->validatePayload($request, $orgId),
            'organization_id' => $orgId,
        ]);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'Smith name created',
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
            'message' => 'Smith name updated',
        ]);
    }

    public function destroy(string $id)
    {
        $this->orgQuery()->findOrFail($id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Smith name deleted',
        ]);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Smith Name Template.xlsx', [
            self::HEADERS,
            ['U Tun Tun Win', '', ''],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $data = [self::HEADERS];
        foreach ($this->orgQuery()->get(['name', 'phone_number', 'address']) as $row) {
            $data[] = [
                $row->name,
                $row->phone_number,
                $row->address,
            ];
        }

        return $this->streamSheet("Smith Names.{$format}", $data, $format);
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
            $name = trim((string) ($row[0] ?? ''));
            if ($i === 0 && strcasecmp($name, 'Name') === 0) {
                continue;
            }
            if ($name === '' || mb_strlen($name) > 120) {
                continue;
            }

            $phone = $this->nullableStr($row[1] ?? null, 40);
            $address = $this->nullableStr($row[2] ?? null, 500);

            $smith = SmithName::firstOrNew([
                'organization_id' => $orgId,
                'name' => $name,
            ]);
            $wasNew = ! $smith->exists;
            $smith->phone_number = $phone;
            $smith->address = $address;
            $smith->save();
            if ($wasNew) {
                $imported++;
            }
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} smith name(s)",
        ]);
    }

    private function orgQuery()
    {
        return SmithName::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderBy('created_at')
            ->orderBy('name');
    }

    private function validatePayload(Request $request, string $orgId, ?string $ignoreId = null): array
    {
        $request->merge([
            'name' => trim((string) $request->input('name')),
            'phone_number' => $this->nullableStr($request->input('phone_number'), 40),
            'address' => $this->nullableStr($request->input('address'), 500),
        ]);

        $unique = Rule::unique('fa_sr_smith_names', 'name')
            ->where(fn ($q) => $q->where('organization_id', $orgId));
        if ($ignoreId) {
            $unique = $unique->ignore($ignoreId);
        }

        return $request->validate([
            'name' => ['required', 'string', 'max:120', $unique],
            'phone_number' => ['nullable', 'string', 'max:40'],
            'address' => ['nullable', 'string', 'max:500'],
        ]);
    }

    private function nullableStr(mixed $raw, int $max): ?string
    {
        $v = trim((string) ($raw ?? ''));
        if ($v === '') {
            return null;
        }

        return mb_substr($v, 0, $max);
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
