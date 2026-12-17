<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Support\StaffEditWindow;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Modules\FaSr\Support\VoucherService;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Receipt Voucher / Payment Voucher — one controller serving both
 * resources; the voucher type is inferred from the route prefix
 * (`receipt-vouchers` | `payment-vouchers`). Mirrors the Receipt Vr /
 * Payment Vr sheets in Voucher123_1.xlsx and posts each line item into
 * the Cash Book / Director Office Book ledger inside a transaction.
 */
class VoucherController extends Controller
{
    private const IMPORT_HEADERS = [
        'Book Type', 'Branch', 'Voucher Date', 'Party Name',
        'Descriptions', 'Product Code / Reference', 'Amount',
        'Account ID', 'Account Name', 'Paid Type',
        'Bank Code', 'Bank Name', 'Holder Name', 'Bank Account',
        'Remark', 'Cashier', 'Account By', 'Approving / Authority',
    ];

    public function __construct(
        private OrganizationContext $context,
        private VoucherService $service,
    ) {}

    private function typeOf(Request $request): string
    {
        return str_contains($request->route()->getPrefix() ?? $request->path(), 'payment-vouchers')
            ? 'payment' : 'receipt';
    }

    private function modelClass(Request $request): string
    {
        return $this->service->modelFor($this->typeOf($request).'_voucher');
    }

    private function amountHeader(Request $request): string
    {
        return $this->typeOf($request) === 'payment' ? 'Payment Amount' : 'Receipt Amount';
    }

    public function index(Request $request)
    {
        $rows = $this->filtered($request)
            ->with(['branch:id,name,mtl_shop_no', 'items'])
            ->orderByDesc('voucher_date')
            ->orderByDesc('created_at')
            ->get();

        $cash = 0.0;
        $bank = 0.0;
        foreach ($rows as $v) {
            foreach ($v->items as $item) {
                if ($item->paid_type === 'Bank') {
                    $bank += (float) $item->amount;
                } else {
                    $cash += (float) $item->amount;
                }
            }
        }

        return response()->json([
            'success' => true,
            'data' => $rows->map(fn ($v) => $this->serialize($v))->values(),
            'summary' => [
                'total_vouchers' => $rows->count(),
                'grand_total' => (float) $rows->sum('grand_total_amount'),
                'cash_amount' => round($cash, 2),
                'bank_amount' => round($bank, 2),
            ],
        ]);
    }

    public function show(Request $request, string $id)
    {
        $voucher = $this->orgQuery($request)
            ->with(['branch:id,name,mtl_shop_no', 'items'])
            ->findOrFail($id);
        StaffStockBranch::abortUnlessBranchAllowed($request, $voucher->branch_id);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($voucher, true),
        ]);
    }

    public function store(Request $request)
    {
        $validated = $this->validated($request);
        $orgId = $this->context->organizationId();
        $type = $this->typeOf($request);
        $model = $this->modelClass($request);

        $voucher = DB::transaction(function () use ($validated, $orgId, $type, $model, $request) {
            $voucher = $model::create([
                'organization_id' => $orgId,
                'voucher_no' => $this->service->nextVoucherNo(
                    $orgId, $type.'_voucher', $validated['book_target'],
                    $validated['branch_id'] ?? null, $validated['voucher_date'],
                ),
                'book_target' => $validated['book_target'],
                'branch_id' => $validated['branch_id'] ?? null,
                'voucher_date' => $validated['voucher_date'],
                'party_name' => $validated['party_name'] ?? null,
                'grand_total_amount' => 0,
                'cashier_name' => $validated['cashier_name'] ?? null,
                'account_by' => $validated['account_by'] ?? null,
                'approving_authority' => $validated['approving_authority'] ?? null,
                'created_by' => $request->user()?->id,
            ]);

            $this->replaceItems($voucher, $validated['items']);
            $this->service->syncLedger($voucher->refresh());

            return $voucher;
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize($voucher->load(['branch', 'items']), true),
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $voucher = $this->orgQuery($request)->findOrFail($id);
        $locked = StaffStockBranch::lockedId($request);
        if ($locked && (string) ($voucher->branch_id ?? '') !== $locked) {
            abort(403, 'You can only edit vouchers for your assigned branch.');
        }
        StaffEditWindow::assertEditable($request, $voucher->created_at);
        $validated = $this->validated($request, true);
        $type = $this->typeOf($request);

        DB::transaction(function () use ($voucher, $validated, $type, $request) {
            // Auto-generated numbers embed prefix + branch + date —
            // renumber when any of them change (ဆိုင်အမှတ်-၁ → S1, -၂ → S2).
            $bookChanged = $voucher->book_target !== $validated['book_target']
                || ($voucher->branch_id ?? null) !== ($validated['branch_id'] ?? null)
                || $voucher->voucher_date?->format('Y-m-d') !== $validated['voucher_date'];

            $voucher->update([
                'book_target' => $validated['book_target'],
                'branch_id' => $validated['branch_id'] ?? null,
                'voucher_date' => $validated['voucher_date'],
                'party_name' => $validated['party_name'] ?? null,
                'cashier_name' => $validated['cashier_name'] ?? null,
                'account_by' => $validated['account_by'] ?? null,
                'approving_authority' => $validated['approving_authority'] ?? null,
            ]);

            // Book change → re-prefix the voucher number so RVC↔RVD etc.
            if ($bookChanged) {
                $voucher->update(['voucher_no' => $this->service->nextVoucherNo(
                    $voucher->organization_id, $type.'_voucher',
                    $validated['book_target'], $validated['branch_id'] ?? null,
                    $validated['voucher_date'],
                )]);
            }

            $this->replaceItems($voucher, $validated['items']);
            $this->service->syncLedger($voucher->refresh());
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize($voucher->refresh()->load(['branch', 'items']), true),
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $voucher = $this->orgQuery($request)->findOrFail($id);
        DB::transaction(function () use ($voucher) {
            $this->service->unsyncLedger($voucher);
            $voucher->delete();
        });

        return response()->json(['success' => true]);
    }

    public function bulkDestroy(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1'],
            'ids.*' => ['string'],
        ]);

        $vouchers = $this->orgQuery($request)
            ->whereIn('id', $validated['ids'])
            ->get();

        DB::transaction(function () use ($vouchers) {
            foreach ($vouchers as $voucher) {
                $this->service->unsyncLedger($voucher);
                $voucher->delete();
            }
        });

        return response()->json([
            'success' => true,
            'data' => ['deleted' => $vouchers->count()],
        ]);
    }

    public function template(Request $request): StreamedResponse
    {
        $title = $this->typeOf($request) === 'payment' ? 'Payment Voucher' : 'Receipt Voucher';

        return $this->streamSheet("{$title} Template.xlsx", [
            self::IMPORT_HEADERS,
            [
                'Cash Book', 'S1', '2026-12-01', 'Customer Name',
                'Sample receipt line', 'REF-001',
                500000, 'MS-001', 'Miscellaneous Income', 'Cash',
                '', '', '', '',
                'Sample remark', 'Cashier Name', 'Account By', 'Approver',
            ],
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }
        $title = $this->typeOf($request) === 'payment' ? 'Payment Voucher' : 'Receipt Voucher';

        $headers = array_merge(
            ['Voucher No'],
            array_slice(self::IMPORT_HEADERS, 0, 4),
            ['No'],
            array_slice(self::IMPORT_HEADERS, 4, 3),
            array_slice(self::IMPORT_HEADERS, 7),
        );
        $data = [$headers];

        $rows = $this->filtered($request)
            ->with(['branch:id,name,mtl_shop_no', 'items'])
            ->orderByDesc('voucher_date')
            ->get();

        foreach ($rows as $v) {
            foreach ($v->items as $item) {
                $data[] = [
                    $v->voucher_no,
                    $v->book_type,
                    $v->branch?->mtl_shop_no ?? $v->branch?->name,
                    optional($v->voucher_date)?->format('Y-m-d'),
                    $v->party_name,
                    $item->line_no,
                    $item->descriptions,
                    $item->reference_code,
                    (float) $item->amount,
                    $item->coa_id,
                    $item->coa_name,
                    $item->paid_type,
                    $item->bank_code,
                    $item->bank_name,
                    $item->holder_name,
                    $item->bank_account,
                    $item->remark,
                    $v->cashier_name,
                    $v->account_by,
                    $v->approving_authority,
                ];
            }
        }

        return $this->streamSheet("{$title}.{$format}", $data, $format);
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
        $type = $this->typeOf($request);
        $model = $this->modelClass($request);
        $imported = 0;
        $skipped = 0;
        $errors = [];

        // Group rows by identical header tuple → one voucher per group,
        // each row one line item.
        $groups = [];
        foreach ($rows as $i => $row) {
            $first = trim((string) ($row[0] ?? ''));
            if ($i === 0 && (strcasecmp($first, 'Book Type') === 0
                || strcasecmp($first, 'Voucher No') === 0)) {
                continue;
            }
            $amount = (float) $this->numOf($row[6] ?? null);
            if ($amount <= 0) {
                $skipped++;
                continue;
            }

            $key = implode('|', [
                strtolower($first),
                trim((string) ($row[1] ?? '')),
                (string) $this->dateOf($row[2] ?? null),
                trim((string) ($row[3] ?? '')),
            ]);
            $groups[$key][] = $row;
        }

        foreach ($groups as $key => $groupRows) {
            $head = $groupRows[0];
            $bookTarget = str_contains(strtolower(trim((string) ($head[0] ?? ''))), 'director')
                ? 'director_office_book' : 'cash_book';
            $voucherDate = $this->dateOf($head[2] ?? null) ?? now()->toDateString();

            $branchId = null;
            $branchRef = trim((string) ($head[1] ?? ''));
            if ($branchRef !== '') {
                $branchId = \App\Modules\Core\Models\Branch::query()
                    ->where('organization_id', $orgId)
                    ->where(fn ($q) => $q->where('mtl_shop_no', $branchRef)->orWhere('name', $branchRef))
                    ->value('id');
            }

            $items = [];
            foreach ($groupRows as $row) {
                $items[] = [
                    'descriptions' => $this->strOf($row[4] ?? null, 500),
                    'reference_code' => $this->strOf($row[5] ?? null, 120),
                    'amount' => (float) $this->numOf($row[6] ?? null),
                    'coa_id' => $this->strOf($row[7] ?? null, 40),
                    'coa_name' => $this->strOf($row[8] ?? null, 160),
                    'paid_type' => ucfirst(strtolower(trim((string) ($row[9] ?? 'Cash')))) === 'Bank'
                        ? 'Bank' : 'Cash',
                    'bank_code' => $this->strOf($row[10] ?? null, 60),
                    'bank_name' => $this->strOf($row[11] ?? null, 160),
                    'holder_name' => $this->strOf($row[12] ?? null, 160),
                    'bank_account' => $this->strOf($row[13] ?? null, 120),
                    'remark' => $this->strOf($row[14] ?? null, 1000),
                ];
            }

            try {
                DB::transaction(function () use (
                    $model, $orgId, $type, $bookTarget, $branchId, $voucherDate,
                    $head, $items, $request, &$imported
                ) {
                    $voucher = $model::create([
                        'organization_id' => $orgId,
                        'voucher_no' => $this->service->nextVoucherNo(
                            $orgId, $type.'_voucher', $bookTarget, $branchId, $voucherDate,
                        ),
                        'book_target' => $bookTarget,
                        'branch_id' => $branchId,
                        'voucher_date' => $voucherDate,
                        'party_name' => $this->strOf($head[3] ?? null, 160),
                        'grand_total_amount' => 0,
                        'cashier_name' => $this->strOf($head[15] ?? null, 160),
                        'account_by' => $this->strOf($head[16] ?? null, 160),
                        'approving_authority' => $this->strOf($head[17] ?? null, 160),
                        'created_by' => $request->user()?->id,
                    ]);
                    $this->replaceItems($voucher, $items);
                    $this->service->syncLedger($voucher->refresh());
                    $imported++;
                });
            } catch (\Throwable $e) {
                $errors[] = $e->getMessage();
                $skipped += count($groupRows);
            }
        }

        return response()->json([
            'success' => true,
            'data' => [
                'imported' => $imported,
                'skipped' => $skipped,
                'errors' => array_slice($errors, 0, 10),
            ],
            'message' => "Imported {$imported} voucher(s)".($skipped ? ", skipped {$skipped} row(s)" : ''),
        ]);
    }

    // ------------------------------------------------------------- helpers

    private function filtered(Request $request): Builder
    {
        $query = $this->orgQuery($request);

        if ($book = $request->query('book_target')) {
            $query->where('book_target', $book);
        }
        if (! StaffStockBranch::applyLockedBranch($request, $query) && ($branch = $request->query('branch_id'))) {
            $query->where('branch_id', $branch);
        }
        if ($paidType = $request->query('paid_type')) {
            $query->whereHas('items', fn ($q) => $q->where('paid_type', $paidType));
        }
        if ($from = $request->query('date_from')) {
            $query->whereDate('voucher_date', '>=', $from);
        }
        if ($to = $request->query('date_to')) {
            $query->whereDate('voucher_date', '<=', $to);
        }
        if ($search = trim((string) $request->query('search', ''))) {
            $query->where(function (Builder $q) use ($search) {
                $q->where('voucher_no', 'ilike', "%{$search}%")
                    ->orWhere('party_name', 'ilike', "%{$search}%")
                    ->orWhereHas('items', function ($iq) use ($search) {
                        $iq->where('descriptions', 'ilike', "%{$search}%")
                            ->orWhere('reference_code', 'ilike', "%{$search}%");
                    });
            });
        }

        return $query;
    }

    private function orgQuery(Request $request): Builder
    {
        $model = $this->modelClass($request);

        return $model::query()
            ->where('organization_id', $this->context->organizationId());
    }

    private function validated(Request $request, bool $updating = false): array
    {
        $validated = $request->validate([
            'book_type' => ['required', 'string', Rule::in(array_merge(
                array_keys(\App\Modules\FaSr\Models\LedgerEntry::BOOK_LABELS),
                array_values(\App\Modules\FaSr\Models\LedgerEntry::BOOK_LABELS),
            ))],
            'branch_id' => ['required', 'uuid'],
            'voucher_date' => ['required', 'date'],
            'party_name' => ['required', 'string', 'max:160'],
            'cashier_name' => ['nullable', 'string', 'max:160'],
            'account_by' => ['nullable', 'string', 'max:160'],
            'approving_authority' => ['nullable', 'string', 'max:160'],
            'items' => ['required', 'array', 'min:1'],
            'items.*.descriptions' => ['nullable', 'string', 'max:500'],
            'items.*.reference_code' => ['nullable', 'string', 'max:120'],
            'items.*.amount' => ['required', 'numeric', 'gt:0'],
            'items.*.coa_id' => ['required', 'string', 'max:40', 'not_in:—'],
            'items.*.coa_name' => ['nullable', 'string', 'max:160'],
            'items.*.paid_type' => ['required', 'string', Rule::in(['Cash', 'Bank'])],
            'items.*.bank_code' => ['required_if:items.*.paid_type,Bank', 'nullable', 'string', 'max:60', 'not_in:—'],
            'items.*.bank_name' => ['required_if:items.*.paid_type,Bank', 'nullable', 'string', 'max:160', 'not_in:—'],
            'items.*.holder_name' => ['required_if:items.*.paid_type,Bank', 'nullable', 'string', 'max:160', 'not_in:—'],
            'items.*.bank_account' => ['required_if:items.*.paid_type,Bank', 'nullable', 'string', 'max:120', 'not_in:—'],
            'items.*.remark' => ['nullable', 'string', 'max:1000'],
        ]);

        $map = ['Cash Book' => 'cash_book', 'Director Office Book' => 'director_office_book'];
        $validated['book_target'] = $map[$validated['book_type']]
            ?? $validated['book_type'];

        // Staff may only create/edit receipt & payment vouchers at their shop.
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $validated['branch_id'] = $locked;
        }

        return $validated;
    }

    private function replaceItems($voucher, array $items): void
    {
        $voucher->items()->delete();
        $total = 0.0;
        $fk = $voucher instanceof \App\Modules\FaSr\Models\PaymentVoucher
            ? 'payment_voucher_id' : 'receipt_voucher_id';
        $itemClass = get_class($voucher->items()->getModel());

        foreach (array_values($items) as $i => $item) {
            $amount = round((float) ($item['amount'] ?? 0), 2);
            $total += $amount;
            $isBank = ($item['paid_type'] ?? 'Cash') === 'Bank';
            $itemClass::create([
                $fk => $voucher->id,
                'line_no' => $i + 1,
                'descriptions' => $item['descriptions'] ?? null,
                'reference_code' => $item['reference_code'] ?? null,
                'amount' => $amount,
                'coa_id' => $item['coa_id'] ?? null,
                'coa_name' => $item['coa_name'] ?? null,
                'paid_type' => $item['paid_type'] ?? 'Cash',
                'bank_code' => $isBank ? ($item['bank_code'] ?? null) : null,
                'bank_name' => $isBank ? ($item['bank_name'] ?? null) : null,
                'holder_name' => $isBank ? ($item['holder_name'] ?? null) : null,
                'bank_account' => $isBank ? ($item['bank_account'] ?? null) : null,
                'remark' => $item['remark'] ?? null,
            ]);
        }

        $voucher->update(['grand_total_amount' => round($total, 2)]);
    }

    private function serialize($v, bool $withItems = false): array
    {
        $paidTypes = $v->relationLoaded('items')
            ? $v->items->pluck('paid_type')->filter()->unique()->values()->all()
            : [];

        $row = [
            'id' => $v->id,
            'voucher_no' => $v->voucher_no,
            'book_type' => $v->book_type,
            'book_target' => $v->book_target,
            'branch_id' => $v->branch_id,
            'branch_label' => $v->branch?->mtl_shop_no ?? $v->branch?->name,
            'voucher_date' => optional($v->voucher_date)?->format('Y-m-d'),
            'party_name' => $v->party_name,
            'grand_total_amount' => (float) $v->grand_total_amount,
            'paid_types' => $paidTypes,
            'paid_type' => count($paidTypes) === 1 ? $paidTypes[0]
                : (in_array('Bank', $paidTypes, true) ? 'Mixed' : ($paidTypes[0] ?? 'Cash')),
            'cash_amount' => $v->relationLoaded('items')
                ? (float) $v->items->where('paid_type', 'Cash')->sum('amount')
                : 0,
            'bank_amount' => $v->relationLoaded('items')
                ? (float) $v->items->where('paid_type', 'Bank')->sum('amount')
                : 0,
            'descriptions' => $v->relationLoaded('items')
                ? $v->items->pluck('descriptions')->filter()->unique()->implode(', ')
                : null,
            'cashier_name' => $v->cashier_name,
            'account_by' => $v->account_by,
            'approving_authority' => $v->approving_authority,
            'created_at' => optional($v->created_at)?->toIso8601String(),
        ];

        if ($withItems) {
            $row['items'] = $v->items->map(fn ($item) => [
                'id' => $item->id,
                'line_no' => $item->line_no,
                'descriptions' => $item->descriptions,
                'reference_code' => $item->reference_code,
                'amount' => (float) $item->amount,
                'coa_id' => $item->coa_id,
                'coa_name' => $item->coa_name,
                'paid_type' => $item->paid_type,
                'bank_code' => $item->bank_code,
                'bank_name' => $item->bank_name,
                'holder_name' => $item->holder_name,
                'bank_account' => $item->bank_account,
                'remark' => $item->remark,
            ])->values();
        }

        return $row;
    }

    private function numOf($value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (is_numeric($value)) {
            return (float) $value;
        }
        $clean = preg_replace('/[^\d.\-]/', '', (string) $value);

        return $clean === '' || ! is_numeric($clean) ? null : (float) $clean;
    }

    private function strOf($value, int $max): ?string
    {
        $s = trim((string) ($value ?? ''));

        return $s === '' ? null : mb_substr($s, 0, $max);
    }

    private function dateOf($value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }
        try {
            if (is_numeric($value)) {
                return \PhpOffice\PhpSpreadsheet\Shared\Date::excelToDateTimeObject($value)
                    ->format('Y-m-d');
            }

            return \Carbon\Carbon::parse((string) $value)->format('Y-m-d');
        } catch (\Throwable) {
            return null;
        }
    }

    private function streamSheet(string $filename, array $rows, string $format = 'xlsx'): StreamedResponse
    {
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $row) {
            foreach ($row as $c => $value) {
                $sheet->setCellValueExplicit(
                    [$c + 1, $r + 1],
                    $value,
                    is_numeric($value) && ! is_string($value)
                        ? \PhpOffice\PhpSpreadsheet\Cell\DataType::TYPE_NUMERIC
                        : \PhpOffice\PhpSpreadsheet\Cell\DataType::TYPE_STRING,
                );
            }
        }

        $writer = $format === 'csv' ? new CsvWriter($book) : new XlsxWriter($book);
        $mime = $format === 'csv'
            ? 'text/csv'
            : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

        return response()->streamDownload(function () use ($writer, $book) {
            $writer->save('php://output');
            $book->disconnectWorksheets();
        }, $filename, ['Content-Type' => $mime]);
    }
}
