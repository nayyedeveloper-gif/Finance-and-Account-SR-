<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\LedgerEntry;
use App\Modules\FaSr\Models\SalesInvoice;
use App\Modules\FaSr\StockTypes;
use App\Support\OrganizationValidationRules;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class AccessorySaleService
{
    public function __construct(private AccessoryStockService $stock) {}

    /** @return array{invoice: array<string, mixed>, lines: list<array<string, mixed>>} */
    public function validate(Request $request, string $orgId, ?string $ignoreId = null, ?string $existingPhone = null): array
    {
        $incomingPhone = PhoneNumber::normalize($request->input('customer_phone'));
        $phoneUnchanged = $existingPhone !== null
            && $incomingPhone !== null
            && $incomingPhone === PhoneNumber::normalize($existingPhone);
        if ($request->exists('customer_phone')) {
            $request->merge(['customer_phone' => $incomingPhone]);
        }

        $validated = $request->validate([
            'invoice_no' => [
                'required', 'string', 'max:60',
                OrganizationValidationRules::unique(
                    'fa_sr_sales_invoices', 'invoice_no', $orgId, $ignoreId, true,
                ),
            ],
            'branch_id' => [
                'required', 'uuid',
                OrganizationValidationRules::exists('branches', 'id', $orgId, true),
            ],
            'invoice_date' => ['required', 'date'],
            'channel' => ['nullable', 'string', Rule::in(['online', 'offline'])],
            'book_type' => ['required', 'string', 'max:60'],
            'book_target' => ['nullable', 'string', Rule::in(['cash_book', 'director_office_book'])],
            'customer_name' => ['required', 'string', 'max:160'],
            'customer_phone' => array_filter([
                'required', 'string', 'max:40',
                $phoneUnchanged ? null : PhoneNumber::rule(),
            ]),
            'nrc_no' => ['nullable', 'string', 'max:120'],
            'township' => ['nullable', 'string', 'max:120'],
            'state_region' => ['nullable', 'string', 'max:120'],
            'address' => ['nullable', 'string', 'max:1000'],
            'sale_amount' => ['nullable', 'numeric'],
            'discount_amount' => ['nullable', 'numeric', 'min:0'],
            'total_due_voucher' => ['required', 'numeric', 'gt:0'],
            'sale_reason' => ['nullable', 'array'],
            'status' => ['nullable', 'string', Rule::in(['draft', 'issued', 'paid', 'cancelled', 'void'])],
            'notes' => ['nullable', 'string', 'max:2000'],
            'cashier_name' => ['nullable', 'string', 'max:160'],
            'lines' => ['required', 'array', 'min:1'],
            'lines.*.item_code' => ['required', 'string', 'max:40'],
            'lines.*.quantity' => ['required', 'numeric', 'gt:0'],
            'lines.*.unit_price' => ['nullable', 'numeric', 'min:0'],
            'lines.*.unit' => ['nullable', 'string', 'max:40'],
            'lines.*.remarks' => ['nullable', 'string', 'max:500'],
        ], [
            'invoice_no.unique' => 'This invoice number is already in use.',
        ]);

        $lines = $this->stock->normalizeLines($orgId, $validated['lines']);
        $saleAmount = round(array_sum(array_column($lines, 'amount')), 2);
        $discount = (float) ($validated['discount_amount'] ?? 0);
        $due = (float) $validated['total_due_voucher'];
        if ($due <= 0) {
            $due = max(0, $saleAmount - $discount);
        }

        $target = $validated['book_target']
            ?? LedgerEntry::bookTargetOf($validated['book_type'] ?? null);

        $checked = collect($validated['sale_reason'] ?? [])
            ->filter(fn ($r) => is_array($r) && ($r['on'] ?? false) === true)
            ->keys();
        if ($checked->isEmpty()) {
            $validated['sale_reason'] = ['normal' => ['on' => true]];
            $checked = collect(['normal']);
        }

        $codes = implode(', ', array_column($lines, 'item_code'));
        $names = implode(', ', array_unique(array_column($lines, 'item_name')));

        $invoice = [
            'invoice_no' => $validated['invoice_no'],
            'branch_id' => $validated['branch_id'],
            'invoice_date' => $validated['invoice_date'],
            'channel' => $validated['channel'] ?? 'offline',
            'book_target' => $target,
            'book_type' => LedgerEntry::BOOK_LABELS[$target],
            'metal_type' => 'accessories',
            'customer_name' => $validated['customer_name'],
            'customer_phone' => $validated['customer_phone'],
            'nrc_no' => isset($validated['nrc_no']) ? Nrc::normalizeBurmese($validated['nrc_no']) : null,
            'township' => $validated['township'] ?? null,
            'state_region' => $validated['state_region'] ?? null,
            'address' => $validated['address'] ?? null,
            'inventory_id' => null,
            'item_code' => $codes,
            'item_name' => $names,
            'item_category' => 'Accessories',
            'descriptions' => $names,
            'sale_amount' => $saleAmount,
            'discount_amount' => $discount,
            'total_due_voucher' => $due,
            'sale_reason' => $validated['sale_reason'],
            'sale_type' => $checked->count() === 1 ? $checked->first() : null,
            'status' => $validated['status'] ?? 'issued',
            'notes' => $validated['notes'] ?? null,
            'cashier_name' => $validated['cashier_name'] ?? null,
        ];

        return ['invoice' => $invoice, 'lines' => $lines];
    }

    public function isAccessoryInvoice(?SalesInvoice $invoice, ?string $metal = null): bool
    {
        return StockTypes::isAccessories($metal ?? $invoice?->metal_type);
    }
}
