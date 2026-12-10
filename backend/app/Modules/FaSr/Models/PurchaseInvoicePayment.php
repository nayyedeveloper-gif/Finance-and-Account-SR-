<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PurchaseInvoicePayment extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_purchase_invoice_payments';

    protected $fillable = [
        'invoice_id',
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
        return $this->belongsTo(PurchaseInvoice::class, 'invoice_id');
    }
}
