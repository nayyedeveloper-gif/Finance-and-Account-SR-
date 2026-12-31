<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Models\PurchaseVoucher;
use App\Modules\FaSr\Models\PurchaseVoucherPayment;
use App\Modules\FaSr\Models\SalesInvoice;
use App\Modules\FaSr\StockTypes;
use App\Modules\FaSr\Support\Nrc;
use App\Modules\FaSr\Support\PhoneNumber;
use App\Modules\FaSr\Support\GoldWeight;
use App\Modules\FaSr\Support\PurchaseVoucherService;
use App\Modules\FaSr\Support\PurchaseModeRules;
use App\Modules\FaSr\Support\StaffEditWindow;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use App\Support\OrganizationValidationRules;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Illuminate\Support\Facades\Validator;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class PurchaseVoucherController extends Controller
{
    private const PAYMENT_FIELDS = [
        'coa_id', 'coa_name', 'paid_type', 'bank_code', 'bank_name',
        'holder_name', 'bank_account', 'receipt_amount', 'payment_amount',
        'remark', 'book_type',
    ];

    private const EXPORT_FIELDS = [
        'voucher_no' => 'ပြေစာအမှတ်',
        'voucher_date' => 'ရက်စွဲ',
        'branch_name' => 'ဆိုင်ခွဲအမှတ်',
        'purchase_mode' => 'Purchase Mode',
        'purchase_type' => 'Purchase Type',
        'customer_name' => 'ဝယ်ယူသူအမည်',
        'phone_no' => 'ဖုန်းနံမှတ်',
        'item_code' => 'Item Code',
        'total_due_voucher' => 'စုစုပေါင်းကျသင့်ငွေ',
        'net_payable_voucher' => 'အသားတင်ပေးရသည့်ငွေပမာဏ',
        'net_paid_amount' => 'Net Paid Amount',
    ];

    public function __construct(
        private OrganizationContext $context,
        private PurchaseVoucherService $service,
    ) {}

    private function orgQuery(): Builder
    {
        return PurchaseVoucher::query()
            ->where('organization_id', $this->context->organizationId());
    }

    public function index(Request $request)
    {
        $rows = $this->filtered($request)->with('branch:id,name,code,mtl_shop_no')
            ->orderByDesc('voucher_date')->orderByDesc('created_at')->get();

        return response()->json([
            'success' => true,
            'data' => $rows->map(fn (PurchaseVoucher $row) => [
                ...$row->toArray(),
                'branch_name' => $row->branch?->name,
                'branch_label' => $row->branch?->mtl_shop_no ?: $row->branch?->name,
            ])->values(),
            'summary' => [
                'total_vouchers' => $rows->count(),
                'total_due_voucher' => (float) $rows->sum('total_due_voucher'),
                'net_payable_voucher' => (float) $rows->sum('net_payable_voucher'),
                'net_paid_amount' => (float) $rows->sum('net_paid_amount'),
            ],
        ]);
    }

    public function show(string $id)
    {
        $row = $this->orgQuery()
            ->with(['payments', 'branch:id,name,code,mtl_shop_no'])
            ->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => [
                ...$row->toArray(),
                'branch_name' => $row->branch?->name,
                'branch_label' => $row->branch?->mtl_shop_no ?: $row->branch?->name,
            ],
        ]);
    }

    /** Preview of the next ပြေစာအမှတ် for the drawer's read-only field. */
    public function nextNo(Request $request)
    {
        $orgId = $this->context->organizationId();
        $branchId = $request->query('branch_id') ?: null;
        $date = $request->query('voucher_date') ?: now()->toDateString();

        return response()->json([
            'success' => true,
            'data' => ['voucher_no' => $this->service->nextVoucherNo($orgId, $branchId, $date)],
        ]);
    }

    /**
     * Sale invoice auto-fill for Return mode — find a sales invoice by its
     * number (matching the active metal) and return customer + item + sale
     * information the sheet pre-fills from.
     */
    public function lookupInvoice(Request $request, string $invoiceNo)
    {
        $no = trim(urldecode($invoiceNo));
        if ($no === '') {
            return response()->json(['success' => true, 'data' => null]);
        }
        $cfg = StockTypes::jewellery((string) $request->query('metal', 'diamond'));
        if (! $cfg) {
            $metal = (string) $request->query('metal', 'diamond');

            return response()->json([
                'success' => true,
                'data' => null,
                'message' => "Unknown metal type: {$metal}",
            ]);
        }
        $metal = $cfg['key'];

        $row = SalesInvoice::query()
            ->where('organization_id', $this->context->organizationId())
            ->where('invoice_no', $no)
            ->where('metal_type', $metal)
            ->whereNull('deleted_at')
            ->orderByDesc('invoice_date')
            ->first();

        if (! $row) {
            return response()->json([
                'success' => true,
                'data' => null,
                'message' => "Sale invoice {$no} not found",
            ]);
        }

        $exactGold = in_array($metal, ['gold-ac', 'gold-nk'], true);
        $itemGram = $exactGold
            ? GoldWeight::gramOf(
                $row->item_kyat !== null ? (float) $row->item_kyat : null,
                $row->item_pe !== null ? (float) $row->item_pe : null,
                $row->item_ywe !== null ? (float) $row->item_ywe : null,
            )
            : null;
        $wastageGram = $exactGold
            ? GoldWeight::gramOf(
                $row->wastage_kyat !== null ? (float) $row->wastage_kyat : null,
                $row->wastage_pe !== null ? (float) $row->wastage_pe : null,
                $row->wastage_ywe !== null ? (float) $row->wastage_ywe : null,
            )
            : null;
        $goldGram = $exactGold
            ? GoldWeight::restoreRoundedGram(
                $row->w_gold_gram !== null ? (float) $row->w_gold_gram : null,
                $itemGram,
            )
            : $row->w_gold_gram;
        $deductionGram = $exactGold
            ? GoldWeight::restoreRoundedGram(
                $row->w_deduction_gram !== null ? (float) $row->w_deduction_gram : null,
                $wastageGram,
            )
            : $row->w_deduction_gram;

        return response()->json([
            'success' => true,
            'data' => [
                'invoice_no' => $row->invoice_no,
                'invoice_date' => $row->invoice_date?->format('Y-m-d'),
                'branch_id' => $row->branch_id,
                'customer_name' => $row->customer_name,
                'customer_phone' => $row->customer_phone,
                'nrc_no' => $row->nrc_no,
                'township' => $row->township,
                'state_region' => $row->state_region,
                'address' => $row->address,
                'item_code' => $row->item_code,
                'item_category' => $row->item_category,
                'item_name' => $row->item_name,
                'item_group' => $row->item_category,
                'metal_type' => $row->metal_type,
                'jewellery_type' => StockTypes::jewelleryType($metal),
                'density' => $row->density,
                // Diamond sale info
                'diamond_qty' => $row->diamond_qty,
                'gem_qty' => $row->gem_qty,
                'diamond_carat' => $row->diamond_carat,
                'gem_carat' => $row->gem_carat,
                'item_total_gram' => $row->item_total_gram,
                // Platinum sale info
                'ready_to_sale_gram' => $row->ready_to_sale_gram,
                'pe1_gram_price' => $row->pe1_gram_price,
                // Gold sale info
                'item_kyat' => $row->item_kyat,
                'item_pe' => $row->item_pe,
                'item_ywe' => $row->item_ywe,
                'wastage_kyat' => $row->wastage_kyat,
                'wastage_pe' => $row->wastage_pe,
                'wastage_ywe' => $row->wastage_ywe,
                'let_khar_fee' => $row->let_khar_fee,
                'fee_other_amount' => $row->fee_other_amount,
                'gold_rate' => $row->gold_rate,
                'sale_amount' => $row->sale_amount ?? $row->total_due_voucher,
                // Weight / price block from the original sale (all metals)
                'w_diamond_gram' => $row->w_diamond_gram,
                'w_gold_gram' => $goldGram,
                'w_deduction_gram' => $deductionGram,
                'w_diamond_gold_gram' => $row->w_diamond_gold_gram,
                'w_total_gram' => $row->w_total_gram,
                'ready_to_sale_price' => $row->ready_to_sale_price,
                // အကြောင်းအရာ — promised return/change percentages from the sale
                'sale_reason' => $row->sale_reason,
                // တာဝန်ခံများ — carry into purchase return comboboxes
                'cashier_name' => $row->cashier_name,
                'branch_manager_name' => $row->branch_manager_name,
                'sale_name' => $row->sale_name,
            ],
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $validated = $this->validatePayload($request, $orgId);
        $payments = $this->validatedPayments($request);
        $this->validateFinancials($validated, $payments);

        $row = DB::transaction(function () use ($orgId, $validated, $payments, $request) {
            $voucher = PurchaseVoucher::create([
                ...$validated,
                'organization_id' => $orgId,
                'sort_order' => ((int) $this->orgQuery()->max('sort_order')) + 10,
                'created_by' => $request->user()?->id,
                'status' => 'issued',
            ]);
            $this->replacePayments($voucher, $payments);
            $this->service->restock($voucher);
            $this->service->syncLedger($voucher);

            return $voucher;
        });

        return response()->json([
            'success' => true,
            'data' => $this->orgQuery()->with('payments')->findOrFail($row->id),
            'message' => 'Purchase voucher created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $row = $this->orgQuery()->findOrFail($id);
        $locked = StaffStockBranch::lockedId($request);
        if ($locked && (string) ($row->branch_id ?? '') !== $locked) {
            abort(403, 'You can only edit purchase vouchers for your assigned branch.');
        }
        StaffEditWindow::assertEditable($request, $row->created_at);
        $validated = $this->validatePayload($request, $orgId, $row->id, $row->phone_no);
        $payments = $this->validatedPayments($request);
        $this->validateFinancials($validated, $payments);
        if (empty($validated['voucher_no'])) {
            $validated['voucher_no'] = $row->voucher_no;
        }

        DB::transaction(function () use ($row, $validated, $payments) {
            $this->service->unrestock($row);
            $row->update($validated);
            $this->replacePayments($row, $payments);
            $this->service->restock($row);
            $this->service->syncLedger($row->refresh());
        });

        return response()->json([
            'success' => true,
            'data' => $this->orgQuery()->with('payments')->findOrFail($row->id),
            'message' => 'Purchase voucher updated',
        ]);
    }

    public function destroy(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);

        DB::transaction(function () use ($row) {
            $this->service->unrestock($row);
            $this->service->unsyncLedger($row);
            $row->payments()->delete();
            $row->delete();
        });

        return response()->json(['success' => true, 'message' => 'Purchase voucher deleted']);
    }

    public function bulkDestroy(Request $request)
    {
        $validated = $request->validate([
            'ids' => ['required', 'array', 'min:1', 'max:500'],
            'ids.*' => ['required', 'string', 'uuid'],
        ]);

        $deleted = 0;
        DB::transaction(function () use ($validated, &$deleted) {
            $this->orgQuery()->whereIn('id', $validated['ids'])->get()
                ->each(function (PurchaseVoucher $row) use (&$deleted) {
                    $this->service->unrestock($row);
                    $this->service->unsyncLedger($row);
                    $row->payments()->delete();
                    $row->delete();
                    $deleted++;
                });
        });

        return response()->json([
            'success' => true,
            'message' => "Deleted {$deleted} purchase voucher(s)",
            'data' => ['deleted' => $deleted],
        ]);
    }

    /** The original 9-sheet Purchase Voucher workbook as the import template. */
    public function template(): StreamedResponse
    {
        $path = base_path('resources/templates/Purchase Voucher.xlsx');
        abort_unless(is_file($path), 404, 'Template file not found');

        return response()->streamDownload(function () use ($path) {
            echo file_get_contents($path);
        }, 'Purchase Voucher.xlsx', [
            'Content-Type' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    public function export(Request $request): StreamedResponse
    {
        $format = strtolower((string) $request->query('format', 'xlsx'));
        abort_unless(in_array($format, ['xlsx', 'csv'], true), 422, 'format must be xlsx or csv');

        $rows = [array_values(self::EXPORT_FIELDS)];
        $query = $this->filtered($request);
        $ids = array_filter(
            array_map('trim', explode(',', (string) $request->query('ids', ''))),
            fn ($id) => Str::isUuid($id),
        );
        if ($ids) {
            $query->whereIn('id', $ids);
        }
        $query->with('branch:id,name,code,mtl_shop_no')
            ->orderByDesc('voucher_date')->orderByDesc('created_at')->get()
            ->each(function (PurchaseVoucher $row) use (&$rows) {
                $record = [
                    ...$row->toArray(),
                    'branch_name' => $row->branch?->mtl_shop_no ?: $row->branch?->name,
                ];
                $rows[] = array_map(fn ($f) => $record[$f] ?? '', array_keys(self::EXPORT_FIELDS));
            });

        $name = 'Purchase Vouchers';
        $headers = [
            'Content-Type' => $format === 'csv' ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ];

        return response()->streamDownload(function () use ($rows, $format) {
            $spreadsheet = new \PhpOffice\PhpSpreadsheet\Spreadsheet();
            $sheet = $spreadsheet->getActiveSheet();
            $sheet->fromArray($rows, null, 'A1');
            $writer = $format === 'csv' ? new CsvWriter($spreadsheet) : new XlsxWriter($spreadsheet);
            $writer->save('php://output');
        }, "{$name}.{$format}", $headers);
    }

    public function import(Request $request)
    {
        $request->validate(['file' => ['required', 'file', 'mimes:xlsx,xls,csv,txt', 'max:10240']]);
        $rows = IOFactory::load($request->file('file')->getRealPath())
            ->getActiveSheet()->toArray(null, true, true, false);

        $saleInvoiceColumn = null;
        foreach (($rows[0] ?? []) as $column => $header) {
            if (in_array(strtolower(trim((string) $header)), [
                'sale invoice number', 'sale invoice no', 'sale_invoice_number',
            ], true)) {
                $saleInvoiceColumn = $column;
                break;
            }
        }

        $orgId = $this->context->organizationId();
        $imported = 0;
        $pending = [];
        $errors = [];
        $seenVoucherNos = [];
        foreach ($rows as $i => $row) {
            $rowNumber = $i + 1;
            $voucherNo = trim((string) ($row[0] ?? ''));
            if ($voucherNo === '' || ($i === 0 && (
                strcasecmp($voucherNo, 'ပြေစာအမှတ်') === 0
                || strcasecmp($voucherNo, 'Voucher No') === 0
                || strcasecmp($voucherNo, 'voucher_no') === 0
            ))) {
                continue;
            }
            if (isset($seenVoucherNos[$voucherNo])) {
                continue;
            }
            $seenVoucherNos[$voucherNo] = true;

            [$date, $branchName, $mode, $type, $customer, $phone, $itemCode,
                $totalDue, $netPayable, $netPaid] = array_pad(array_slice($row, 1, 10), 10, null);
            $saleInvoiceNumber = $saleInvoiceColumn === null
                ? null
                : trim((string) ($row[$saleInvoiceColumn] ?? ''));

            $branchId = null;
            $name = trim((string) $branchName);
            if ($name !== '') {
                $branchId = \App\Modules\Core\Models\Branch::query()
                    ->where('organization_id', $orgId)
                    ->where(fn ($q) => $q->where('name', $name)->orWhere('mtl_shop_no', $name)->orWhere('code', $name))
                    ->value('id');
                if ($branchId === null) {
                    $errors["rows.{$rowNumber}.branch_id"] = ['Branch does not exist in this organization.'];
                    continue;
                }
            }

            $parsedDate = $this->nullableDate($date);
            if ($date !== null && trim((string) $date) !== '' && $parsedDate === null) {
                $errors["rows.{$rowNumber}.voucher_date"] = ['Must be a valid date.'];
                continue;
            }
            $numericValues = [
                'total_due_voucher' => $totalDue,
                'net_payable_voucher' => $netPayable,
                'net_paid_amount' => $netPaid,
            ];
            foreach ($numericValues as $field => $raw) {
                if ($raw !== null && trim((string) $raw) !== '' && $this->nullableNum($raw) === null) {
                    $errors["rows.{$rowNumber}.{$field}"] = ['Must be a valid number.'];
                }
            }
            if (collect(array_keys($numericValues))->contains(fn ($field) => isset($errors["rows.{$rowNumber}.{$field}"]))) {
                continue;
            }

            // Blank mode keeps the legacy import default; nonblank invalid
            // modes are rejected instead of being silently converted to Return.
            $purchaseMode = trim((string) ($mode ?? '')) ?: 'Return';
            $payload = [
                'voucher_no' => $voucherNo,
                'voucher_date' => $parsedDate ?? now()->toDateString(),
                'branch_id' => $branchId,
                'purchase_mode' => $purchaseMode,
                'total_due_voucher' => $this->nullableNum($totalDue),
                'net_payable_voucher' => $this->nullableNum($netPayable),
            ];
            if ($saleInvoiceColumn !== null) {
                $payload['sale_invoice_number'] = $saleInvoiceNumber;
            }
            $validator = Validator::make($payload, [
                'voucher_no' => [
                    'required', 'string', 'max:60',
                    OrganizationValidationRules::unique(
                        'fa_sr_purchase_vouchers', 'voucher_no', $orgId, null, true,
                    ),
                ],
                'voucher_date' => ['required', 'date'],
                'branch_id' => [
                    'nullable', 'uuid',
                    OrganizationValidationRules::exists('branches', 'id', $orgId, true),
                ],
                'purchase_mode' => PurchaseModeRules::mode(),
                'sale_invoice_number' => ['nullable', 'string', 'max:60'],
                'total_due_voucher' => ['nullable', 'numeric'],
                'net_payable_voucher' => ['nullable', 'numeric', 'gt:0'],
            ]);
            if ($validator->fails()) {
                $messages = $validator->errors()->messages();
                if (array_keys($messages) === ['voucher_no']) {
                    continue;
                }
                foreach ($messages as $field => $fieldMessages) {
                    $errors["rows.{$rowNumber}.{$field}"] = $fieldMessages;
                }
                continue;
            }
            try {
                $payload = PurchaseModeRules::normalize($payload, $saleInvoiceColumn !== null);
            } catch (ValidationException $exception) {
                foreach ($exception->errors() as $field => $fieldMessages) {
                    $errors["rows.{$rowNumber}.{$field}"] = $fieldMessages;
                }
                continue;
            }

            $pending[] = [
                'payload' => $payload,
                'type' => $type,
                'customer' => $customer,
                'phone' => $phone,
                'item_code' => $itemCode,
                'net_paid' => $this->nullableNum($netPaid),
            ];
        }

        if ($errors !== []) {
            throw ValidationException::withMessages($errors);
        }

        foreach ($pending as $candidate) {
            $payload = $candidate['payload'];
            $voucher = PurchaseVoucher::create([
                'organization_id' => $orgId,
                'sort_order' => ((int) $this->orgQuery()->max('sort_order')) + 10,
                'jewellery_type' => StockTypes::jewellery((string) $request->query('metal'))['jewellery_type']
                    ?? StockTypes::jewelleryType('diamond'),
                'purchase_mode' => $payload['purchase_mode'],
                'purchase_type' => $this->nullableStr($candidate['type'], 60),
                'voucher_no' => $payload['voucher_no'],
                'voucher_date' => $payload['voucher_date'],
                'sale_invoice_number' => $payload['sale_invoice_number'] ?? null,
                'branch_id' => $payload['branch_id'],
                'customer_name' => $this->nullableStr($candidate['customer'], 160),
                'phone_no' => PhoneNumber::normalize($candidate['phone'] ?? null),
                'item_code' => $this->nullableStr($candidate['item_code'], 120),
                'total_due_voucher' => (float) ($payload['total_due_voucher'] ?? 0),
                'net_payable_voucher' => (float) ($payload['net_payable_voucher'] ?? 0),
                'net_payment_amount' => (float) ($payload['net_payable_voucher'] ?? 0),
                'net_paid_amount' => (float) ($candidate['net_paid'] ?? 0),
                'status' => 'issued',
                'created_by' => $request->user()?->id,
            ]);
            $this->service->syncLedger($voucher);
            $imported++;
        }

        return response()->json([
            'success' => true,
            'data' => ['imported' => $imported],
            'message' => "Imported {$imported} purchase voucher(s)",
        ]);
    }

    private function filtered(Request $request): Builder
    {
        $query = $this->orgQuery();

        if ($request->filled('metal')) {
            $cfg = StockTypes::jewellery((string) $request->query('metal'));
            $query->where('jewellery_type', $cfg['jewellery_type'] ?? $request->query('metal'));
        }
        if ($request->filled('purchase_mode') && $request->query('purchase_mode') !== 'all') {
            $query->where('purchase_mode', $request->query('purchase_mode'));
        }
        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function (Builder $q) use ($search) {
                $q->where('voucher_no', 'like', "%{$search}%")
                    ->orWhere('item_code', 'like', "%{$search}%")
                    ->orWhere('customer_name', 'like', "%{$search}%")
                    ->orWhere('phone_no', 'like', "%{$search}%");
            });
        }
        if (! StaffStockBranch::applyLockedBranch($request, $query) && $request->filled('branch_id')) {
            $query->where('branch_id', $request->query('branch_id'));
        }
        if ($request->filled('online_offline') && $request->query('online_offline') !== 'all') {
            $query->where('online_offline', $request->query('online_offline'));
        }
        // Blank operation_group is treated as the form default, Operation Sale.
        $operationGroup = trim((string) $request->query('operation_group', ''));
        if ($operationGroup !== '' && $operationGroup !== 'all') {
            if ($operationGroup === 'Operation Sale') {
                $query->where(function (Builder $q) {
                    $q->where('operation_group', 'Operation Sale')
                        ->orWhereNull('operation_group')
                        ->orWhere('operation_group', '');
                });
            } else {
                $query->where('operation_group', $operationGroup);
            }
        }
        if ($request->filled('date_from')) {
            $query->whereDate('voucher_date', '>=', $request->query('date_from'));
        }
        if ($request->filled('date_to')) {
            $query->whereDate('voucher_date', '<=', $request->query('date_to'));
        }

        return $query;
    }

    /** @param  array<int, array<string, mixed>>  $payments */
    private function replacePayments(PurchaseVoucher $voucher, array $payments): void
    {
        $voucher->payments()->delete();

        $receipt = 0.0;
        $payment = 0.0;
        $sort = 0;
        foreach ($payments as $line) {
            $sort += 10;
            PurchaseVoucherPayment::create([
                ...$line,
                'purchase_voucher_id' => $voucher->id,
                'sort_order' => $sort,
            ]);
            $receipt += (float) ($line['receipt_amount'] ?? 0);
            $payment += (float) ($line['payment_amount'] ?? 0);
        }

        $voucher->update([
            'grand_total_receipt' => $receipt,
            'grand_total_payment' => $payment,
            'net_paid_amount' => $payment - $receipt,
        ]);
    }

    /** @return array<int, array<string, mixed>> */
    private function validatedPayments(Request $request): array
    {
        $lines = $request->input('payments', []);
        if (! is_array($lines)) {
            return [];
        }

        return collect($lines)->map(function ($line) {
            $out = [];
            foreach (self::PAYMENT_FIELDS as $field) {
                $out[$field] = $line[$field] ?? null;
            }
            $out['receipt_amount'] = $this->nullableNum($out['receipt_amount']) ?? 0;
            $out['payment_amount'] = $this->nullableNum($out['payment_amount']) ?? 0;
            $out['coa_id'] = $this->nullableStr($out['coa_id'], 40);
            $out['bank_code'] = $this->nullableStr($out['bank_code'], 40);
            foreach (['coa_name', 'bank_name', 'holder_name'] as $key) {
                $out[$key] = $this->nullableStr($out[$key], 255);
            }
            $out['bank_account'] = $this->nullableStr($out['bank_account'], 120);
            $out['paid_type'] = $this->nullableStr($out['paid_type'], 20);
            $out['remark'] = $this->nullableStr($out['remark'], 500);
            $out['book_type'] = LedgerEntry::bookTargetOf($out['book_type']);

            return $out;
        })->filter(fn ($line) => $line['coa_id'] !== null
            || $line['receipt_amount'] != 0
            || $line['payment_amount'] != 0)->values()->all();
    }

    /**
     * Financial rules:
     *  - every Bank line needs all four bank fields
     *  - Check Amount may differ from 0; Net Payment does not have to equal
     *    အသားတင်ပေးရသည့်ငွေပမာဏ
     *  - Net Paid Amount does not have to equal Net Payment Amount
     */
    private function validateFinancials(array $validated, array $payments): void
    {
        $errors = [];

        foreach ($payments as $i => $p) {
            $type = $p['paid_type'] ?? 'Cash';
            if ($type === 'Bank') {
                foreach (['bank_code', 'bank_name', 'holder_name', 'bank_account'] as $f) {
                    $v = trim((string) ($p[$f] ?? ''));
                    if ($v === '' || $v === '—') {
                        $errors["payments.{$i}.{$f}"] =
                            'Bank Code, Bank Name, Holder Name, and Bank Account are required when Paid Type is Bank.';
                    }
                }
            }
            if (empty($p['coa_id'])) {
                $errors["payments.{$i}.coa_id"] = 'Account ID is required.';
            }
            if ((float) $p['receipt_amount'] <= 0 && (float) $p['payment_amount'] <= 0) {
                $errors["payments.{$i}.receipt_amount"] = 'Receipt or Payment must be greater than zero.';
            }
        }

        $netPayable = (float) ($validated['net_payable_voucher'] ?? 0);
        if ($netPayable > 0 && count($payments) === 0) {
            $errors['payments'] = ['At least one payment row is required.'];
        }

        if ($errors) {
            throw ValidationException::withMessages($errors);
        }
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
            'jewellery_type' => ['required', 'string', Rule::in(PurchaseVoucher::jewelleryTypes())],
            'purchase_mode' => PurchaseModeRules::mode(),
            'purchase_type' => ['nullable', 'string', 'max:60'],
            'exchange_action' => ['nullable', 'string', Rule::in(['ပြန်လဲ', 'ပြန်ရောင်း'])],
            'branch_id' => [
                'required', 'uuid',
                OrganizationValidationRules::exists('branches', 'id', $orgId, true),
            ],
            'voucher_no' => [
                'required', 'string', 'max:60',
                OrganizationValidationRules::unique(
                    'fa_sr_purchase_vouchers', 'voucher_no', $orgId, $ignoreId, true,
                ),
            ],
            'voucher_date' => ['required', 'date'],
            'online_offline' => ['nullable', 'string', Rule::in(['Online', 'Offline', 'online', 'offline'])],
            'sale_invoice_number' => ['nullable', 'string', 'max:60'],
            'sale_invoice_date' => ['nullable', 'date'],
            'customer_name' => ['required', 'string', 'max:160'],
            'nrc_no' => ['nullable', 'string', 'max:120'],
            'phone_no' => array_filter([
                'required', 'string', 'max:40',
                $phoneUnchanged ? null : PhoneNumber::rule(),
            ]),
            'township' => ['nullable', 'string', 'max:120'],
            'state_region' => ['nullable', 'string', 'max:120'],
            'address' => ['nullable', 'string', 'max:1000'],
            'item_code' => ['required', 'string', 'max:120'],
            'item_category' => ['nullable', 'string', 'max:120'],
            'density' => ['nullable', 'string', 'max:120'],
            'payload' => ['nullable', 'array'],
            'total_due_voucher' => ['nullable', 'numeric'],
            'difference_amount' => ['nullable', 'numeric'],
            'net_payable_voucher' => ['nullable', 'numeric', 'gt:0'],
            'pay_amount' => ['nullable', 'numeric'],
            'adjustment_amount' => ['nullable', 'numeric'],
            'net_payment_amount' => ['nullable', 'numeric'],
            'check_amount' => ['nullable', 'numeric'],
            'cashier_name' => ['nullable', 'string', 'max:160'],
            'branch_manager_name' => ['nullable', 'string', 'max:160'],
            'sale_name' => ['nullable', 'string', 'max:160'],
            'operation_group' => ['nullable', 'string', 'max:160'],
            'restock_to_inventory' => ['nullable', 'boolean'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ]);

        $validated = PurchaseModeRules::normalize($validated);

        foreach (['purchase_type', 'exchange_action', 'online_offline', 'sale_invoice_number',
            'customer_name', 'nrc_no', 'phone_no', 'township', 'state_region',
            'item_code', 'item_category', 'density', 'cashier_name',
            'branch_manager_name', 'sale_name', 'operation_group', 'notes'] as $key) {
            if (array_key_exists($key, $validated)) {
                $v = trim((string) ($validated[$key] ?? ''));
                $validated[$key] = $v === '' ? null : $v;
            }
        }
        if ($validated['online_offline']) {
            $validated['online_offline'] = ucfirst(strtolower($validated['online_offline']));
        }
        if (array_key_exists('nrc_no', $validated)) {
            $validated['nrc_no'] = Nrc::normalizeBurmese($validated['nrc_no']);
        }

        $validated['total_due_voucher'] = (float) ($validated['total_due_voucher'] ?? 0);
        $validated['difference_amount'] = (float) ($validated['difference_amount'] ?? 0);
        $validated['net_payable_voucher'] = (float) ($validated['net_payable_voucher'] ?? 0);
        $validated['pay_amount'] = (float) ($validated['pay_amount'] ?? 0);
        $validated['adjustment_amount'] = (float) ($validated['adjustment_amount'] ?? 0);
        $validated['net_payment_amount'] = (float) ($validated['net_payment_amount'] ?? 0);
        $validated['check_amount'] = round(
            $validated['net_payment_amount'] - $validated['net_payable_voucher'], 2,
        );

        // Staff always process Return / Return Old / Repurchase at their shop —
        // original sale may be from any branch, but restock/ledger posts here.
        $locked = StaffStockBranch::lockedId($request);
        if ($locked) {
            $validated['branch_id'] = $locked;
        }

        return $validated;
    }

    private function nullableStr(mixed $v, int $max): ?string
    {
        $s = trim((string) ($v ?? ''));
        return $s === '' ? null : mb_substr($s, 0, $max);
    }

    private function nullableNum(mixed $v): ?float
    {
        if ($v === null || $v === '') {
            return null;
        }
        return is_numeric($v) ? (float) $v : null;
    }

    private function nullableDate(mixed $v): ?string
    {
        $s = trim((string) ($v ?? ''));
        if ($s === '') {
            return null;
        }
        try {
            return \Carbon\Carbon::parse($s)->format('Y-m-d');
        } catch (\Throwable) {
            return null;
        }
    }
}
