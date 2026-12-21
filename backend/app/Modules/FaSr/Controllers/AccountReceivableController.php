<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\AccountReceivable;
use App\Modules\FaSr\Models\AccountReceivableReceipt;
use App\Modules\FaSr\Support\AccountReceivableService;
use App\Modules\FaSr\Support\PhoneNumber;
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
 * Account Receivable — columns mirror the Account Receivable sheet in
 * Voucher123.xlsx (B–R). Invoice-linked rows are synced automatically;
 * manual rows can be created/edited/imported here.
 */
class AccountReceivableController extends Controller
{
    private const EXPORT_HEADERS = [
        'Book Type', 'Branch', 'Sale Date', 'Invoice No', 'Item Code',
        'Item Category', 'Inventory Type', 'Customer Name', 'Phone No',
        'Invoice Amount', 'Credit Sale', 'Sale Name', 'Manager',
        'Receipt Date', 'Receipt Vr', 'Receipt Amount', 'AR Balance',
    ];

    public function __construct(
        private OrganizationContext $context,
        private AccountReceivableService $service,
    ) {}

    public function index(Request $request)
    {
        $rows = $this->filtered($request)
            ->with([
                'branch:id,name,mtl_shop_no',
                'receipts',
            ])
            ->orderByDesc('sale_date')
            ->orderByDesc('created_at')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $rows->map(fn (AccountReceivable $r) => $this->serialize($r))->values(),
            'summary' => [
                'total_invoices' => $rows->count(),
                'total_invoice_amount' => (float) $rows->sum('invoice_amount'),
                'total_credit_sale' => (float) $rows->sum('credit_sale'),
                'total_receipt' => (float) $rows->sum('receipt_amount'),
                'total_balance' => (float) $rows->sum(fn ($r) => $r->ar_balance),
            ],
        ]);
    }

    public function show(Request $request, string $id)
    {
        $row = $this->orgQuery()->with(['branch:id,name,mtl_shop_no', 'receipts'])->findOrFail($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $row->branch_id);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($row, true),
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request, $orgId);

        $row = DB::transaction(function () use ($orgId, $validated, $request) {
            return AccountReceivable::create([
                ...$validated,
                'organization_id' => $orgId,
                'sales_invoice_id' => null,
                'status' => 'open',
                'created_by' => $request->user()?->id,
            ]);
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize($row->fresh('branch')),
            'message' => 'Account Receivable created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $row = $this->orgQuery()->findOrFail($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $row->branch_id);
        StaffEditWindow::assertEditable($request, $row->created_at);
        $validated = $this->validatePayload($request, $orgId, $row->id, $row->phone_no);

        if ($row->sales_invoice_id) {
            // Invoice-owned fields stay driven by the invoice; only manual
            // annotation fields are editable on linked rows.
            $validated = array_intersect_key($validated, array_flip([
                'item_category', 'sale_name', 'manager',
            ]));
        }
        if (isset($validated['credit_sale'])
            && (float) $validated['credit_sale'] < (float) $row->receipt_amount) {
            throw ValidationException::withMessages([
                'credit_sale' => ['Credit Sale cannot be less than Receipt Amount already collected.'],
            ]);
        }

        $row->update($validated);
        $row->refreshReceiptState();

        return response()->json([
            'success' => true,
            'data' => $this->serialize($row->fresh('branch')),
            'message' => 'Account Receivable updated',
        ]);
    }

    public function destroy(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        if ($row->sales_invoice_id && $row->invoice()->exists()) {
            throw ValidationException::withMessages([
                'invoice_no' => ['This receivable is linked to a live sales invoice — void the invoice instead.'],
            ]);
        }
        $this->service->deleteReceivable($row);

        return response()->json(['success' => true, 'message' => 'Account Receivable deleted']);
    }

    public function bulkDestroy(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'uuid'],
        ]);

        $deleted = 0;
        DB::transaction(function () use ($validated, &$deleted) {
            foreach ($this->orgQuery()->whereIn('id', $validated['ids'])->get() as $row) {
                if ($row->sales_invoice_id && $row->invoice()->exists()) {
                    continue;
                }
                $this->service->deleteReceivable($row);
                $deleted++;
            }
        });

        return response()->json([
            'success' => true,
            'message' => "Deleted {$deleted} receivable(s)",
            'data' => ['deleted' => $deleted],
        ]);
    }

    /**
     * Receive Payment — one or more installment lines (e.g. 200,000 Cash +
     * 300,000 Bank) recorded atomically; each line becomes its own receipt
     * row + ledger Receipt with a sequential auto VR.
     */
    public function receive(Request $request, string $id)
    {
        $ar = $this->orgQuery()->findOrFail($id);
        // Credit debt can only be repaid at the shop where the sale was made.
        StaffStockBranch::abortUnlessBranchAllowed($request, $ar->branch_id);

        $data = $request->validate([
            'receipt_date' => ['required', 'date'],
            'receipt_vr' => ['nullable', 'string', 'max:60'],
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.method' => ['required', 'string', Rule::in(['Cash', 'Bank'])],
            'lines.*.bank_code' => ['nullable', 'string', 'max:60', 'not_in:—'],
            'lines.*.bank_name' => ['nullable', 'string', 'max:160', 'not_in:—'],
            'lines.*.holder_name' => ['nullable', 'string', 'max:160', 'not_in:—'],
            'lines.*.bank_account' => ['nullable', 'string', 'max:120', 'not_in:—'],
            'lines.*.coa_id' => ['required', 'string', 'max:40', 'not_in:—'],
            'lines.*.coa_name' => ['nullable', 'string', 'max:160'],
            'lines.*.amount' => ['required', 'numeric', 'gt:0'],
            'lines.*.remark' => ['nullable', 'string', 'max:500'],
        ]);

        $errors = [];
        foreach ($data['lines'] as $i => &$line) {
            if (($line['method'] ?? '') === 'Bank') {
                foreach (['bank_code', 'bank_name', 'holder_name', 'bank_account'] as $f) {
                    if (trim((string) ($line[$f] ?? '')) === '') {
                        $errors["lines.{$i}.{$f}"] =
                            'Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank.';
                    }
                }
            } else {
                foreach (['bank_code', 'bank_name', 'holder_name', 'bank_account'] as $f) {
                    $line[$f] = null;
                }
            }
        }
        unset($line);
        $total = collect($data['lines'])->sum(fn ($l) => (float) $l['amount']);
        if ($total - (float) $ar->ar_balance > 0.005) {
            $errors['amount'] =
                'Total Receipt Amount cannot exceed AR Balance ('.number_format((float) $ar->ar_balance, 2).').';
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        // One Receipt VR per submission — the lines are the voucher's
        // payment-method splits (e.g. 200,000 Cash + 300,000 Bank).
        $receiptVr = trim((string) ($data['receipt_vr'] ?? '')) !== ''
            ? trim((string) $data['receipt_vr'])
            : $this->service->nextReceiptVr(
                $ar->organization_id, $ar->branch_id, $data['receipt_date'],
            );

        DB::transaction(function () use ($ar, $data, $receiptVr, $request) {
            foreach ($data['lines'] as $line) {
                $this->service->receive(
                    $ar,
                    [
                        ...$line,
                        'receipt_date' => $data['receipt_date'],
                        'receipt_vr' => $receiptVr,
                    ],
                    $request->user()?->id,
                );
            }
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize($ar->fresh(['branch', 'receipts']), true),
            'message' => 'Payment received',
        ], 201);
    }

    /** Remove a repayment (and its ledger row). */
    public function deleteReceipt(Request $request, string $id, string $receiptId)
    {
        $ar = $this->orgQuery()->findOrFail($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $ar->branch_id);
        StaffEditWindow::assertEditable($request, $ar->created_at);
        $receipt = AccountReceivableReceipt::query()
            ->where('account_receivable_id', $ar->id)
            ->findOrFail($receiptId);
        $this->service->deleteReceipt($ar, $receipt);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($ar->fresh(['branch', 'receipts']), true),
            'message' => 'Receipt removed',
        ]);
    }

    /**
     * Remove an entire Receipt Vr — every split payment line under that
     * voucher and its synced Cash Book / Director Office Book rows.
     */
    public function deleteReceiptVoucher(Request $request, string $id, string $vr)
    {
        $ar = $this->orgQuery()->findOrFail($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $ar->branch_id);
        StaffEditWindow::assertEditable($request, $ar->created_at);
        $vr = urldecode($vr);
        $this->service->deleteReceiptVoucher(
            $ar,
            in_array($vr, ['_', '', '—'], true) ? null : $vr,
        );

        return response()->json([
            'success' => true,
            'data' => $this->serialize($ar->fresh(['branch', 'receipts']), true),
            'message' => 'Receipt voucher removed',
        ]);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Account Receivable Template.xlsx', [
            self::EXPORT_HEADERS,
            [
                'Cash Book', 'S1', '2026-12-01', 'YGR-8092', 'MEE-10048262',
                'နားကပ်', 'diamond', 'Customer Name', '09123456789',
                1000000, 400000, 'Sale Staff', 'Manager Name',
                '2026-12-05', 'RCV-001', 200000, '=K2-P2',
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
        $rows = $this->filtered($request)
            ->with(['branch:id,name,mtl_shop_no', 'receipts'])
            ->orderByDesc('sale_date')
            ->get();
        foreach ($rows as $r) {
            $head = [
                $r->book_type,
                $r->branch?->mtl_shop_no ?? $r->branch?->name,
                optional($r->sale_date)?->format('Y-m-d'),
                $r->invoice_no,
                $r->item_code,
                $r->item_category,
                $r->inventory_type,
                $r->customer_name,
                $r->phone_no,
                (float) $r->invoice_amount,
                (float) $r->credit_sale,
                $r->sale_name,
                $r->manager,
            ];
            if ($r->receipts->isEmpty()) {
                $data[] = [...$head, null, null, 0, (float) $r->ar_balance];
                continue;
            }
            // One line per installment — each keeps its own Receipt
            // Date / Vr / Amount, with the running AR Balance after it.
            $collected = 0.0;
            foreach ($r->receipts as $p) {
                $collected += (float) $p->amount;
                $data[] = [
                    ...$head,
                    optional($p->receipt_date)?->format('Y-m-d'),
                    $p->receipt_vr,
                    (float) $p->amount,
                    round((float) $r->credit_sale - $collected, 2),
                ];
            }
        }

        return $this->streamSheet("Account Receivable.{$format}", $data, $format);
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

        foreach ($rows as $i => $row) {
            $first = trim((string) ($row[0] ?? ''));
            $invoiceNo = trim((string) ($row[3] ?? ''));

            if ($i === 0 && (strcasecmp($first, 'Book Type') === 0
                || strcasecmp($invoiceNo, 'Invoice No') === 0)) {
                continue;
            }
            if ($invoiceNo === '') {
                $skipped++;
                continue;
            }

            $bookTarget = str_contains(strtolower($first), 'director')
                ? 'director_office_book' : 'cash_book';
            $creditSale = (float) $this->numOf($row[10]);
            $receiptAmount = (float) $this->numOf($row[15]);
            if ($creditSale <= 0 && $receiptAmount <= 0) {
                $skipped++;
                continue;
            }

            // One AR per invoice no — refresh the row on re-import.
            $existing = $this->orgQuery()->where('invoice_no', $invoiceNo)->first();
            if ($existing && $existing->sales_invoice_id) {
                $skipped++; // invoice-owned rows are synced from the invoice
                continue;
            }

            $branchId = null;
            $branchRef = trim((string) ($row[1] ?? ''));
            if ($branchRef !== '') {
                $branchId = \App\Modules\Core\Models\Branch::query()
                    ->where('organization_id', $orgId)
                    ->where(fn ($q) => $q->where('mtl_shop_no', $branchRef)->orWhere('name', $branchRef))
                    ->value('id');
            }

            $attrs = [
                'book_target' => $bookTarget,
                'branch_id' => $branchId,
                'sale_date' => $this->dateOf($row[2] ?? null),
                'invoice_no' => $invoiceNo,
                'item_code' => $this->strOf($row[4], 120),
                'item_category' => $this->strOf($row[5], 120),
                'inventory_type' => strtolower($this->strOf($row[6], 40) ?? '') ?: null,
                'customer_name' => $this->strOf($row[7], 160),
                'phone_no' => $this->strOf($row[8], 60),
                'invoice_amount' => (float) $this->numOf($row[9]),
                'credit_sale' => $creditSale,
                'sale_name' => $this->strOf($row[11], 160),
                'manager' => $this->strOf($row[12], 160),
            ];

            DB::transaction(function () use ($existing, $attrs, $orgId, $row, $receiptAmount, $request, &$imported) {
                $ar = $existing
                    ? tap($existing)->update($attrs)
                    : AccountReceivable::create([
                        ...$attrs,
                        'organization_id' => $orgId,
                        'status' => 'open',
                        'created_by' => $request->user()?->id,
                    ]);

                // Imported cumulative receipt (only when the AR has no
                // receipt lines yet) — kept as one synthetic repayment so
                // Receipt Date / Vr / Amount stay auditable.
                if ($receiptAmount > 0 && ! $ar->receipts()->exists()) {
                    AccountReceivableReceipt::create([
                        'organization_id' => $orgId,
                        'account_receivable_id' => $ar->id,
                        'receipt_date' => $this->dateOf($row[13] ?? null) ?? now()->toDateString(),
                        'receipt_vr' => $this->strOf($row[14], 60),
                        'method' => 'Cash',
                        'amount' => min($receiptAmount, $ar->credit_sale),
                        'remark' => 'Imported opening receipt',
                        'created_by' => $request->user()?->id,
                    ]);
                }
                $ar->refreshReceiptState();
                $imported++;
            });
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported, 'skipped' => $skipped],
            'message' => "Imported {$imported} receivable(s)".($skipped ? ", skipped {$skipped}" : ''),
        ]);
    }

    private function filtered(Request $request): Builder
    {
        $query = $this->orgQuery();

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('invoice_no', 'like', "%{$search}%")
                    ->orWhere('customer_name', 'like', "%{$search}%")
                    ->orWhere('phone_no', 'like', "%{$search}%")
                    ->orWhere('item_code', 'like', "%{$search}%");
            });
        }
        if ($request->filled('book_target')) {
            $query->where('book_target', $request->query('book_target'));
        }
        if (! StaffStockBranch::applyLockedBranch($request, $query) && $request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('inventory_type')) {
            $query->where('inventory_type', $request->query('inventory_type'));
        }
        if ($request->filled('status') && $request->query('status') !== 'all') {
            $query->where('status', $request->query('status'));
        }
        if ($request->filled('date_from')) {
            $query->whereDate('sale_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('sale_date', '<=', $request->query('date_to'));
        }

        return $query;
    }

    private function validatePayload(
        Request $request,
        string $orgId,
        ?string $ignoreId = null,
        ?string $existingPhone = null,
    ): array {
        // Normalize before validation; an unchanged legacy value skips the
        // format rule so historical rows stay editable.
        $incomingPhone = PhoneNumber::normalize($request->input('phone_no'));
        $phoneUnchanged = $existingPhone !== null
            && $incomingPhone !== null
            && $incomingPhone === PhoneNumber::normalize($existingPhone);
        if ($request->exists('phone_no')) {
            $request->merge(['phone_no' => $incomingPhone]);
        }

        $validated = $request->validate([
            'book_target' => ['required', 'string', Rule::in(['cash_book', 'director_office_book'])],
            'branch_id' => [
                'nullable', 'uuid',
                Rule::exists('branches', 'id')->where('organization_id', $orgId),
            ],
            'sale_date' => ['nullable', 'date'],
            'invoice_no' => ['required', 'string', 'max:60'],
            'item_code' => ['nullable', 'string', 'max:120'],
            'item_category' => ['nullable', 'string', 'max:120'],
            'inventory_type' => ['nullable', 'string', 'max:40'],
            'customer_name' => ['nullable', 'string', 'max:160'],
            'phone_no' => array_filter([
                'nullable', 'string', 'max:60',
                $phoneUnchanged ? null : PhoneNumber::rule(),
            ]),
            'invoice_amount' => ['nullable', 'numeric', 'min:0'],
            'credit_sale' => ['required', 'numeric', 'gt:0'],
            'sale_name' => ['nullable', 'string', 'max:160'],
            'manager' => ['nullable', 'string', 'max:160'],
        ]);
        StaffStockBranch::forceValidatedBranch($request, $validated);

        return $validated;
    }

    private function serialize(AccountReceivable $r, bool $withDetail = false): array
    {
        $data = [
            ...$r->toArray(),
            'branch_name' => $r->branch?->mtl_shop_no ?? $r->branch?->name,
        ];
        if ($r->relationLoaded('receipts')) {
            // Group payment lines into repayment vouchers — one Receipt Vr
            // is one AR repayment even when split across Cash + Bank.
            $data['receipt_vouchers'] = $r->receipts
                ->groupBy(fn ($p) => (string) ($p->receipt_vr ?? ''))
                ->map(function ($lines, $vr) {
                    $ls = $lines->values();

                    return [
                        'receipt_vr' => $vr === '' ? null : $vr,
                        'receipt_date' => optional($ls->first()->receipt_date)?->format('Y-m-d'),
                        'amount' => (float) $ls->sum(fn ($p) => (float) $p->amount),
                        'method_summary' => $ls
                            ->map(fn ($p) => $p->method === 'Bank'
                                ? 'Bank'.($p->bank_name ? ' · '.$p->bank_name : '')
                                    .' ('.number_format((float) $p->amount).')'
                                : 'Cash ('.number_format((float) $p->amount).')')
                            ->implode(' + '),
                        'lines' => $ls
                            ->map(fn ($p) => [
                                'id' => $p->id,
                                'receipt_date' => optional($p->receipt_date)?->format('Y-m-d'),
                                'receipt_vr' => $p->receipt_vr,
                                'method' => $p->method,
                                'bank_code' => $p->bank_code,
                                'bank_name' => $p->bank_name,
                                'holder_name' => $p->holder_name,
                                'bank_account' => $p->bank_account,
                                'coa_id' => $p->coa_id,
                                'coa_name' => $p->coa_name,
                                'amount' => (float) $p->amount,
                                'remark' => $p->remark,
                            ])
                            ->values(),
                    ];
                })
                ->values();
        }
        if ($withDetail) {
            $data['receipts'] = $r->receipts->values();
            $data['invoice_id'] = $r->sales_invoice_id;
        }
        return $data;
    }

    private function orgQuery(): Builder
    {
        return AccountReceivable::query()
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
