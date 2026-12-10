<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\LedgerEntry;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class LedgerEntryController extends Controller
{
    /** Selectable export columns (key => header label). */
    private const EXPORT_COLUMNS = [
        'entry_date' => 'Date',
        'branch_name' => 'Branch',
        'voucher_no' => 'Voucher No',
        'product_code_ref' => 'Product Code/Reference',
        'customer_name' => 'Customer Name',
        'account_id' => 'COA ID',
        'account_name' => 'COA Name',
        'payment_method' => 'Payment Method',
        'bank_code' => 'Bank Code',
        'bank_name' => 'Bank Name',
        'holder_name' => 'Holder Name',
        'bank_account' => 'Bank Account',
        'income_amount' => 'Income',
        'expense_amount' => 'Expense',
        'transaction_type' => 'Transaction Type',
        'for_cash_flow' => 'For Cash Flow',
        'daily_opening' => 'Opening Balance',
        'balance' => 'Balance',
        'remark' => 'Remark',
    ];

    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $request->validate(['book_type' => ['nullable', 'string', Rule::in(array_keys(LedgerEntry::BOOK_LABELS))]]);
        $bookType = $request->query('book_type', LedgerEntry::BOOK_CASH);

        $rows = $this->filtered($request, $bookType)
            ->orderBy('entry_date')->orderBy('created_at')->orderBy('id')
            ->get();

        $opening = $this->openingBalance($request, $bookType);
        [$groups, $totals] = $this->groupByDate($rows, $opening);

        return response()->json([
            'success' => true,
            'data' => [
                'book_type' => $bookType,
                'count' => $rows->count(),
                'summary' => [
                    'opening_balance' => $opening,
                    'total_income' => $totals['income'],
                    'total_expense' => $totals['expense'],
                    'closing_balance' => $opening + $totals['income'] - $totals['expense'],
                ],
                'groups' => $groups,
            ],
        ]);
    }

    public function store(Request $request)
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
            'account_id' => ['nullable', 'string', 'max:120'],
            'account_name' => ['nullable', 'string', 'max:255'],
            'payment_method' => ['nullable', 'string', Rule::in(['Cash', 'Bank', 'Currency'])],
            'bank_code' => ['nullable', 'string', 'max:60'],
            'bank_name' => ['nullable', 'string', 'max:160'],
            'holder_name' => ['nullable', 'string', 'max:160'],
            'bank_account' => ['nullable', 'string', 'max:120'],
            'income_amount' => ['nullable', 'numeric', 'min:0'],
            'expense_amount' => ['nullable', 'numeric', 'min:0'],
            'transaction_type' => ['nullable', 'string', 'max:60'],
            'for_cash_flow' => ['nullable', 'boolean'],
            'remark' => ['nullable', 'string', 'max:2000'],
        ]);

        if (empty($validated['income_amount']) && empty($validated['expense_amount'])) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'income_amount' => ['Enter an income or expense amount.'],
            ]);
        }

        $row = LedgerEntry::create([
            ...$validated,
            'organization_id' => $orgId,
            'source_type' => 'manual',
            'created_by' => $request->user()?->id,
        ]);

        return response()->json([
            'success' => true,
            'data' => $row,
            'message' => 'Ledger entry created',
        ], 201);
    }

    public function export(Request $request): StreamedResponse
    {
        $validated = $request->validate([
            'book_type' => ['required', 'string', Rule::in(array_keys(LedgerEntry::BOOK_LABELS))],
            'columns' => ['required', 'array', 'min:1'],
            'columns.*' => ['required', 'string', Rule::in(array_keys(self::EXPORT_COLUMNS))],
        ]);

        $bookType = $validated['book_type'];
        $columns = $validated['columns'];

        $rows = $this->filtered($request, $bookType)
            ->orderBy('entry_date')->orderBy('created_at')->orderBy('id')
            ->get();

        $opening = $this->openingBalance($request, $bookType);
        $running = $opening;
        $lastDate = null;
        $dailyOpening = $opening;
        $sheet = [array_map(fn ($c) => self::EXPORT_COLUMNS[$c], $columns)];
        foreach ($rows as $row) {
            $date = $row->entry_date?->toDateString();
            if ($date !== $lastDate) {
                $dailyOpening = $running;
                $lastDate = $date;
            }
            $running += (float) $row->income_amount - (float) $row->expense_amount;
            $record = [
                ...$row->toArray(),
                'branch_name' => $row->branch?->name,
                'daily_opening' => $dailyOpening,
                'balance' => $running,
                'for_cash_flow' => $row->for_cash_flow ? 'Yes' : 'No',
            ];
            $sheet[] = array_map(fn ($c) => $record[$c] ?? '', $columns);
        }

        $label = LedgerEntry::BOOK_LABELS[$bookType] ?? $bookType;
        return $this->streamSheet("{$label} Ledger.xlsx", $sheet);
    }

    private function filtered(Request $request, string $bookType): Builder
    {
        $query = LedgerEntry::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('book_type', $bookType)
            ->with('branch:id,name,code');

        if ($request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('transaction_type')) {
            $query->where('transaction_type', $request->query('transaction_type'));
        }
        if ($request->filled('account_id')) {
            $query->where('account_id', $request->query('account_id'));
        }
        if ($request->filled('payment_tab') && $request->query('payment_tab') !== 'all') {
            $map = ['cash' => 'Cash', 'bank' => 'Bank', 'currency' => 'Currency'];
            $method = $map[$request->query('payment_tab')] ?? null;
            if ($method) {
                $query->where('payment_method', $method);
            }
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('voucher_no', 'like', "%{$search}%")
                    ->orWhere('product_code_ref', 'like', "%{$search}%")
                    ->orWhere('customer_name', 'like', "%{$search}%")
                    ->orWhere('remark', 'like', "%{$search}%");
            });
        }
        if ($request->filled('date_from')) {
            $query->whereDate('entry_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('entry_date', '<=', $request->query('date_to'));
        }

        return $query;
    }

    /** Balance of all matching entries dated before the requested window. */
    private function openingBalance(Request $request, string $bookType): float
    {
        if (! $request->filled('date_from')) {
            return 0.0;
        }

        $query = LedgerEntry::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('book_type', $bookType)
            ->whereDate('entry_date', '<', $request->query('date_from'));

        foreach (['branch_id', 'transaction_type', 'account_id'] as $key) {
            if ($request->filled($key)) {
                $query->where($key, $request->query($key));
            }
        }
        if ($request->filled('payment_tab') && $request->query('payment_tab') !== 'all') {
            $map = ['cash' => 'Cash', 'bank' => 'Bank', 'currency' => 'Currency'];
            if ($m = $map[$request->query('payment_tab')] ?? null) {
                $query->where('payment_method', $m);
            }
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('voucher_no', 'like', "%{$search}%")
                    ->orWhere('product_code_ref', 'like', "%{$search}%")
                    ->orWhere('customer_name', 'like', "%{$search}%")
                    ->orWhere('remark', 'like', "%{$search}%");
            });
        }

        return (float) ($query->sum('income_amount') - $query->sum('expense_amount'));
    }

    /**
     * @return array{0: array<int, array<string, mixed>>, 1: array{income: float, expense: float}}
     */
    private function groupByDate($rows, float $opening): array
    {
        $running = $opening;
        $groups = [];
        $income = 0.0;
        $expense = 0.0;

        foreach ($rows as $row) {
            $date = $row->entry_date?->toDateString() ?? '';
            $net = (float) $row->income_amount - (float) $row->expense_amount;
            if (! isset($groups[$date])) {
                $groups[$date] = ['date' => $date, 'daily_opening' => $running, 'entries' => []];
            }
            $running += $net;
            $income += (float) $row->income_amount;
            $expense += (float) $row->expense_amount;
            $groups[$date]['entries'][] = [
                ...$row->toArray(),
                'branch_name' => $row->branch?->name,
                'balance' => $running,
            ];
            $groups[$date]['daily_closing'] = $running;
        }

        return [array_values($groups), ['income' => $income, 'expense' => $expense]];
    }

    private function streamSheet(string $filename, array $rows): StreamedResponse
    {
        $book = new Spreadsheet();
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $row) {
            foreach (array_values($row) as $c => $value) {
                $sheet->setCellValue([$c + 1, $r + 1], $value);
            }
        }
        $writer = new XlsxWriter($book);

        return response()->streamDownload(function () use ($writer, $book) {
            $writer->save('php://output');
            $book->disconnectWorksheets();
        }, $filename, ['Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
    }
}
