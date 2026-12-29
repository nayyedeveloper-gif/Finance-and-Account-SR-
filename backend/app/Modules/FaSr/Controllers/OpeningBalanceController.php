<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\BankAccount;
use App\Modules\FaSr\Models\ChartOfAccount;
use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Carbon\Carbon;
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
 * CRUD over ledger rows flagged source_type='opening_balance'. Books compute
 * their running "Opening Balance" live, so a go-live row entered here becomes
 * the opening balance of every later date window automatically.
 */
class OpeningBalanceController extends Controller
{
    private const SOURCE = 'opening_balance';

    /** @var array<string, string> */
    private const SHEET_COLUMNS = [
        'book' => 'Book Type',
        'date' => 'Opening Date',
        'account' => 'Account Name',
        'side' => 'Side',
        'amount' => 'Opening Amount',
        'remark' => 'Remarks',
        'branch' => 'Branch',
        'method' => 'Method',
        'bank_code' => 'Bank Code',
    ];

    /** @var array<string, list<string>> */
    private const HEADER_ALIASES = [
        'book' => ['book', 'book type', 'book_type'],
        'date' => ['date', 'entry date', 'entry_date', 'opening date'],
        'account' => ['account', 'account name'],
        'side' => ['side', 'direction'],
        'amount' => ['opening amount', 'amount', 'opening_amount'],
        'remark' => ['remark', 'remarks'],
        'branch' => ['branch', 'shop', 'shop no', 'branch name'],
        'description' => ['description', 'descriptions'],
        'coa_id' => ['coa id', 'coa', 'coa_id', 'account id'],
        'coa_name' => ['coa name', 'coa_name'],
        'method' => ['method', 'payment method'],
        'bank_code' => ['bank code', 'bank_code'],
        'bank_name' => ['bank name', 'bank_name'],
        'holder_name' => ['holder name', 'holder_name', 'account holder'],
        'bank_account' => ['account no', 'account number', 'bank account', 'bank_account'],
        'receipt' => ['receipt', 'receipt amount', 'receipt_amount'],
        'payment' => ['payment', 'payment amount', 'payment_amount'],
        'for_cash_flow' => ['for cash flow', 'for_cash_flow', 'cash flow'],
    ];

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $rows = $this->filtered($request)
            ->orderBy('entry_date')->orderBy('created_at')->orderBy('id')
            ->get()
            ->map(fn (LedgerEntry $row) => [
                ...$row->toArray(),
                'branch_name' => $row->branch?->mtl_shop_no ?: $row->branch?->name,
            ])
            ->values();

        $receipt = $rows->sum(fn ($r) => (float) $r['receipt_amount']);
        $payment = $rows->sum(fn ($r) => (float) $r['payment_amount']);

        return response()->json([
            'success' => true,
            'data' => [
                'count' => $rows->count(),
                'summary' => [
                    'total_receipt' => $receipt,
                    'total_payment' => $payment,
                    'net' => $receipt - $payment,
                ],
                'rows' => $rows,
            ],
        ]);
    }

    public function store(Request $request)
    {
        $validated = $this->validated($request);
        StaffStockBranch::forceValidatedBranch($request, $validated);
        $row = LedgerEntry::create([
            ...$validated,
            'organization_id' => $this->context->organizationId(),
            'source_type' => self::SOURCE,
            'descriptions' => $validated['descriptions'] ?? 'Opening Balance',
            'created_by' => $request->user()?->id,
        ]);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'Opening balance saved',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $row = $this->findOwned($request, $id);
        $validated = $this->validated($request);
        StaffStockBranch::forceValidatedBranch($request, $validated);
        $row->update($validated);

        return response()->json([
            'success' => true,
            'data' => $row->fresh(),
            'message' => 'Opening balance updated',
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $this->findOwned($request, $id)->delete();

        return response()->json([
            'success' => true,
            'message' => 'Opening balance deleted',
        ]);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Opening Balance Template.xlsx', [
            array_values(self::SHEET_COLUMNS),
            [
                'Cash Book',
                now()->toDateString(),
                '',
                'Receipt',
                '1000',
                '',
                '',
                'Cash',
                '',
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        abort_unless(in_array($format, ['xlsx', 'csv'], true), 422, 'format must be xlsx or csv');

        $rows = [array_values(self::SHEET_COLUMNS)];
        foreach ($this->filtered($request)->orderBy('entry_date')->orderBy('created_at')->orderBy('id')->get() as $row) {
            $payment = (float) $row->payment_amount;
            $rows[] = [
                LedgerEntry::BOOK_LABELS[$row->book_type] ?? $row->book_type,
                $row->entry_date?->format('Y-m-d'),
                $row->coa_name ?: $row->coa_id,
                $payment > 0 ? 'Payment' : 'Receipt',
                $payment > 0 ? $row->payment_amount : $row->receipt_amount,
                $row->remark,
                $row->branch?->mtl_shop_no ?: $row->branch?->name,
                $row->method,
                $row->bank_code,
            ];
        }

        return $this->streamSheet("Opening Balance.{$format}", $rows, $format);
    }

    public function import(Request $request)
    {
        $request->validate(['file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:5120']]);

        $book = IOFactory::load($request->file('file')->getRealPath());
        $sheet = $book->getSheetByName('Opening Balance') ?? $book->getActiveSheet();
        $rows = $sheet->toArray(null, true, true, false);
        [$headerIndex, $columns] = $this->locateHeaders($rows);

        $orgId = $this->context->organizationId();
        $lockedBranchId = StaffStockBranch::lockedId($request);
        $createdBy = $request->user()?->id;

        $imported = DB::transaction(function () use ($rows, $headerIndex, $columns, $orgId, $lockedBranchId, $createdBy) {
            $count = 0;
            foreach (array_slice($rows, $headerIndex + 1, null, true) as $index => $row) {
                $values = [];
                foreach ($columns as $field => $column) {
                    $values[$field] = $row[$column] ?? null;
                }
                if ($this->isBlankRow($values)) {
                    continue;
                }
                if ($this->isHeaderOrTotal($values)) {
                    continue;
                }

                $payload = $this->rowToPayload($values, $orgId, $lockedBranchId, $index + 1);
                LedgerEntry::create([
                    ...$payload,
                    'organization_id' => $orgId,
                    'source_type' => self::SOURCE,
                    'descriptions' => $payload['descriptions'] ?? 'Opening Balance',
                    'created_by' => $createdBy,
                ]);
                $count++;
            }

            return $count;
        });
        $book->disconnectWorksheets();

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} opening balance row(s)",
        ]);
    }

    private function findOwned(Request $request, string $id): LedgerEntry
    {
        $row = LedgerEntry::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('source_type', self::SOURCE)
            ->findOrFail($id);

        StaffStockBranch::abortUnlessBranchAllowed($request, $row->branch_id);

        return $row;
    }

    private function validated(Request $request): array
    {
        $orgId = $this->context->organizationId();
        $validated = $request->validate([
            'book_type' => ['required', 'string', Rule::in(array_keys(LedgerEntry::BOOK_LABELS))],
            'entry_date' => ['required', 'date'],
            'branch_id' => [
                'nullable', 'uuid',
                Rule::exists('branches', 'id')->where('organization_id', $orgId),
            ],
            'voucher_no' => ['nullable', 'string', 'max:60'],
            'product_code_ref' => ['nullable', 'string', 'max:160'],
            'customer_name' => ['nullable', 'string', 'max:160'],
            'descriptions' => ['nullable', 'string', 'max:2000'],
            'coa_id' => ['nullable', 'string', 'max:120'],
            'coa_name' => ['nullable', 'string', 'max:255'],
            'method' => ['nullable', 'string', Rule::in(['Cash', 'Bank'])],
            'bank_code' => ['nullable', 'string', 'max:60'],
            'bank_name' => ['nullable', 'string', 'max:160'],
            'holder_name' => ['nullable', 'string', 'max:160'],
            'bank_account' => ['nullable', 'string', 'max:120'],
            'receipt_amount' => ['nullable', 'numeric', 'min:0'],
            'payment_amount' => ['nullable', 'numeric', 'min:0'],
            'transaction_type' => ['nullable', 'string', 'max:60'],
            'for_cash_flow' => ['nullable', 'boolean'],
            'remark' => ['nullable', 'string', 'max:2000'],
        ]);

        if (empty($validated['receipt_amount']) && empty($validated['payment_amount'])) {
            throw ValidationException::withMessages([
                'receipt_amount' => ['Enter a receipt or payment amount.'],
            ]);
        }

        $validated['receipt_amount'] = (float) ($validated['receipt_amount'] ?? 0);
        $validated['payment_amount'] = (float) ($validated['payment_amount'] ?? 0);

        return $validated;
    }

    private function filtered(Request $request): Builder
    {
        $query = LedgerEntry::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('source_type', self::SOURCE)
            ->with('branch:id,name,code,mtl_shop_no');

        if (! StaffStockBranch::applyLockedBranch($request, $query) && $request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('book_type')) {
            $query->where('book_type', $request->query('book_type'));
        }
        if ($request->filled('coa_id')) {
            $query->where('coa_id', $request->query('coa_id'));
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('voucher_no', 'like', "%{$search}%")
                    ->orWhere('descriptions', 'like', "%{$search}%")
                    ->orWhere('coa_name', 'like', "%{$search}%")
                    ->orWhere('coa_id', 'like', "%{$search}%")
                    ->orWhere('bank_name', 'like', "%{$search}%")
                    ->orWhere('remark', 'like', "%{$search}%");
            });
        }
        $request->validate([
            'date_from' => ['nullable', 'date'],
            'date_to' => ['nullable', 'date', 'after_or_equal:date_from'],
        ], [
            'date_to.after_or_equal' => 'To date cannot be earlier than From date.',
        ]);

        if ($request->filled('date_from')) {
            $query->whereDate('entry_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('entry_date', '<=', $request->query('date_to'));
        }

        return $query;
    }

    /**
     * @param  list<list<mixed>>  $rows
     * @return array{0: int, 1: array<string, int>}
     */
    private function locateHeaders(array $rows): array
    {
        foreach (array_slice($rows, 0, 20, true) as $index => $row) {
            $headers = array_map(fn ($value) => $this->normalizeHeader($value), $row);
            $found = [];
            foreach (self::HEADER_ALIASES as $field => $aliases) {
                foreach ($aliases as $alias) {
                    $column = array_search($alias, $headers, true);
                    if ($column !== false) {
                        $found[$field] = $column;
                        break;
                    }
                }
            }
            $hasAmount = isset($found['receipt']) || isset($found['payment'])
                || (isset($found['side']) && isset($found['amount']));
            if (isset($found['book'], $found['date']) && $hasAmount) {
                return [$index, $found];
            }
        }

        throw ValidationException::withMessages([
            'file' => ['Missing column headers. Use the Opening Balance template.'],
        ]);
    }

    /** @param  array<string, mixed>  $values */
    private function isBlankRow(array $values): bool
    {
        foreach ($values as $value) {
            if (trim((string) ($value ?? '')) !== '') {
                return false;
            }
        }

        return true;
    }

    /** @param  array<string, mixed>  $values */
    private function isHeaderOrTotal(array $values): bool
    {
        $book = $this->normalizeHeader($values['book'] ?? '');
        $date = $this->normalizeHeader($values['date'] ?? '');

        return in_array($book, ['book', 'book type', 'total'], true)
            || in_array($date, ['date', 'opening date'], true);
    }

    /**
     * @param  array<string, mixed>  $values
     * @return array<string, mixed>
     */
    private function rowToPayload(array $values, string $orgId, ?string $lockedBranchId, int $rowNumber): array
    {
        $book = $this->bookOf($values['book'] ?? null, $rowNumber);
        $date = $this->dateOf($values['date'] ?? null);
        if (! $date) {
            throw ValidationException::withMessages(["rows.{$rowNumber}.date" => ['Enter a valid date.']]);
        }

        [$receipt, $payment] = $this->amountsOf($values, $rowNumber);

        $bankCode = $this->strOf($values['bank_code'] ?? null, 60);
        $bankName = $this->strOf($values['bank_name'] ?? null, 160);
        $holderName = $this->strOf($values['holder_name'] ?? null, 160);
        $bankAccount = $this->strOf($values['bank_account'] ?? null, 120);
        $method = $this->methodOf($values['method'] ?? null, $bankCode, $bankName, $rowNumber);

        if ($method === 'Bank') {
            $bank = $bankCode
                ? BankAccount::query()->where('organization_id', $orgId)->where('bank_code', $bankCode)->first()
                : null;
            if ($bank) {
                $bankName = $bankName ?: $bank->bank_name;
                $holderName = $holderName ?: $bank->holder_name;
                $bankAccount = $bankAccount ?: $bank->account_no;
            }
            if (! $bankName) {
                throw ValidationException::withMessages([
                    "rows.{$rowNumber}.bank_name" => ['Bank is required for Bank method.'],
                ]);
            }
        } else {
            $bankCode = $bankName = $holderName = $bankAccount = null;
        }

        [$coaId, $coaName] = $this->resolveAccount(
            $orgId,
            $this->strOf($values['coa_id'] ?? null, 120),
            $this->strOf($values['coa_name'] ?? null, 255) ?? $this->strOf($values['account'] ?? null, 255),
            $rowNumber,
        );
        $remark = $this->strOf($values['remark'] ?? null, 2000);

        return [
            'book_type' => $book,
            'entry_date' => $date,
            'branch_id' => $this->resolveBranch($orgId, $this->strOf($values['branch'] ?? null, 160), $lockedBranchId, $rowNumber),
            'descriptions' => $this->strOf($values['description'] ?? null, 2000) ?? $remark ?? 'Opening Balance',
            'coa_id' => $coaId,
            'coa_name' => $coaName,
            'method' => $method,
            'bank_code' => $bankCode,
            'bank_name' => $bankName,
            'holder_name' => $holderName,
            'bank_account' => $bankAccount,
            'receipt_amount' => ($receipt ?? 0) > 0 ? $receipt : 0,
            'payment_amount' => ($payment ?? 0) > 0 ? $payment : 0,
            'for_cash_flow' => array_key_exists('for_cash_flow', $values)
                ? $this->boolOf($values['for_cash_flow'])
                : true,
            'remark' => $remark,
        ];
    }

    /**
     * @param  array<string, mixed>  $values
     * @return array{0: ?float, 1: ?float}
     */
    private function amountsOf(array $values, int $rowNumber): array
    {
        $receipt = $this->numOf($values['receipt'] ?? null);
        $payment = $this->numOf($values['payment'] ?? null);
        if (($receipt ?? 0) <= 0 && ($payment ?? 0) <= 0) {
            $amount = $this->numOf($values['amount'] ?? null);
            $side = strtolower(trim((string) ($values['side'] ?? '')));
            if ($amount !== null && $amount > 0) {
                if (in_array($side, ['payment', 'pay'], true)) {
                    $payment = $amount;
                    $receipt = 0;
                } elseif ($side === '' || in_array($side, ['receipt', 'receive'], true)) {
                    $receipt = $amount;
                    $payment = 0;
                } else {
                    throw ValidationException::withMessages([
                        "rows.{$rowNumber}.side" => ['Side must be Receipt or Payment.'],
                    ]);
                }
            }
        }
        if (($receipt === null || $receipt <= 0) && ($payment === null || $payment <= 0)) {
            throw ValidationException::withMessages([
                "rows.{$rowNumber}.amount" => ['Enter an opening amount.'],
            ]);
        }
        if (($receipt ?? 0) > 0 && ($payment ?? 0) > 0) {
            throw ValidationException::withMessages([
                "rows.{$rowNumber}.amount" => ['Enter either a receipt or a payment amount, not both.'],
            ]);
        }

        return [$receipt, $payment];
    }

    /** @return array{0: ?string, 1: ?string} */
    private function resolveAccount(string $orgId, ?string $coaId, ?string $account, int $rowNumber): array
    {
        if ($coaId) {
            $coa = ChartOfAccount::query()
                ->where('organization_id', $orgId)
                ->where('account_id', $coaId)
                ->first();

            return [$coaId, $account ?: $coa?->account_name];
        }
        if (! $account) {
            return [null, null];
        }

        $needle = mb_strtolower($account);
        $matches = ChartOfAccount::query()
            ->where('organization_id', $orgId)
            ->where(function ($query) use ($needle) {
                $query->whereRaw('lower(coalesce(account_id, \'\')) = ?', [$needle])
                    ->orWhereRaw('lower(coalesce(account_name, \'\')) = ?', [$needle]);
            })
            ->get(['account_id', 'account_name']);

        if ($matches->count() > 1) {
            throw ValidationException::withMessages([
                "rows.{$rowNumber}.account" => ["Account {$account} matches more than one COA record."],
            ]);
        }
        if ($matches->count() === 1) {
            $coa = $matches->first();

            return [$coa->account_id, $coa->account_name];
        }

        return [null, $account];
    }

    private function bookOf(mixed $value, int $rowNumber): string
    {
        $raw = strtolower(trim((string) ($value ?? '')));
        if ($raw === '') {
            throw ValidationException::withMessages(["rows.{$rowNumber}.book" => ['Book is required.']]);
        }
        if (str_contains($raw, 'director')) {
            return LedgerEntry::BOOK_DIRECTOR_OFFICE;
        }
        if ($raw === 'cash_book' || $raw === 'cash book' || $raw === 'cash') {
            return LedgerEntry::BOOK_CASH;
        }

        throw ValidationException::withMessages([
            "rows.{$rowNumber}.book" => ['Book must be Cash Book or Director Office Book.'],
        ]);
    }

    private function methodOf(mixed $value, ?string $bankCode, ?string $bankName, int $rowNumber): string
    {
        $raw = strtolower(trim((string) ($value ?? '')));
        if ($raw === '' || $raw === 'cash') {
            return ($bankCode || $bankName) && $raw === '' ? 'Bank' : 'Cash';
        }
        if ($raw === 'bank') {
            return 'Bank';
        }

        throw ValidationException::withMessages([
            "rows.{$rowNumber}.method" => ['Method must be Cash or Bank.'],
        ]);
    }

    private function resolveBranch(string $orgId, ?string $raw, ?string $lockedBranchId, int $rowNumber): ?string
    {
        if ($raw === null) {
            return $lockedBranchId;
        }

        $needle = mb_strtolower($raw);
        $matches = Branch::query()
            ->where('organization_id', $orgId)
            ->where(function ($query) use ($needle) {
                $query->whereRaw('lower(coalesce(mtl_shop_no, \'\')) = ?', [$needle])
                    ->orWhereRaw('lower(coalesce(name, \'\')) = ?', [$needle])
                    ->orWhereRaw('lower(coalesce(code, \'\')) = ?', [$needle]);
            })
            ->get(['id']);

        if ($matches->count() !== 1) {
            throw ValidationException::withMessages([
                "rows.{$rowNumber}.branch" => [$matches->isEmpty() ? "Unknown branch {$raw}." : "Branch {$raw} matches more than one shop."],
            ]);
        }

        $branchId = $matches->first()->id;
        if ($lockedBranchId && $branchId !== $lockedBranchId) {
            throw ValidationException::withMessages([
                "rows.{$rowNumber}.branch" => ['You can only import opening balances for your assigned branch.'],
            ]);
        }

        return $branchId;
    }

    private function dateOf(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        if ($value instanceof \DateTimeInterface) {
            return $value->format('Y-m-d');
        }
        if (is_numeric($value)) {
            try {
                return ExcelDate::excelToDateTimeObject((float) $value)->format('Y-m-d');
            } catch (\Throwable) {
                return null;
            }
        }

        $raw = trim((string) $value);
        foreach (['Y-m-d', 'd/m/Y', 'd-m-Y', 'm/d/Y', 'd.m.Y'] as $format) {
            try {
                $parsed = Carbon::createFromFormat('!'.$format, $raw);
                if ($parsed && $parsed->format($format) === $raw) {
                    return $parsed->toDateString();
                }
            } catch (\Throwable) {
                continue;
            }
        }

        try {
            return Carbon::parse($raw)->toDateString();
        } catch (\Throwable) {
            return null;
        }
    }

    private function numOf(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (is_string($value)) {
            $value = str_replace([',', 'Ks', ' '], '', $value);
        }

        return is_numeric($value) ? (float) $value : null;
    }

    private function strOf(mixed $value, int $max): ?string
    {
        $value = trim((string) ($value ?? ''));
        if ($value === '') {
            return null;
        }

        return mb_substr($value, 0, $max);
    }

    private function boolOf(mixed $value): bool
    {
        $raw = strtolower(trim((string) ($value ?? '')));

        return in_array($raw, ['1', 'yes', 'y', 'true'], true);
    }

    private function normalizeHeader(mixed $value): string
    {
        return mb_strtolower(trim(preg_replace('/\s+/', ' ', (string) ($value ?? '')) ?? ''));
    }

    private function streamSheet(string $filename, array $rows, string $format = 'xlsx'): StreamedResponse
    {
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        $sheet->setTitle('Opening Balance');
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
