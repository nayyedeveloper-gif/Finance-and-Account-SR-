<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\BankAccount;
use App\Modules\FaSr\Models\ChartOfAccount;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AccountingMasterController extends Controller
{
    private const TYPES = [
        'chart-of-accounts' => [
            'model' => ChartOfAccount::class,
            'label' => 'Chart of Accounts',
            'sheet' => 'COA',
            'key' => 'account_id',
            'fields' => [
                'dr_cr' => 'DR/CR', 'statement' => 'P&L/BS', 'account_type' => 'Account Type',
                'account_id' => 'Account ID', 'account_name' => 'Account Name',
                'cash_flow' => 'For Cash Flow', 'remark' => 'Remark',
            ],
            'example' => ['Debit', 'Balance Sheet', 'Cash', '1000', 'Cash In Hand - MMK', '', ''],
        ],
        'bank-accounts' => [
            'model' => BankAccount::class,
            'label' => 'Bank Accounts',
            'sheet' => 'Bank',
            'key' => 'bank_code',
            'fields' => [
                'bank_code' => 'Bank Code', 'bank_name' => 'Bank Name',
                'holder_name' => 'Holder Name', 'account_no' => 'Account No', 'remark' => 'Remark',
            ],
            'example' => ['1030', 'Example Bank', 'Account Holder', '00123456789', ''],
        ],
    ];

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request, string $masterType)
    {
        return response()->json(['success' => true, 'data' => $this->filteredQuery($request, $masterType)->get()]);
    }

    public function store(Request $request, string $masterType)
    {
        $meta = $this->meta($masterType);
        $values = $this->validated($request->all(), $masterType);
        $row = $meta['model']::create([
            ...$values,
            'organization_id' => $this->context->organizationId(),
            'sort_order' => ((int) $this->orgQuery($masterType)->max('sort_order')) + 10,
        ]);

        return response()->json(['success' => true, 'data' => $row, 'message' => "{$meta['label']} record created"], 201);
    }

    public function update(Request $request, string $masterType, string $id)
    {
        $row = $this->orgQuery($masterType)->findOrFail($id);
        $row->update($this->validated($request->all(), $masterType, $id));

        return response()->json(['success' => true, 'data' => $row->fresh(), 'message' => 'Account record updated']);
    }

    public function destroy(string $masterType, string $id)
    {
        $this->orgQuery($masterType)->findOrFail($id)->delete();

        return response()->json(['success' => true, 'message' => 'Account record deleted']);
    }

    public function template(string $masterType): StreamedResponse
    {
        $meta = $this->meta($masterType);

        return $this->streamSheet("{$meta['label']} Template.xlsx", [array_values($meta['fields']), $meta['example']]);
    }

    public function export(Request $request, string $masterType): StreamedResponse
    {
        $meta = $this->meta($masterType);
        $format = strtolower((string) $request->query('format', 'xlsx'));
        abort_unless(in_array($format, ['xlsx', 'csv'], true), 422, 'format must be xlsx or csv');
        $rows = [array_values($meta['fields'])];
        foreach ($this->filteredQuery($request, $masterType)->get() as $record) {
            $rows[] = array_map(fn ($field) => $record->getAttribute($field), array_keys($meta['fields']));
        }

        return $this->streamSheet("{$meta['label']}.{$format}", $rows, $format);
    }

    public function import(Request $request, string $masterType)
    {
        $meta = $this->meta($masterType);
        $request->validate(['file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:5120']]);
        $book = IOFactory::load($request->file('file')->getRealPath());
        $sheet = $book->getSheetByName($meta['sheet']) ?? $book->getActiveSheet();
        $rows = $sheet->toArray(null, true, true, false);
        $headerIndex = null;
        $columns = [];
        foreach (array_slice($rows, 0, 20, true) as $index => $row) {
            $headers = array_map(fn ($value) => mb_strtolower(trim((string) $value)), $row);
            $found = [];
            foreach ($meta['fields'] as $field => $label) {
                $column = array_search(mb_strtolower($label), $headers, true);
                if ($column === false) {
                    break;
                }
                $found[$field] = $column;
            }
            if (count($found) === count($meta['fields'])) {
                $headerIndex = $index;
                $columns = $found;
                break;
            }
        }
        if ($headerIndex === null) {
            throw ValidationException::withMessages(['file' => 'Missing column headers. Use the template or the matching COA/Bank worksheet.']);
        }

        $imported = DB::transaction(function () use ($rows, $headerIndex, $columns, $masterType, $meta) {
            $count = 0;
            $sort = (int) $this->orgQuery($masterType)->max('sort_order');
            foreach (array_slice($rows, $headerIndex + 1, null, true) as $index => $row) {
                $values = [];
                foreach ($columns as $field => $column) {
                    $values[$field] = trim((string) ($row[$column] ?? ''));
                }
                if (count(array_filter($values, fn ($value) => $value !== '')) === 0) {
                    continue;
                }
                if ($values[$meta['key']] === '' && strcasecmp($values[array_key_first($columns)], 'Total') === 0) {
                    continue;
                }
                if ($this->orgQuery($masterType)->where($meta['key'], $values[$meta['key']])->exists()) {
                    continue;
                }
                try {
                    $values = $this->validated($values, $masterType);
                } catch (ValidationException $exception) {
                    throw ValidationException::withMessages(['file' => 'Row '.($index + 1).': '.implode(' ', $exception->validator->errors()->all())]);
                }
                $sort += 10;
                $meta['model']::create([
                    ...$values,
                    'organization_id' => $this->context->organizationId(),
                    'sort_order' => $sort,
                ]);
                $count++;
            }

            return $count;
        });
        $book->disconnectWorksheets();

        return response()->json(['success' => true, 'data' => ['imported' => $imported], 'message' => "Imported {$imported} account record(s)"]);
    }

    private function meta(string $masterType): array
    {
        abort_unless(isset(self::TYPES[$masterType]), 404);

        return self::TYPES[$masterType];
    }

    private function orgQuery(string $masterType)
    {
        $meta = $this->meta($masterType);

        return $meta['model']::query()->where('organization_id', $this->context->organizationId())
            ->orderBy('sort_order')->orderBy($meta['key']);
    }

    private function filteredQuery(Request $request, string $masterType)
    {
        $meta = $this->meta($masterType);
        $query = $this->orgQuery($masterType);
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($meta, $search) {
                foreach (array_keys($meta['fields']) as $field) {
                    $q->orWhere($field, 'like', "%{$search}%");
                }
            });
        }
        if ($masterType === 'chart-of-accounts') {
            foreach (['dr_cr', 'statement', 'account_type'] as $field) {
                if ($request->filled($field)) {
                    $query->where($field, trim((string) $request->query($field)));
                }
            }
        }
        if ($masterType === 'bank-accounts' && $request->filled('bank_name')) {
            $query->where('bank_name', trim((string) $request->query('bank_name')));
        }

        return $query;
    }

    private function validated(array $input, string $masterType, ?string $ignoreId = null): array
    {
        $meta = $this->meta($masterType);
        $rules = $masterType === 'chart-of-accounts' ? [
            'dr_cr' => ['required', 'string', Rule::in(['Debit', 'Credit'])],
            'statement' => ['required', 'string', Rule::in(['Balance Sheet', 'P & L'])],
            'account_type' => ['required', 'string', 'max:120'],
            'account_id' => ['required', 'string', 'max:40'],
            'account_name' => ['required', 'string', 'max:255'],
            'cash_flow' => ['nullable', 'string', 'max:255'],
        ] : [
            'bank_code' => ['required', 'string', 'max:40'],
            'bank_name' => ['required', 'string', 'max:255'],
            'holder_name' => ['required', 'string', 'max:255'],
            'account_no' => ['nullable', 'string', 'max:120'],
        ];
        $rules['remark'] = ['nullable', 'string', 'max:2000'];
        $model = new $meta['model'];
        $unique = Rule::unique($model->getTable(), $meta['key'])
            ->where(fn ($q) => $q->where('organization_id', $this->context->organizationId()));
        if ($ignoreId !== null) {
            $unique->ignore($ignoreId);
        }
        $rules[$meta['key']][] = $unique;
        $values = [];
        foreach (array_keys($rules) as $field) {
            $value = $input[$field] ?? null;
            $values[$field] = is_string($value) ? (trim($value) === '' ? null : trim($value)) : $value;
        }

        return Validator::make($values, $rules)->validate();
    }

    private function streamSheet(string $filename, array $rows, string $format = 'xlsx'): StreamedResponse
    {
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $columns) {
            foreach ($columns as $c => $value) {
                $text = (string) ($value ?? '');
                if ($format === 'csv' && preg_match('/^[=+@\-\t\r]/', $text)) {
                    $text = "'".$text;
                }
                $sheet->setCellValueExplicit([$c + 1, $r + 1], $text, DataType::TYPE_STRING);
            }
        }
        $writer = $format === 'csv' ? new CsvWriter($book) : new XlsxWriter($book);

        return response()->streamDownload(function () use ($writer, $book) {
            $writer->save('php://output');
            $book->disconnectWorksheets();
        }, $filename, ['Content-Type' => $format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    }
}
