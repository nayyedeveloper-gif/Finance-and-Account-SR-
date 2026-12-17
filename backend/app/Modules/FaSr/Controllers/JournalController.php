<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\Journal;
use App\Modules\FaSr\Models\JournalLine;
use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Support\JournalService;
use App\Modules\FaSr\Support\StaffEditWindow;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Journal — double-entry vouchers mirroring the Journal sheet in
 * Software.xlsx: Branch, Date, Book Type, JR No, Product Code/ Reference,
 * Description, Debit, Credit, COA ID, COA Name, CF, Remark.
 *
 * One journal = one JR No = ≥2 balanced lines (SUM Debit = SUM Credit).
 * Lines post into the journal's book: Debit → Receipt, Credit → Payment.
 */
class JournalController extends Controller
{
    private const EXPORT_HEADERS = [
        'Branch', 'Date', 'Book Type', 'JR No', 'Product Code/ Reference',
        'Description', 'Debit', 'Credit', 'COA ID', 'COA Name', 'CF', 'Remark',
    ];

    public function __construct(
        private OrganizationContext $context,
        private JournalService $service,
    ) {}

    /**
     * Flat list — one row per journal LINE (the Excel sheet layout).
     * `jr_group` marks the first row of each JR No so the UI can group.
     */
    public function index(Request $request)
    {
        $journals = $this->filtered($request)
            ->with(['branch:id,name,mtl_shop_no', 'lines'])
            ->orderByDesc('journal_date')
            ->orderByDesc('created_at')
            ->get();

        $rows = [];
        foreach ($journals as $j) {
            foreach ($j->lines as $i => $l) {
                $rows[] = $this->serializeLine($j, $l, $i === 0, count($j->lines));
            }
        }

        $totalDebit = round($journals->sum(fn ($j) => (float) $j->total_debit), 2);
        $totalCredit = round($journals->sum(fn ($j) => (float) $j->total_credit), 2);

        return response()->json([
            'success' => true,
            'data' => $rows,
            'summary' => [
                'total_journals' => $journals->count(),
                'total_debit' => $totalDebit,
                'total_credit' => $totalCredit,
                'difference' => round($totalDebit - $totalCredit, 2),
            ],
        ]);
    }

    public function show(Request $request, string $id)
    {
        $journal = $this->orgQuery()
            ->with(['branch:id,name,mtl_shop_no', 'lines'])
            ->findOrFail($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $journal->branch_id);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($journal),
        ]);
    }

    /** JR No preview for the drawer's read-only field. */
    public function jrNoPreview(Request $request)
    {
        $bookTarget = LedgerEntry::bookTargetOf($request->query('book_target'));
        $date = $request->query('journal_date') ?: now()->toDateString();
        $branchId = StaffStockBranch::lockedId($request) ?? $request->query('branch_id');

        return response()->json([
            'success' => true,
            'data' => [
                'jr_no' => $this->service->nextJrNo(
                    $this->context->organizationId(),
                    $bookTarget,
                    $branchId,
                    $date,
                ),
            ],
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $data = $this->validatePayload($request, $orgId);

        $journal = DB::transaction(function () use ($orgId, $data, $request) {
            $journal = Journal::create([
                'organization_id' => $orgId,
                'jr_no' => trim((string) ($data['jr_no'] ?? '')) !== ''
                    ? trim((string) $data['jr_no'])
                    : $this->service->nextJrNo(
                        $orgId, $data['book_target'], $data['branch_id'], $data['journal_date'],
                    ),
                'book_target' => $data['book_target'],
                'branch_id' => $data['branch_id'],
                'journal_date' => $data['journal_date'],
                'total_debit' => collect($data['lines'])->sum(fn ($l) => (float) $l['debit']),
                'total_credit' => collect($data['lines'])->sum(fn ($l) => (float) $l['credit']),
                'remark' => $data['remark'] ?? null,
                'created_by' => $request->user()?->id,
            ]);
            $this->replaceLines($journal, $data['lines']);
            $this->service->syncLedger($journal->fresh('lines'));

            return $journal;
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize($journal->fresh(['branch', 'lines'])),
            'message' => 'Journal created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $journal = $this->orgQuery()->findOrFail($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $journal->branch_id);
        StaffEditWindow::assertEditable($request, $journal->created_at);
        $data = $this->validatePayload($request, $orgId, $journal->id);

        DB::transaction(function () use ($journal, $data, $orgId) {
            // Re-number when the book/branch/date changes and the stored
            // number still matches the generated style.
            $jrNo = trim((string) ($data['jr_no'] ?? '')) !== ''
                ? trim((string) $data['jr_no'])
                : $this->renumberIfGenerated(
                    $orgId, $journal, $data['book_target'], $data['branch_id'], $data['journal_date'],
                );

            $journal->update([
                'jr_no' => $jrNo,
                'book_target' => $data['book_target'],
                'branch_id' => $data['branch_id'],
                'journal_date' => $data['journal_date'],
                'total_debit' => collect($data['lines'])->sum(fn ($l) => (float) $l['debit']),
                'total_credit' => collect($data['lines'])->sum(fn ($l) => (float) $l['credit']),
                'remark' => $data['remark'] ?? null,
            ]);
            $this->replaceLines($journal, $data['lines']);
            $this->service->syncLedger($journal->fresh('lines'));
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize($journal->fresh(['branch', 'lines'])),
            'message' => 'Journal updated',
        ]);
    }

    public function destroy(string $id)
    {
        $journal = $this->orgQuery()->findOrFail($id);
        DB::transaction(function () use ($journal) {
            $this->service->unsyncLedger($journal);
            $journal->lines()->delete();
            $journal->delete();
        });

        return response()->json(['success' => true, 'message' => 'Journal deleted']);
    }

    public function bulkDestroy(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'uuid'],
        ]);

        $deleted = 0;
        DB::transaction(function () use ($validated, &$deleted) {
            foreach ($this->orgQuery()->whereIn('id', $validated['ids'])->get() as $journal) {
                $this->service->unsyncLedger($journal);
                $journal->lines()->delete();
                $journal->delete();
                $deleted++;
            }
        });

        return response()->json([
            'success' => true,
            'message' => "Deleted {$deleted} journal(s)",
            'data' => ['deleted' => $deleted],
        ]);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Journal Template.xlsx', [
            self::EXPORT_HEADERS,
            [
                'ဆိုင်အမှတ် (၁)', '2026-12-01', 'Cash Book', '',
                'MEE-10048262', 'Monthly expense', 50000, null, '3001', 'Expense', 'yes', 'line 1',
            ],
            [
                'ဆိုင်အမှတ် (၁)', '2026-12-01', 'Cash Book', '',
                '', 'Monthly expense', null, 50000, '1000', 'Cash In Hand - MMK', 'yes', 'line 2',
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $data = [self::EXPORT_HEADERS];
        $journals = $this->filtered($request)
            ->with(['branch:id,name,mtl_shop_no', 'lines'])
            ->orderByDesc('journal_date')
            ->get();
        foreach ($journals as $j) {
            foreach ($j->lines as $l) {
                $data[] = [
                    $j->branch?->mtl_shop_no ?? $j->branch?->name,
                    optional($j->journal_date)?->format('Y-m-d'),
                    $j->book_type,
                    $j->jr_no,
                    $l->product_code_ref,
                    $l->description,
                    (float) $l->debit ?: null,
                    (float) $l->credit ?: null,
                    $l->coa_id,
                    $l->coa_name,
                    $l->cf ? 'yes' : null,
                    $l->remark,
                ];
            }
        }

        return $this->streamSheet("Journal.{$format}", $data, $format);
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
        $skipped = 0;

        // Group rows by JR No — one journal per group; blank JR No rows
        // merge into the previous group.
        $groups = [];
        $current = null;
        foreach ($rows as $i => $row) {
            $first = trim((string) ($row[0] ?? ''));
            $jrNo = trim((string) ($row[3] ?? ''));

            if ($i === 0 && (strcasecmp($first, 'Branch') === 0 || strcasecmp($jrNo, 'JR No') === 0)) {
                continue;
            }
            if (! $row || count(array_filter($row, fn ($c) => $c !== null && $c !== '')) === 0) {
                continue;
            }

            $debit = (float) ($this->numOf($row[6]) ?? 0);
            $credit = (float) ($this->numOf($row[7]) ?? 0);
            if ($debit <= 0 && $credit <= 0) {
                $skipped++;
                continue;
            }

            $line = [
                'product_code_ref' => $this->strOf($row[4], 120),
                'description' => $this->strOf($row[5], 500),
                'debit' => $debit,
                'credit' => $credit,
                'coa_id' => $this->strOf($row[8], 40),
                'coa_name' => $this->strOf($row[9], 160),
                'cf' => in_array(strtolower((string) $this->strOf($row[10], 10) ?? ''), ['yes', 'y', '1', 'true'], true),
                'remark' => $this->strOf($row[11], 500),
            ];

            if ($jrNo !== '' || $current === null) {
                $current = [
                    'jr_no' => $jrNo !== '' ? $jrNo : null,
                    'branch_ref' => $first,
                    'date' => $this->dateOf($row[1] ?? null),
                    'book_target' => \App\Modules\FaSr\Models\LedgerEntry::bookTargetOf($row[2] ?? ''),
                    'lines' => [],
                ];
                $groups[] = &$current;
            }
            $current['lines'][] = $line;
        }
        unset($current);

        foreach ($groups as &$group) {
            if (count($group['lines']) < 2
                || round(collect($group['lines'])->sum('debit'), 2)
                    !== round(collect($group['lines'])->sum('credit'), 2)) {
                $skipped += count($group['lines']);
                continue;
            }

            $branchId = null;
            $branchRef = trim((string) ($group['branch_ref'] ?? ''));
            if ($branchRef !== '') {
                $branchId = \App\Modules\Core\Models\Branch::query()
                    ->where('organization_id', $orgId)
                    ->where(fn ($q) => $q->where('mtl_shop_no', $branchRef)->orWhere('name', $branchRef))
                    ->value('id');
            }

            DB::transaction(function () use ($group, $orgId, $branchId, $request, &$imported) {
                $journalDate = $group['date'] ?? now()->toDateString();
                $jrNo = $group['jr_no'] ?: $this->service->nextJrNo(
                    $orgId, $group['book_target'], $branchId, $journalDate,
                );

                $journal = $this->orgQuery()->where('jr_no', $jrNo)->first()
                    ?? new Journal(['organization_id' => $orgId, 'jr_no' => $jrNo]);
                $journal->fill([
                    'book_target' => $group['book_target'],
                    'branch_id' => $branchId,
                    'journal_date' => $journalDate,
                    'total_debit' => collect($group['lines'])->sum('debit'),
                    'total_credit' => collect($group['lines'])->sum('credit'),
                    'created_by' => $journal->created_by ?? $request->user()?->id,
                ])->save();
                $this->replaceLines($journal, $group['lines']);
                $this->service->syncLedger($journal->fresh('lines'));
                $imported++;
            });
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported, 'skipped' => $skipped],
            'message' => "Imported {$imported} journal(s)".($skipped ? ", skipped {$skipped} line(s)" : ''),
        ]);
    }

    /* ------------------------------ internals ------------------------------ */

    private function filtered(Request $request): Builder
    {
        $query = $this->orgQuery();

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('jr_no', 'like', "%{$search}%")
                    ->orWhereHas('lines', fn (Builder $l) => $l
                        ->where('product_code_ref', 'like', "%{$search}%")
                        ->orWhere('description', 'like', "%{$search}%")
                        ->orWhere('coa_id', 'like', "%{$search}%")
                        ->orWhere('coa_name', 'like', "%{$search}%"));
            });
        }
        if ($request->filled('book_target')) {
            $query->where('book_target', $request->query('book_target'));
        }
        if (! StaffStockBranch::applyLockedBranch($request, $query) && $request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('date_from')) {
            $query->whereDate('journal_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('journal_date', '<=', $request->query('date_to'));
        }

        return $query;
    }

    private function validatePayload(Request $request, string $orgId, ?string $ignoreId = null): array
    {
        $data = $request->validate([
            'book_target' => ['required', 'string', Rule::in(['cash_book', 'director_office_book'])],
            'branch_id' => [
                'nullable', 'uuid',
                Rule::exists('branches', 'id')->where('organization_id', $orgId),
            ],
            'journal_date' => ['required', 'date'],
            'jr_no' => [
                'nullable', 'string', 'max:60',
                Rule::unique('fa_sr_journals', 'jr_no')
                    ->where('organization_id', $orgId)
                    ->ignore($ignoreId),
            ],
            'remark' => ['nullable', 'string', 'max:500'],
            'lines' => ['required', 'array', 'min:2'],
            'lines.*.product_code_ref' => ['nullable', 'string', 'max:120'],
            'lines.*.description' => ['nullable', 'string', 'max:500'],
            'lines.*.debit' => ['nullable', 'numeric', 'min:0'],
            'lines.*.credit' => ['nullable', 'numeric', 'min:0'],
            'lines.*.coa_id' => ['required', 'string', 'max:40', 'not_in:—'],
            'lines.*.coa_name' => ['nullable', 'string', 'max:160'],
            'lines.*.cf' => ['nullable', 'boolean'],
            'lines.*.remark' => ['nullable', 'string', 'max:500'],
        ]);

        $errors = [];
        foreach ($data['lines'] as $i => $line) {
            $debit = (float) ($line['debit'] ?? 0);
            $credit = (float) ($line['credit'] ?? 0);
            if ($debit > 0 && $credit > 0) {
                $errors["lines.{$i}.debit"] = 'A line must have either Debit or Credit, never both.';
            } elseif ($debit <= 0 && $credit <= 0) {
                $errors["lines.{$i}.debit"] = 'Each line must have Debit > 0 or Credit > 0.';
            }
        }
        $sumDebit = round(collect($data['lines'])->sum(fn ($l) => (float) ($l['debit'] ?? 0)), 2);
        $sumCredit = round(collect($data['lines'])->sum(fn ($l) => (float) ($l['credit'] ?? 0)), 2);
        if ($sumDebit !== $sumCredit) {
            $errors['lines'] = 'Total Debit ('.number_format($sumDebit, 2).') must equal Total Credit ('
                .number_format($sumCredit, 2).').';
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        StaffStockBranch::forceValidatedBranch($request, $data);

        return $data;
    }

    private function replaceLines(Journal $journal, array $lines): void
    {
        $journal->lines()->delete();
        $lineNo = 0;
        foreach ($lines as $line) {
            $journal->lines()->create([
                'line_no' => ++$lineNo,
                'product_code_ref' => $line['product_code_ref'] ?? null,
                'description' => $line['description'] ?? null,
                'debit' => (float) ($line['debit'] ?? 0),
                'credit' => (float) ($line['credit'] ?? 0),
                'coa_id' => $line['coa_id'] ?? null,
                'coa_name' => $line['coa_name'] ?? null,
                'cf' => (bool) ($line['cf'] ?? false),
                'remark' => $line['remark'] ?? null,
            ]);
        }
    }

    /** Keep auto-generated JR Nos in step when book/branch/date changes. */
    private function renumberIfGenerated(
        string $orgId,
        Journal $journal,
        string $bookTarget,
        ?string $branchId,
        string $journalDate,
    ): string {
        $expectedPrefix = $this->expectedPrefix($orgId, $journal->book_target, $journal->branch_id, $journal->journal_date?->format('Y-m-d'));
        if (! str_starts_with((string) $journal->jr_no, $expectedPrefix)) {
            return $journal->jr_no; // manual number — leave it
        }
        $newPrefix = $this->expectedPrefix($orgId, $bookTarget, $branchId, $journalDate);
        if ($newPrefix === $expectedPrefix) {
            return $journal->jr_no;
        }

        return $this->service->nextJrNo($orgId, $bookTarget, $branchId, $journalDate);
    }

    private function expectedPrefix(string $orgId, string $bookTarget, ?string $branchId, ?string $date): string
    {
        $prefix = JournalService::PREFIXES[$bookTarget] ?? 'JRX';
        $branchCode = 'S'.$this->branchDigit($orgId, $branchId);
        $monthPart = $date ? \Carbon\Carbon::parse($date)->format('my') : '0000';

        return "{$prefix}-{$branchCode} {$monthPart} ";
    }

    /** Copy of the service's branch digit helper (prefix preview). */
    private function branchDigit(string $orgId, ?string $branchId): string
    {
        if (! $branchId) {
            return '0';
        }
        $shopNo = \App\Modules\Core\Models\Branch::query()
            ->where('organization_id', $orgId)
            ->whereKey($branchId)
            ->value('mtl_shop_no');
        $ascii = strtr((string) $shopNo, [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
        return preg_match('/\d+/', $ascii, $m) ? (string) (int) $m[0] : '0';
    }

    private function serializeLine(Journal $j, JournalLine $l, bool $groupHead, int $lineCount): array
    {
        return [
            'id' => $l->id,
            'journal_id' => $j->id,
            'jr_no' => $j->jr_no,
            'jr_group_head' => $groupHead,
            'line_count' => $lineCount,
            'branch_name' => $j->branch?->mtl_shop_no ?? $j->branch?->name,
            'date' => optional($j->journal_date)?->format('Y-m-d'),
            'book_type' => $j->book_type,
            'book_target' => $j->book_target,
            'product_code_ref' => $l->product_code_ref,
            'description' => $l->description,
            'debit' => (float) $l->debit,
            'credit' => (float) $l->credit,
            'coa_id' => $l->coa_id,
            'coa_name' => $l->coa_name,
            'cf' => (bool) $l->cf,
            'remark' => $l->remark,
        ];
    }

    private function serialize(Journal $j): array
    {
        return [
            'id' => $j->id,
            'jr_no' => $j->jr_no,
            'book_target' => $j->book_target,
            'book_type' => $j->book_type,
            'branch_id' => $j->branch_id,
            'branch_name' => $j->branch?->mtl_shop_no ?? $j->branch?->name,
            'journal_date' => optional($j->journal_date)?->format('Y-m-d'),
            'total_debit' => (float) $j->total_debit,
            'total_credit' => (float) $j->total_credit,
            'remark' => $j->remark,
            'lines' => $j->lines->map(fn (JournalLine $l) => [
                'id' => $l->id,
                'line_no' => $l->line_no,
                'product_code_ref' => $l->product_code_ref,
                'description' => $l->description,
                'debit' => (float) $l->debit,
                'credit' => (float) $l->credit,
                'coa_id' => $l->coa_id,
                'coa_name' => $l->coa_name,
                'cf' => (bool) $l->cf,
                'remark' => $l->remark,
            ])->values(),
            'created_at' => $j->created_at,
        ];
    }

    private function orgQuery(): Builder
    {
        return Journal::query()
            ->where('organization_id', $this->context->organizationId());
    }

    private function numOf($value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (is_string($value)) {
            $value = str_replace([',', 'Ks', ' '], '', $value);
        }
        return is_numeric($value) ? (float) $value : null;
    }

    private function strOf($value, int $max): ?string
    {
        $value = trim((string) ($value ?? ''));
        if ($value === '') {
            return null;
        }
        return mb_substr($value, 0, $max);
    }

    private function dateOf($value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (is_numeric($value)) {
            return ExcelDate::excelToDateTimeObject($value)->format('Y-m-d');
        }
        $ts = strtotime((string) $value);
        return $ts ? date('Y-m-d', $ts) : null;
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
