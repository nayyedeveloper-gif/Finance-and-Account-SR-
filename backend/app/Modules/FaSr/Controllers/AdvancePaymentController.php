<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\AdvancePayment;
use App\Modules\FaSr\Models\AdvanceReceiptVoucher;
use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Support\AdvancePaymentService;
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
 * Advance Payment — tracking sheet (Software.xlsx) + Advance Payment Vr
 * issuance + Advance Receipt Vr settlements. Mirrors the Account
 * Receivable grouped-voucher posting pattern: the advance's lines post
 * Payment rows, each settlement voucher posts Receipt rows into the
 * same book.
 */
class AdvancePaymentController extends Controller
{
    private const EXPORT_HEADERS = [
        'Branch', 'Date', 'Advance Payment Vr', 'Name', 'Descriptions',
        'Advance Payment Amount', 'Claim Date', 'Advance Receipt Voucher',
        'Advance Receipt Amount', 'Advance Payment Balance', 'Remark',
        'Due Information', '2% Fine',
    ];

    public function __construct(
        private OrganizationContext $context,
        private AdvancePaymentService $service,
    ) {}

    public function index(Request $request)
    {
        $rows = $this->filtered($request)
            ->with(['branch:id,name,mtl_shop_no', 'lines', 'receiptVouchers.lines'])
            ->orderByDesc('advance_date')
            ->orderByDesc('created_at')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $rows->map(fn (AdvancePayment $r) => $this->serialize($r))->values(),
            'summary' => [
                'total_advances' => $rows->count(),
                'total_advance_amount' => (float) $rows->sum('advance_amount'),
                'total_receipt' => (float) $rows->sum('receipt_amount'),
                'total_balance' => (float) $rows->sum(fn ($r) => $r->balance),
                // Applied fines only (overdue or manual override) — not muted previews.
                'total_fine' => (float) $rows->sum(fn ($r) =>
                    ($r->fine_override !== null || $r->overdue_days > 0)
                        ? $r->fine_amount
                        : 0
                ),
            ],
        ]);
    }

    public function show(Request $request, string $id)
    {
        $row = $this->orgQuery()
            ->with(['branch:id,name,mtl_shop_no', 'lines', 'receiptVouchers.lines'])
            ->findOrFail($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $row->branch_id);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($row, true),
        ]);
    }

    /**
     * Flat list of every Advance Receipt Vr across advances — feeds the
     * stacked "Advance Receipt" section under the Advance Payment table.
     */
    public function receiptVoucherIndex(Request $request)
    {
        $rows = $this->receiptVoucherQuery($request)->get();

        return response()->json([
            'success' => true,
            'data' => $rows->map(fn (AdvanceReceiptVoucher $v) => $this->serializeReceiptVoucher($v))->values(),
        ]);
    }

    public function receiptVoucherExport(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $headers = [
            'ပြေစာအမှတ်', 'ရက်စွဲ', 'ဆိုင်အမှတ်', 'Book Type',
            'ငွေသွင်းသူအမည်', 'Reference', 'Descriptions', 'Paid Type',
            'Advance Receipt Amount',
        ];
        $data = [$headers];
        foreach ($this->receiptVoucherQuery($request)->get() as $v) {
            $data[] = [
                $v->receipt_vr,
                optional($v->receipt_date)?->format('Y-m-d'),
                $v->advance?->branch?->mtl_shop_no ?? $v->advance?->branch?->name,
                $v->advance?->book_type,
                $v->name ?? $v->advance?->name,
                $v->advance?->advance_vr,
                $v->lines->map(fn ($l) => $l->descriptions)->filter()->implode(' · '),
                $v->lines->pluck('paid_type')->unique()->implode(' + '),
                (float) $v->total_amount,
            ];
        }

        return $this->streamSheet("Advance Receipt.{$format}", $data, $format);
    }

    /** Advance Payment Vr preview for the create drawer. */
    public function paymentVrPreview(Request $request)
    {
        $bookTarget = LedgerEntry::bookTargetOf($request->query('book_target'));
        $date = $request->query('advance_date') ?: now()->toDateString();

        return response()->json([
            'success' => true,
            'data' => [
                'advance_vr' => $this->service->nextVr(
                    $this->context->organizationId(), 'EXP',
                    $bookTarget, $request->query('branch_id'), $date,
                ),
            ],
        ]);
    }

    /** Advance Receipt Vr preview for the settle drawer. */
    public function receiptVrPreview(Request $request, string $id)
    {
        $advance = $this->orgQuery()->findOrFail($id);
        $date = $request->query('receipt_date') ?: now()->toDateString();

        return response()->json([
            'success' => true,
            'data' => [
                'receipt_vr' => $this->service->nextVr(
                    $advance->organization_id, 'REC',
                    $advance->book_target, $advance->branch_id, $date,
                ),
            ],
        ]);
    }

    /** Create the advance: header + Advance Payment Vr lines + ledger posting. */
    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $data = $this->validatePayload($request, $orgId);
        $this->validateBankLines($data['lines']);

        $advance = DB::transaction(function () use ($orgId, $data, $request) {
            $advance = AdvancePayment::create([
                'organization_id' => $orgId,
                'book_target' => $data['book_target'],
                'branch_id' => $data['branch_id'],
                'advance_date' => $data['advance_date'],
                'advance_vr' => trim((string) ($data['advance_vr'] ?? '')) !== ''
                    ? trim((string) $data['advance_vr'])
                    : $this->service->nextVr(
                        $orgId, 'EXP', $data['book_target'], $data['branch_id'], $data['advance_date'],
                    ),
                'name' => $data['name'],
                'descriptions' => $data['descriptions'] ?? null,
                'advance_amount' => round(collect($data['lines'])->sum('amount'), 2),
                'remark' => $data['remark'] ?? null,
                'due_date' => ! empty($data['due_date'])
                    ? $data['due_date']
                    : AdvancePayment::defaultDueDate($data['advance_date']),
                'fine_override' => $data['fine_override'] ?? null,
                'status' => 'open',
                'cashier_name' => $data['cashier_name'] ?? null,
                'account_by' => $data['account_by'] ?? null,
                'approving_authority' => $data['approving_authority'] ?? null,
                'created_by' => $request->user()?->id,
            ]);
            $this->replaceLines($advance, $data['lines']);
            $this->service->syncPaymentLedger($advance->fresh('lines'));

            return $advance;
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize($advance->fresh(['branch', 'lines', 'receiptVouchers.lines'])),
            'message' => 'Advance Payment created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $advance = $this->orgQuery()->with('lines')->findOrFail($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $advance->branch_id);
        StaffEditWindow::assertEditable($request, $advance->created_at);
        $data = $this->validatePayload($request, $orgId, $advance->id);
        $this->validateBankLines($data['lines']);

        $newAmount = round(collect($data['lines'])->sum('amount'), 2);
        if ($newAmount < (float) $advance->receipt_amount) {
            throw ValidationException::withMessages([
                'lines' => ['Advance Payment Amount cannot be less than the Advance Receipt Amount already settled ('
                    .number_format((float) $advance->receipt_amount, 2).').'],
            ]);
        }

        DB::transaction(function () use ($advance, $data, $newAmount) {
            $advance->update([
                'book_target' => $data['book_target'],
                'branch_id' => $data['branch_id'],
                'advance_date' => $data['advance_date'],
                'name' => $data['name'],
                'descriptions' => $data['descriptions'] ?? null,
                'advance_amount' => $newAmount,
                'remark' => $data['remark'] ?? null,
                'due_date' => ! empty($data['due_date'])
                    ? $data['due_date']
                    : AdvancePayment::defaultDueDate($data['advance_date']),
                'fine_override' => $data['fine_override'] ?? null,
                'cashier_name' => $data['cashier_name'] ?? null,
                'account_by' => $data['account_by'] ?? null,
                'approving_authority' => $data['approving_authority'] ?? null,
            ]);
            $this->replaceLines($advance, $data['lines']);
            $this->service->syncPaymentLedger($advance->fresh('lines'));
            $advance->refreshReceiptState();
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize($advance->fresh(['branch', 'lines', 'receiptVouchers.lines'])),
            'message' => 'Advance Payment updated',
        ]);
    }

    public function destroy(string $id)
    {
        $advance = $this->orgQuery()->findOrFail($id);
        $this->service->deleteAdvance($advance);

        return response()->json(['success' => true, 'message' => 'Advance Payment deleted']);
    }

    public function bulkDestroy(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'uuid'],
        ]);

        $deleted = 0;
        DB::transaction(function () use ($validated, &$deleted) {
            foreach ($this->orgQuery()->whereIn('id', $validated['ids'])->get() as $advance) {
                $this->service->deleteAdvance($advance);
                $deleted++;
            }
        });

        return response()->json([
            'success' => true,
            'message' => "Deleted {$deleted} advance(s)",
            'data' => ['deleted' => $deleted],
        ]);
    }

    /**
     * Settle / claim / return an advance — one Advance Receipt Vr with
     * ≥1 payment-method lines (Cash + Bank splits share the voucher).
     */
    public function settle(Request $request, string $id)
    {
        $advance = $this->orgQuery()->findOrFail($id);

        $data = $request->validate([
            'receipt_date' => ['required', 'date'],
            'receipt_vr' => ['nullable', 'string', 'max:60'],
            'name' => ['nullable', 'string', 'max:160'],
            'cashier_name' => ['nullable', 'string', 'max:160'],
            'account_by' => ['nullable', 'string', 'max:160'],
            'approving_authority' => ['nullable', 'string', 'max:160'],
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.descriptions' => ['nullable', 'string', 'max:500'],
            'lines.*.reference' => ['nullable', 'string', 'max:120'],
            'lines.*.amount' => ['required', 'numeric', 'gt:0'],
            'lines.*.coa_id' => ['nullable', 'string', 'max:40', 'not_in:—'],
            'lines.*.coa_name' => ['nullable', 'string', 'max:160'],
            'lines.*.paid_type' => ['required', 'string', Rule::in(['Cash', 'Bank'])],
            'lines.*.bank_code' => ['nullable', 'string', 'max:60', 'not_in:—'],
            'lines.*.bank_name' => ['nullable', 'string', 'max:160', 'not_in:—'],
            'lines.*.holder_name' => ['nullable', 'string', 'max:160', 'not_in:—'],
            'lines.*.bank_account' => ['nullable', 'string', 'max:120', 'not_in:—'],
            'lines.*.remark' => ['nullable', 'string', 'max:500'],
        ]);
        $this->validateBankLines($data['lines']);

        $voucher = $this->service->postReceiptVoucher(
            $advance, $data, $data['lines'], $request->user()?->id,
        );

        return response()->json([
            'success' => true,
            'data' => [
                'receipt_vr' => $voucher->receipt_vr,
                'advance' => $this->serialize(
                    $advance->fresh(['branch', 'lines', 'receiptVouchers.lines']),
                ),
            ],
            'message' => 'Advance Receipt Voucher posted',
        ], 201);
    }

    /** Remove an entire Advance Receipt Vr + its ledger rows. */
    public function deleteReceiptVoucher(string $id, string $voucherId)
    {
        $advance = $this->orgQuery()->findOrFail($id);
        $voucher = AdvanceReceiptVoucher::query()
            ->where('advance_payment_id', $advance->id)
            ->findOrFail($voucherId);
        $this->service->deleteReceiptVoucher($advance, $voucher);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($advance->fresh(['branch', 'lines', 'receiptVouchers.lines'])),
            'message' => 'Advance Receipt Voucher removed',
        ]);
    }

    public function template(): StreamedResponse
    {
        return $this->streamSheet('Advance Payment Template.xlsx', [
            self::EXPORT_HEADERS,
            [
                'ဆိုင်အမှတ် (၁)', '2026-12-15', '', 'Staff Name', 'Advance for purchase',
                1000000, '2026-12-20', '', 0, '=F2-I2', 'remark', '2026-12-20', '',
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
            ->with(['branch:id,name,mtl_shop_no', 'receiptVouchers'])
            ->orderByDesc('advance_date')
            ->get();
        foreach ($rows as $r) {
            $head = [
                $r->branch?->mtl_shop_no ?? $r->branch?->name,
                optional($r->advance_date)?->format('Y-m-d'),
                $r->advance_vr,
                $r->name,
                $r->descriptions,
                (float) $r->advance_amount,
            ];
            $tail = [
                $r->remark,
                $r->due_date?->format('Y-m-d')
                    .($r->overdue_days > 0 ? " (overdue {$r->overdue_days} days)" : ''),
                $r->fine_amount,
            ];
            if ($r->receiptVouchers->isEmpty()) {
                $data[] = [...$head, null, null, 0, (float) $r->balance, ...$tail];
                continue;
            }
            // One line per settlement — each keeps its Claim Date /
            // Receipt Vr / Amount, with the running Balance after it.
            $collected = 0.0;
            foreach ($r->receiptVouchers as $v) {
                $collected += (float) $v->total_amount;
                $data[] = [
                    ...$head,
                    optional($v->receipt_date)?->format('Y-m-d'),
                    $v->receipt_vr,
                    (float) $v->total_amount,
                    round((float) $r->advance_amount - $collected, 2),
                    ...$tail,
                ];
            }
        }

        return $this->streamSheet("Advance Payment.{$format}", $data, $format);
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
            $advanceVr = trim((string) ($row[2] ?? ''));

            if ($i === 0 && (strcasecmp($first, 'Branch') === 0
                || strcasecmp($advanceVr, 'Advance Payment Vr') === 0)) {
                continue;
            }
            $amount = (float) ($this->numOf($row[5]) ?? 0);
            if ($amount <= 0) {
                $skipped++;
                continue;
            }

            $branchRef = trim($first);
            $branchId = null;
            if ($branchRef !== '') {
                $branchId = \App\Modules\Core\Models\Branch::query()
                    ->where('organization_id', $orgId)
                    ->where(fn ($q) => $q->where('mtl_shop_no', $branchRef)->orWhere('name', $branchRef))
                    ->value('id');
            }

            DB::transaction(function () use ($orgId, $branchId, $advanceVr, $row, $amount, $request, &$imported) {
                $advanceDate = $this->dateOf($row[1] ?? null) ?? now()->toDateString();
                $advance = AdvancePayment::create([
                    'organization_id' => $orgId,
                    'book_target' => 'cash_book',
                    'branch_id' => $branchId,
                    'advance_date' => $advanceDate,
                    'advance_vr' => $advanceVr !== '' ? $advanceVr
                        : $this->service->nextVr($orgId, 'EXP', 'cash_book', $branchId, $advanceDate),
                    'name' => $this->strOf($row[3], 160),
                    'descriptions' => $this->strOf($row[4], 500),
                    'advance_amount' => $amount,
                    'due_date' => $this->dateOf($row[11] ?? null)
                        ?? AdvancePayment::defaultDueDate($advanceDate),
                    'fine_override' => $this->numOf($row[12]),
                    'remark' => $this->strOf($row[10], 500),
                    'status' => 'open',
                    'created_by' => $request->user()?->id,
                ]);
                $advance->lines()->create([
                    'line_no' => 1,
                    'descriptions' => $this->strOf($row[4], 500),
                    'amount' => $amount,
                    'coa_id' => '1609',
                    'coa_name' => 'Advance Payment',
                    'paid_type' => 'Cash',
                ]);
                $this->service->syncPaymentLedger($advance->fresh('lines'));
                $imported++;
            });
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported, 'skipped' => $skipped],
            'message' => "Imported {$imported} advance(s)".($skipped ? ", skipped {$skipped}" : ''),
        ]);
    }

    /* ------------------------------ internals ------------------------------ */

    private function filtered(Request $request): Builder
    {
        $query = $this->orgQuery();

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('advance_vr', 'like', "%{$search}%")
                    ->orWhere('name', 'like', "%{$search}%")
                    ->orWhere('descriptions', 'like', "%{$search}%")
                    ->orWhere('receipt_vr', 'like', "%{$search}%")
                    ->orWhereHas('receiptVouchers', fn (Builder $v) => $v
                        ->where('receipt_vr', 'like', "%{$search}%"));
            });
        }
        if ($request->filled('book_target')) {
            $query->where('book_target', $request->query('book_target'));
        }
        if (! StaffStockBranch::applyLockedBranch($request, $query) && $request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('status') && $request->query('status') !== 'all') {
            $status = $request->query('status');
            if ($status === 'unsettled') {
                // Open + Partial + Overdue — anything with balance left.
                $query->whereColumn('receipt_amount', '<', 'advance_amount');
            } elseif ($status === 'overdue') {
                $query->where('status', '!=', 'settled')
                    ->whereNotNull('due_date')
                    ->whereDate('due_date', '<', now()->toDateString());
            } else {
                $query->where('status', $status);
            }
        }
        if ($request->filled('date_from')) {
            $query->whereDate('advance_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('advance_date', '<=', $request->query('date_to'));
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
            'advance_date' => ['required', 'date'],
            'advance_vr' => [
                'nullable', 'string', 'max:60',
                Rule::unique('fa_sr_advance_payments', 'advance_vr')
                    ->where('organization_id', $orgId)
                    ->whereNull('deleted_at')
                    ->ignore($ignoreId),
            ],
            'name' => ['required', 'string', 'max:160'],
            'descriptions' => ['nullable', 'string', 'max:500'],
            'remark' => ['nullable', 'string', 'max:500'],
            'due_date' => ['nullable', 'date'],
            'fine_override' => ['nullable', 'numeric', 'min:0'],
            'cashier_name' => ['nullable', 'string', 'max:160'],
            'account_by' => ['nullable', 'string', 'max:160'],
            'approving_authority' => ['nullable', 'string', 'max:160'],
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.descriptions' => ['nullable', 'string', 'max:500'],
            'lines.*.amount' => ['required', 'numeric', 'gt:0'],
            'lines.*.coa_id' => ['nullable', 'string', 'max:40', 'not_in:—'],
            'lines.*.coa_name' => ['nullable', 'string', 'max:160'],
            'lines.*.paid_type' => ['required', 'string', Rule::in(['Cash', 'Bank'])],
            'lines.*.bank_code' => ['nullable', 'string', 'max:60', 'not_in:—'],
            'lines.*.bank_name' => ['nullable', 'string', 'max:160', 'not_in:—'],
            'lines.*.holder_name' => ['nullable', 'string', 'max:160', 'not_in:—'],
            'lines.*.bank_account' => ['nullable', 'string', 'max:120', 'not_in:—'],
            'lines.*.remark' => ['nullable', 'string', 'max:500'],
        ]);
        StaffStockBranch::forceValidatedBranch($request, $data);

        return $data;
    }

    private function validateBankLines(array $lines): void
    {
        $errors = [];
        foreach ($lines as $i => $line) {
            if (($line['paid_type'] ?? '') !== 'Bank') {
                continue;
            }
            foreach (['bank_code', 'bank_name', 'holder_name', 'bank_account'] as $f) {
                if (trim((string) ($line[$f] ?? '')) === '') {
                    $errors["lines.{$i}.{$f}"] =
                        'Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank.';
                }
            }
        }
        if ($errors) {
            throw ValidationException::withMessages($errors);
        }
    }

    private function replaceLines(AdvancePayment $advance, array $lines): void
    {
        $advance->lines()->delete();
        $lineNo = 0;
        foreach ($lines as $line) {
            $advance->lines()->create([
                'line_no' => ++$lineNo,
                'descriptions' => $line['descriptions'] ?? null,
                'amount' => (float) ($line['amount'] ?? 0),
                'coa_id' => $line['coa_id'] ?? '1609',
                'coa_name' => $line['coa_name'] ?? 'Advance Payment',
                'paid_type' => $line['paid_type'],
                'bank_code' => $line['paid_type'] === 'Bank' ? ($line['bank_code'] ?? null) : null,
                'bank_name' => $line['paid_type'] === 'Bank' ? ($line['bank_name'] ?? null) : null,
                'holder_name' => $line['paid_type'] === 'Bank' ? ($line['holder_name'] ?? null) : null,
                'bank_account' => $line['paid_type'] === 'Bank' ? ($line['bank_account'] ?? null) : null,
                'remark' => $line['remark'] ?? null,
            ]);
        }
    }

    private function serialize(AdvancePayment $r, bool $withDetail = false): array
    {
        $data = [
            ...$r->toArray(),
            'branch_name' => $r->branch?->mtl_shop_no ?? $r->branch?->name,
        ];
        if ($r->relationLoaded('receiptVouchers')) {
            // Grouped settlement vouchers — mirror of AR's receipt_vouchers.
            $data['settlement_vouchers'] = $r->receiptVouchers
                ->map(function (AdvanceReceiptVoucher $v) {
                    $ls = $v->lines->values();

                    return [
                        'id' => $v->id,
                        'receipt_vr' => $v->receipt_vr,
                        'receipt_date' => optional($v->receipt_date)?->format('Y-m-d'),
                        'amount' => (float) $v->total_amount,
                        'method_summary' => $ls
                            ->map(fn ($p) => $p->paid_type === 'Bank'
                                ? 'Bank'.($p->bank_name ? ' · '.$p->bank_name : '')
                                    .' ('.number_format((float) $p->amount).')'
                                : 'Cash ('.number_format((float) $p->amount).')')
                            ->implode(' + '),
                        'lines' => $ls
                            ->map(fn ($p) => [
                                'id' => $p->id,
                                'descriptions' => $p->descriptions,
                                'reference' => $p->reference,
                                'amount' => (float) $p->amount,
                                'coa_id' => $p->coa_id,
                                'coa_name' => $p->coa_name,
                                'paid_type' => $p->paid_type,
                                'bank_code' => $p->bank_code,
                                'bank_name' => $p->bank_name,
                                'holder_name' => $p->holder_name,
                                'bank_account' => $p->bank_account,
                                'remark' => $p->remark,
                            ])
                            ->values(),
                    ];
                })
                ->values();
        }
        if ($r->relationLoaded('lines')) {
            $data['lines'] = $r->lines->map(fn ($l) => [
                'id' => $l->id,
                'line_no' => $l->line_no,
                'descriptions' => $l->descriptions,
                'amount' => (float) $l->amount,
                'coa_id' => $l->coa_id,
                'coa_name' => $l->coa_name,
                'paid_type' => $l->paid_type,
                'bank_code' => $l->bank_code,
                'bank_name' => $l->bank_name,
                'holder_name' => $l->holder_name,
                'bank_account' => $l->bank_account,
                'remark' => $l->remark,
            ])->values();
        }

        return $data;
    }

    /** Shared filtered query for the Advance Receipt section + export. */
    private function receiptVoucherQuery(Request $request): Builder
    {
        $query = AdvanceReceiptVoucher::query()
            ->where('organization_id', $this->context->organizationId())
            ->with(['lines', 'advance.branch:id,name,mtl_shop_no']);

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('receipt_vr', 'like', "%{$search}%")
                    ->orWhere('name', 'like', "%{$search}%")
                    ->orWhereHas('lines', fn ($l) => $l
                        ->where('descriptions', 'like', "%{$search}%")
                        ->orWhere('reference', 'like', "%{$search}%"))
                    ->orWhereHas('advance', fn ($a) => $a
                        ->where('advance_vr', 'like', "%{$search}%")
                        ->orWhere('name', 'like', "%{$search}%"));
            });
        }
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $query->whereHas('advance', fn ($a) => $a->where('branch_id', $locked));
        } elseif ($request->filled('branch_id')) {
            $query->whereHas('advance', fn ($a) => $a->where('branch_id', $request->query('branch_id')));
        }
        if ($request->filled('book_target')) {
            $query->whereHas('advance', fn ($a) => $a->where('book_target', $request->query('book_target')));
        }
        if ($request->filled('paid_type')) {
            $query->whereHas('lines', fn ($l) => $l->where('paid_type', $request->query('paid_type')));
        }
        if ($request->filled('date_from')) {
            $query->whereDate('receipt_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('receipt_date', '<=', $request->query('date_to'));
        }

        return $query
            ->orderByDesc('receipt_date')
            ->orderByDesc('created_at');
    }

    /** One flat Advance Receipt row for the stacked section table. */
    private function serializeReceiptVoucher(AdvanceReceiptVoucher $v): array
    {
        $a = $v->advance;
        $ls = $v->lines->values();

        return [
            'id' => $v->id,
            'advance_payment_id' => $v->advance_payment_id,
            'receipt_vr' => $v->receipt_vr,
            'receipt_date' => optional($v->receipt_date)?->format('Y-m-d'),
            'branch_name' => $a?->branch?->mtl_shop_no ?? $a?->branch?->name,
            'book_type' => $a?->book_type,
            'name' => $v->name ?? $a?->name,
            'reference' => $a?->advance_vr,
            'descriptions' => $ls->map(fn ($l) => $l->descriptions)->filter()->implode(' · '),
            'paid_type' => $ls->pluck('paid_type')->unique()->implode(' + '),
            'amount' => (float) $v->total_amount,
            'method_summary' => $ls
                ->map(fn ($p) => $p->paid_type === 'Bank'
                    ? 'Bank'.($p->bank_name ? ' · '.$p->bank_name : '')
                        .' ('.number_format((float) $p->amount).')'
                    : 'Cash ('.number_format((float) $p->amount).')')
                ->implode(' + '),
            'lines' => $ls->map(fn ($p) => [
                'id' => $p->id,
                'descriptions' => $p->descriptions,
                'reference' => $p->reference,
                'amount' => (float) $p->amount,
                'coa_id' => $p->coa_id,
                'coa_name' => $p->coa_name,
                'paid_type' => $p->paid_type,
                'bank_code' => $p->bank_code,
                'bank_name' => $p->bank_name,
                'holder_name' => $p->holder_name,
                'bank_account' => $p->bank_account,
                'remark' => $p->remark,
            ])->values(),
            // Minimal parent context for the View drawer + voucher printer.
            'advance' => $a ? [
                'id' => $a->id,
                'advance_vr' => $a->advance_vr,
                'advance_date' => optional($a->advance_date)?->format('Y-m-d'),
                'advance_amount' => (float) $a->advance_amount,
                'name' => $a->name,
                'branch_name' => $a->branch?->mtl_shop_no ?? $a->branch?->name,
                'book_type' => $a->book_type,
                'book_target' => $a->book_target,
                'cashier_name' => $a->cashier_name,
                'account_by' => $a->account_by,
                'approving_authority' => $a->approving_authority,
            ] : null,
        ];
    }

    private function orgQuery(): Builder
    {
        return AdvancePayment::query()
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
