<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PurchaseVoucherPayment extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_purchase_voucher_payments';

    protected $fillable = [
        'purchase_voucher_id',
        'sort_order',
        'coa_id',
        'coa_name',
        'paid_type',
        'bank_code',
        'bank_name',
        'holder_name',
        'bank_account',
        'receipt_amount',
        'payment_amount',
        'remark',
        'book_type',
    ];

    protected $casts = [
        'receipt_amount' => 'float',
        'payment_amount' => 'float',
    ];

    public function voucher(): BelongsTo
    {
        return $this->belongsTo(PurchaseVoucher::class, 'purchase_voucher_id');
    }
}
