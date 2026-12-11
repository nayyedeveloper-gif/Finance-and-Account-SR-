<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SalesInvoicePayment extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_sales_invoice_payments';

    protected $fillable = [
        'invoice_id',
        'sale_advance_voucher_id',
        'sort_order',
        'account_id',
        'account_name',
        'paid_type',
        'bank_code',
        'bank_name',
        'holder_name',
        'bank_account',
        'receipt',
        'payment',
        'remark',
    ];

    protected $casts = [
        'sort_order' => 'integer',
        'receipt' => 'float',
        'payment' => 'float',
    ];

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(SalesInvoice::class, 'invoice_id');
    }

    public function saleAdvanceVoucher(): BelongsTo
    {
        return $this->belongsTo(SaleAdvanceVoucher::class, 'sale_advance_voucher_id');
    }
}
