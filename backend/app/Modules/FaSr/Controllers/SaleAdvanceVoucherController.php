<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\SaleAdvanceLine;
use App\Modules\FaSr\Models\SaleAdvanceRefund;
use App\Modules\FaSr\Models\SaleAdvanceVoucher;
use App\Modules\FaSr\Models\SalesInvoicePayment;
use App\Modules\FaSr\Support\Nrc;
use App\Modules\FaSr\Support\SaleAdvanceService;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SaleAdvanceVoucherController extends Controller
{
    public function __construct(
        private OrganizationContext $context,
        private SaleAdvanceService $advance,
    ) {}

    /** Sale Advance Detail tracker rows. */
    public function index(Request $request)
    {
        $query = $this->filtered($request)->with(['lines', 'branch:id,name,mtl_shop_no']);

        $rows = $query->orderByDesc('entry_date')->orderByDesc('created_at')->get();

        return response()->json([
            'success' => true,
            'data' => $rows->map(fn (SaleAdvanceVoucher $v) => $this->serialize($v))->values(),
            'summary' => [
                'total_vouchers' => $rows->count(),
                'total_receipt' => (float) $rows->sum('total_receipt_amount'),
                'total_used' => (float) $rows->sum('used_amount'),
                'total_refund' => (float) $rows->sum('refund_amount'),
                'total_balance' => (float) $rows->sum('balance_amount'),
            ],
        ]);
    }

    /** Open vouchers (balance > 0) for the invoice drawer's Apply Advance picker + banner. */
    public function open(Request $request)
    {
        $query = $this->orgQuery()
            ->where('balance_amount', '>', 0)
            ->with('branch:id,name,mtl_shop_no');

        if ($request->filled('search')) {
            $s = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($s) {
                $q->where('voucher_no', 'like', "%{$s}%")
                    ->orWhere('customer_name', 'like', "%{$s}%");
            });
        }

        $rows = $query->orderByDesc('entry_date')->get();

        $phone = trim((string) $request->query('phone', ''));
        $nrc = trim((string) $request->query('nrc_no', ''));
        $name = trim((string) $request->query('customer_name', ''));
        $match = $rows->first(function (SaleAdvanceVoucher $v) use ($phone, $nrc, $name) {
            if ($phone !== '' && $v->phone === $phone) return true;
            if ($nrc !== '' && $v->nrc_no !== null && $v->nrc_no === $nrc) return true;
            if ($name !== '' && $v->customer_name !== null
                && mb_strtolower($v->customer_name) === mb_strtolower($name)) return true;
            return false;
        });

        return response()->json([
            'success' => true,
            'data' => $rows->map(fn (SaleAdvanceVoucher $v) => [
                'id' => $v->id,
                'voucher_no' => $v->voucher_no,
                'coa_id' => $v->coa_id,
                'book_target' => $v->book_target,
                'jewellery_type' => $v->jewellery_type,
                'customer_name' => $v->customer_name,
                'phone' => $v->phone,
                'nrc_no' => $v->nrc_no,
                'branch_id' => $v->branch_id,
                'branch_name' => $v->branch?->mtl_shop_no ?? $v->branch?->name,
                'total_receipt_amount' => $v->total_receipt_amount,
                'used_amount' => $v->used_amount,
                'refund_amount' => $v->refund_amount,
                'balance_amount' => $v->balance_amount,
                'status' => $v->status,
            ])->values(),
            'match' => $match ? $match->only([
                'id', 'voucher_no', 'coa_id', 'book_target', 'jewellery_type',
                'customer_name',
                'total_receipt_amount', 'used_amount', 'refund_amount',
                'balance_amount', 'status',
            ]) : null,
        ]);
    }

    /** Excel/CSV export of the Sale Advance Detail rows matching the active filters. */
    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        if (! in_array($format, ['xlsx', 'csv'], true)) {
            abort(422, 'format must be xlsx or csv');
        }

        $rows = $this->filtered($request)
            ->with(['lines', 'branch:id,name,mtl_shop_no'])
            ->orderByDesc('entry_date')
            ->orderByDesc('created_at')
            ->get();

        $data = [[
            'Voucher No',
            'Category (အမျိုးအစား)',
            'Entry Date (စာရင်းသွင်း ရက်စွဲ)',
            'Branch (ဆိုင်ခွဲအမှတ်)',
            'Customer Name (ဝယ်ယူသူအမည်)',
            'NRC / ID (နိုင်ငံသားစိစစ်ရေးကဒ်အမှတ်)',
            'Phone (ဖုန်းနံမှတ်)',
            'Township (မြို့နယ်)',
            'Region (တိုင်း/ပြည်နယ်)',
            'Address (လိပ်စာ)',
            'Descriptions (အကြောင်းအရာ)',
            'Gold Price (ရွှေဈေး)',
            'COA',
            'Receipt Amount',
            'Use Date',
            'Invoice No',
            'Use Amount',
            'Refund',
            'Balance',
            'Status',
        ]];

        $totals = ['receipt' => 0.0, 'used' => 0.0, 'refund' => 0.0, 'balance' => 0.0];
        foreach ($rows as $v) {
            $totals['receipt'] += (float) $v->total_receipt_amount;
            $totals['used'] += (float) $v->used_amount;
            $totals['refund'] += (float) $v->refund_amount;
            $totals['balance'] += (float) $v->balance_amount;
            $data[] = [
                $v->voucher_no,
                ucfirst((string) $v->jewellery_type),
                optional($v->entry_date)?->format('Y-m-d'),
                $v->branch?->mtl_shop_no ?? $v->branch?->name,
                $v->customer_name,
                $v->nrc_no,
                $v->phone,
                $v->township,
                $v->region,
                $v->address,
                $v->lines->pluck('descriptions')->filter()->unique()->implode(', '),
                $v->gold_price,
                $v->coa_id,
                $v->total_receipt_amount,
                optional($v->use_date)?->format('Y-m-d'),
                $v->invoice_no,
                $v->used_amount,
                $v->refund_amount,
                $v->balance_amount,
                $v->status,
            ];
        }

        $data[] = [
            'Total', '', '', '', '', '', '', '', '', '', '', '', '',
            $totals['receipt'], '', '', $totals['used'], $totals['refund'], $totals['balance'], '',
        ];

        return $this->streamSheet("Sale Advance Vouchers.{$format}", $data, $format);
    }

    public function show(string $id)
    {
        $row = $this->orgQuery()
            ->with(['lines', 'refunds', 'branch:id,name,mtl_shop_no'])
            ->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($row, true),
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        [$validated, $lines] = $this->validatePayload($request, $orgId);

        $row = DB::transaction(function () use ($orgId, $validated, $lines, $request) {
            $voucherNo = $this->advance->nextVoucherNo(
                $orgId,
                $validated['coa_id'],
                $validated['branch_id'] ?? null,
                $validated['entry_date'],
            );

            $voucher = SaleAdvanceVoucher::create([
                ...$validated,
                'organization_id' => $orgId,
                'voucher_no' => $voucherNo,
                'total_receipt_amount' => collect($lines)->sum('receipt_amount'),
                'used_amount' => 0,
                'refund_amount' => 0,
                'created_by' => $request->user()?->id,
            ]);
            $this->replaceLines($voucher, $lines);
            $voucher->refreshTotals();
            $voucher->save();
            $this->advance->syncLedger($voucher);

            return $voucher;
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize(
                $this->orgQuery()->with(['lines', 'branch:id,name,mtl_shop_no'])->findOrFail($row->id),
                true,
            ),
            'message' => 'Sale advance voucher created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $row = $this->orgQuery()->findOrFail($id);
        [$validated, $lines] = $this->validatePayload($request, $orgId);

        DB::transaction(function () use ($row, $validated, $lines) {
            // Editing money lines is unsafe once the advance is in play.
            $touched = (float) $row->used_amount > 0 || (float) $row->refund_amount > 0;
            $newTotal = collect($lines)->sum('receipt_amount');
            if ($touched && abs($newTotal - (float) $row->total_receipt_amount) > 0.005) {
                throw ValidationException::withMessages([
                    'lines' => ['Receipt amount cannot change after the advance is used or refunded.'],
                ]);
            }

            $row->update($validated);
            $row->total_receipt_amount = $newTotal;
            $this->replaceLines($row, $lines);
            $row->refreshTotals();
            $row->save();
            $this->advance->syncLedger($row);
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize(
                $this->orgQuery()->with(['lines', 'branch:id,name,mtl_shop_no'])->findOrFail($row->id),
                true,
            ),
            'message' => 'Sale advance voucher updated',
        ]);
    }

    public function destroy(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);
        if ((float) $row->used_amount > 0 || (float) $row->refund_amount > 0) {
            throw ValidationException::withMessages([
                'voucher' => ['Cannot delete an advance that has been used or refunded.'],
            ]);
        }

        DB::transaction(function () use ($row) {
            $this->advance->unsyncLedger($row);
            $row->delete();
        });

        return response()->json(['success' => true, 'message' => 'Sale advance voucher voided']);
    }

    /** Refund Balance — posts a Payment (outflow) row into the matching book. */
    public function refund(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $voucher = $this->orgQuery()->findOrFail($id);

        $validated = $request->validate([
            'refund_date' => ['required', 'date'],
            'refund_amount' => ['required', 'numeric', 'gt:0'],
            'method' => ['required', 'string', Rule::in(['Cash', 'Bank'])],
            'bank_code' => ['nullable', 'string', 'max:60'],
            'bank_name' => ['nullable', 'string', 'max:160'],
            'holder_name' => ['nullable', 'string', 'max:160'],
            'bank_account' => ['nullable', 'string', 'max:120'],
            'remark' => ['nullable', 'string', 'max:500'],
        ]);

        DB::transaction(function () use ($voucher, $validated, $orgId, $request) {
            $voucher = SaleAdvanceVoucher::where('organization_id', $orgId)
                ->lockForUpdate()
                ->findOrFail($voucher->id);

            $amount = round((float) $validated['refund_amount'], 2);
            if ($amount > (float) $voucher->balance_amount + 0.005) {
                throw ValidationException::withMessages([
                    'refund_amount' => ['Refund amount cannot exceed the remaining balance.'],
                ]);
            }
            if (($validated['method'] ?? '') !== 'Bank') {
                foreach (['bank_code', 'bank_name', 'holder_name', 'bank_account'] as $k) {
                    $validated[$k] = null;
                }
            }

            SaleAdvanceRefund::create([
                'sale_advance_voucher_id' => $voucher->id,
                'refund_date' => $validated['refund_date'],
                'refund_amount' => $amount,
                'method' => $validated['method'],
                'bank_code' => $validated['bank_code'] ?? null,
                'bank_name' => $validated['bank_name'] ?? null,
                'holder_name' => $validated['holder_name'] ?? null,
                'bank_account' => $validated['bank_account'] ?? null,
                'remark' => $validated['remark'] ?? null,
                'created_by' => $request->user()?->id,
            ]);

            $voucher->refund_amount = round((float) $voucher->refund_amount + $amount, 2);
            $voucher->refreshTotals();
            $voucher->save();

            $this->advance->postRefundLedger($voucher, $validated, $amount);
        });

        return response()->json([
            'success' => true,
            'data' => $this->serialize(
                $this->orgQuery()->with(['lines', 'refunds', 'branch:id,name,mtl_shop_no'])->findOrFail($voucher->id),
                true,
            ),
            'message' => 'Refund posted',
        ]);
    }

    private function filtered(Request $request): Builder
    {
        $query = $this->orgQuery();

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('voucher_no', 'like', "%{$search}%")
                    ->orWhere('customer_name', 'like', "%{$search}%")
                    ->orWhere('phone', 'like', "%{$search}%")
                    ->orWhere('nrc_no', 'like', "%{$search}%");
            });
        }
        if ($request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('coa_id')) {
            $query->where('coa_id', $request->query('coa_id'));
        }
        if ($request->filled('jewellery_type')
            && in_array($request->query('jewellery_type'), SaleAdvanceVoucher::JEWELLERY_TYPES, true)) {
            $query->where('jewellery_type', $request->query('jewellery_type'));
        }
        if ($request->filled('book_target')) {
            $query->where('book_target', $request->query('book_target'));
        }
        if ($request->filled('status') && $request->query('status') !== 'all') {
            $query->where('status', $request->query('status'));
        }
        if ($request->filled('date_from')) {
            $query->whereDate('entry_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('entry_date', '<=', $request->query('date_to'));
        }

        return $query;
    }

    /** @return array{0: array<string, mixed>, 1: array<int, array<string, mixed>>} */
    private function validatePayload(Request $request, string $orgId): array
    {
        $validated = $request->validate([
            'coa_id' => ['required', 'string', Rule::in(['2003', '2037'])],
            'jewellery_type' => ['required', 'string', Rule::in(SaleAdvanceVoucher::JEWELLERY_TYPES)],
            'entry_date' => ['required', 'date'],
            'branch_id' => [
                'required', 'uuid',
                Rule::exists('branches', 'id')->where('organization_id', $orgId),
            ],
            'customer_name' => ['required', 'string', 'max:160'],
            'nrc_no' => ['nullable', 'string', 'max:120'],
            'phone' => ['nullable', 'string', 'max:40'],
            'township' => ['nullable', 'string', 'max:120'],
            'region' => ['nullable', 'string', 'max:120'],
            'address' => ['nullable', 'string', 'max:1000'],
            'gold_price' => ['nullable', 'numeric'],
            'cashier_by' => ['nullable', 'string', 'max:160'],
            'paid_by' => ['nullable', 'string', 'max:160'],
            'check_by' => ['nullable', 'string', 'max:160'],
            'account_by' => ['nullable', 'string', 'max:160'],
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.descriptions' => ['nullable', 'string', 'max:500'],
            'lines.*.gold_price' => ['nullable', 'numeric'],
            'lines.*.method' => ['nullable', 'string', Rule::in(['Cash', 'Bank'])],
            'lines.*.bank_code' => ['nullable', 'string', 'max:60'],
            'lines.*.bank_name' => ['nullable', 'string', 'max:160'],
            'lines.*.holder_name' => ['nullable', 'string', 'max:160'],
            'lines.*.bank_account' => ['nullable', 'string', 'max:120'],
            'lines.*.receipt_amount' => ['required', 'numeric', 'gt:0'],
            'lines.*.remark' => ['nullable', 'string', 'max:500'],
        ]);

        $validated['book_target'] = SaleAdvanceVoucher::bookTargetForCoa($validated['coa_id']);
        $validated['nrc_no'] = Nrc::normalizeBurmese($validated['nrc_no'] ?? null);
        foreach (['customer_name', 'phone', 'township', 'region', 'address',
            'cashier_by', 'paid_by', 'check_by', 'account_by'] as $key) {
            $v = trim((string) ($validated[$key] ?? ''));
            $validated[$key] = $v === '' ? null : $v;
        }

        $lines = collect($validated['lines'])->values()->map(function ($l, $i) {
            if (($l['method'] ?? '') !== 'Bank') {
                foreach (['bank_code', 'bank_name', 'holder_name', 'bank_account'] as $k) {
                    $l[$k] = null;
                }
            }
            return [...$l, 'line_no' => $i + 1];
        })->all();
        unset($validated['lines']);

        return [$validated, $lines];
    }

    /** @param array<int, array<string, mixed>> $lines */
    private function replaceLines(SaleAdvanceVoucher $voucher, array $lines): void
    {
        $voucher->lines()->delete();
        foreach ($lines as $line) {
            SaleAdvanceLine::create([
                ...$line,
                'sale_advance_voucher_id' => $voucher->id,
            ]);
        }
    }

    private function serialize(SaleAdvanceVoucher $v, bool $withDetail = false): array
    {
        $data = [
            ...$v->toArray(),
            'branch_name' => $v->branch?->mtl_shop_no ?? $v->branch?->name,
            'descriptions' => $v->relationLoaded('lines')
                ? $v->lines->pluck('descriptions')->filter()->unique()->implode(', ')
                : null,
        ];
        if ($withDetail) {
            $data['lines'] = $v->lines->values();
            if ($v->relationLoaded('refunds')) {
                $data['refunds'] = $v->refunds->values();
            }
            // Usage history — live sales-invoice payment lines consuming this advance.
            $data['usages'] = SalesInvoicePayment::query()
                ->where('sale_advance_voucher_id', $v->id)
                ->whereHas('invoice', fn ($q) => $q
                    ->whereNull('deleted_at')
                    ->whereNotIn('status', ['void', 'cancelled']))
                ->with(['invoice:id,invoice_no,invoice_date,customer_name,metal_type'])
                ->orderBy('created_at')
                ->get()
                ->map(fn (SalesInvoicePayment $l) => [
                    'id' => $l->id,
                    'invoice_id' => $l->invoice_id,
                    'invoice_no' => $l->invoice?->invoice_no,
                    'invoice_date' => $l->invoice?->invoice_date,
                    'customer_name' => $l->invoice?->customer_name,
                    'metal' => $l->invoice?->metal_type,
                    'amount' => (float) $l->receipt,
                ])
                ->values();
        }

        return $data;
    }

    private function orgQuery(): Builder
    {
        return SaleAdvanceVoucher::query()
            ->where('organization_id', $this->context->organizationId());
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
