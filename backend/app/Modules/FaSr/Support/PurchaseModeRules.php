<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\PurchaseVoucher;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

final class PurchaseModeRules
{
    public static function mode(): array
    {
        return ['required', 'string', Rule::in(PurchaseVoucher::MODES)];
    }

    /**
     * Validate cross-field requirements and normalize fields that do not
     * apply to Repurchase. Legacy import sheets may omit sale_invoice_number.
     */
    public static function normalize(array $data, bool $saleInvoiceFieldAvailable = true): array
    {
        $mode = $data['purchase_mode'] ?? null;
        $invoiceNo = trim((string) ($data['sale_invoice_number'] ?? ''));
        if ($saleInvoiceFieldAvailable
            && in_array($mode, ['Return', 'Return Old'], true)
            && $invoiceNo === '') {
            throw ValidationException::withMessages([
                'sale_invoice_number' => ['Sale Invoice Number is required for '.$mode.'.'],
            ]);
        }

        if ($mode === 'Repurchase') {
            $data['sale_invoice_number'] = null;
            $data['sale_invoice_date'] = null;
            $data['exchange_action'] = null;
        }

        return $data;
    }
}
