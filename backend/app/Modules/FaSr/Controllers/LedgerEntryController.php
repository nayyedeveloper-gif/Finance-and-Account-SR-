<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Auth\Services\PermissionService;
use App\Modules\Auth\Support\BranchAccess;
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
    /** Selectable export columns (key => header label), official 17-column order. */
    private const EXPORT_COLUMNS = [
        'branch_name' => 'Branch',
        'entry_date' => 'Date',
        'voucher_no' => 'Voucher No',
        'product_code_ref' => 'Product Code/ Reference',
        'customer_name' => 'Customer Name',
        'descriptions' => 'Descriptions',
        'coa_id' => 'COA ID',
        'coa_name' => 'COA Name',
        'method' => 'Method',
        'bank_code' => 'Bank Code',
        'bank_name' => 'Bank Name',
        'holder_name' => 'Holder Name',
        'bank_account' => 'Bank Account',
        'receipt_amount' => 'Receipt',
        'payment_amount' => 'Payment',
        'remark' => 'Remark',
        'for_cash_flow' => 'For Cash Flow',
        'transaction_type' => 'Transaction Type',
        'daily_opening' => 'Opening Balance',
        'balance' => 'Balance',
    ];

    public function __construct(
        private OrganizationContext $context,
        private PermissionService $permissions
    ) {}

    /**
     * Book-specific permission check: `fa_sr.{book_type}.{action}` (e.g.
     * fa_sr.cash_book.view, fa_sr.director_office_book.create). Falls back
     * to the umbrella `fa_sr.accounting_books.{action}` for legacy grants.
     */
    private function authorizeBook(Request $request, string $bookType, string $action): void
    {
        $user = $request->user();
        if (! $user) {
            abort(401, 'Unauthenticated');
        }

        $ok = $this->permissions->hasPermission($user, "fa_sr.{$bookType}.{$action}")
            || $this->permissions->hasPermission($user, "fa_sr.accounting_books.{$action}");

        abort_unless($ok, 403, 'You do not have permission to access this book');
    }

    public function index(Request $request)
    {
        $request->validate(['book_type' => ['nullable', 'string', Rule::in(array_keys(LedgerEntry::BOOK_LABELS))]]);
        $bookType = $request->query('book_type', LedgerEntry::BOOK_CASH);
        $this->authorizeBook($request, $bookType, 'view');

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
                    'total_receipt' => $totals['receipt'],
                    'total_payment' => $totals['payment'],
                    'closing_balance' => $opening + $totals['receipt'] - $totals['payment'],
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

        $this->authorizeBook($request, $validated['book_type'], 'create');
        BranchAccess::assert($validated['branch_id'] ?? null);

        if (empty($validated['receipt_amount']) && empty($validated['payment_amount'])) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'receipt_amount' => ['Enter a receipt or payment amount.'],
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
        $this->authorizeBook($request, $bookType, 'view');
        $columns = $validated['columns'];

        $rows = $this->filtered($request, $bookType)
            ->orderBy('entry_date')->orderBy('created_at')->orderBy('id')
            ->get();

        $opening = $this->openingBalance($request, $bookType);
        $running = $opening;
        $lastDate = null;
        $dailyOpening = $opening;
        $label = LedgerEntry::BOOK_LABELS[$bookType] ?? $bookType;
        $monthYear = $rows->first()?->entry_date?->format('F Y')
            ?? ($request->query('date_from') ? \Carbon\Carbon::parse($request->query('date_from'))->format('F Y') : now()->format('F Y'));

        $sheet = [
            ['29 ရတနာ ၊ စိန်ရွှေ ရတနာဆိုင်'],
            ["{$label} For {$monthYear}"],
            array_map(fn ($c) => self::EXPORT_COLUMNS[$c], $columns),
        ];
        foreach ($rows as $row) {
            $date = $row->entry_date?->toDateString();
            if ($date !== $lastDate) {
                $dailyOpening = $running;
                $lastDate = $date;
            }
            $running += (float) $row->receipt_amount - (float) $row->payment_amount;
            $record = [
                ...$row->toArray(),
                'branch_name' => $row->branch?->mtl_shop_no ?: $row->branch?->name,
                'daily_opening' => $dailyOpening,
                'balance' => $running,
                'for_cash_flow' => $row->for_cash_flow ? 'Yes' : 'No',
            ];
            $sheet[] = array_map(fn ($c) => $record[$c] ?? '', $columns);
        }

        return $this->streamSheet("{$label} Ledger.xlsx", $sheet);
    }

    private function filtered(Request $request, string $bookType): Builder
    {
        $query = LedgerEntry::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('book_type', $bookType)
            ->with('branch:id,name,code,mtl_shop_no');

        if ($request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('transaction_type')) {
            $query->where('transaction_type', $request->query('transaction_type'));
        }
        if ($request->filled('coa_id')) {
            $query->where('coa_id', $request->query('coa_id'));
        }
        if ($request->filled('payment_tab') && $request->query('payment_tab') !== 'all') {
            $tab = $request->query('payment_tab');
            if (in_array($tab, ['sale_advance', 'account_receivable'], true)) {
                $query->where('source_type', $tab);
            } else {
                $map = ['cash' => 'Cash', 'bank' => 'Bank'];
                $method = $map[$tab] ?? null;
                if ($method) {
                    $query->where('method', $method);
                }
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

        foreach (['branch_id', 'transaction_type', 'coa_id'] as $key) {
            if ($request->filled($key)) {
                $query->where($key, $request->query($key));
            }
        }
        if ($request->filled('payment_tab') && $request->query('payment_tab') !== 'all') {
            $tab = $request->query('payment_tab');
            if (in_array($tab, ['sale_advance', 'account_receivable'], true)) {
                $query->where('source_type', $tab);
            } else {
                $map = ['cash' => 'Cash', 'bank' => 'Bank'];
                if ($m = $map[$tab] ?? null) {
                    $query->where('method', $m);
                }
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

        return (float) ($query->sum('receipt_amount') - $query->sum('payment_amount'));
    }

    /**
     * @return array{0: array<int, array<string, mixed>>, 1: array{receipt: float, payment: float}}
     */
    private function groupByDate($rows, float $opening): array
    {
        $running = $opening;
        $groups = [];
        $receipt = 0.0;
        $payment = 0.0;

        foreach ($rows as $row) {
            $date = $row->entry_date?->toDateString() ?? '';
            $net = (float) $row->receipt_amount - (float) $row->payment_amount;
            if (! isset($groups[$date])) {
                $groups[$date] = ['date' => $date, 'daily_opening' => $running, 'entries' => []];
            }
            $running += $net;
            $receipt += (float) $row->receipt_amount;
            $payment += (float) $row->payment_amount;
            $groups[$date]['entries'][] = [
                ...$row->toArray(),
                'branch_name' => $row->branch?->mtl_shop_no ?: $row->branch?->name,
                'balance' => $running,
            ];
            $groups[$date]['daily_closing'] = $running;
        }

        return [array_values($groups), ['receipt' => $receipt, 'payment' => $payment]];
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
