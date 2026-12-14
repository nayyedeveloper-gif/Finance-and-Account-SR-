<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SaleAdvanceRefund extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_sale_advance_refunds';

    protected $fillable = [
        'sale_advance_voucher_id',
        'payment_vr',
        'refund_date',
        'refund_amount',
        'method',
        'bank_code',
        'bank_name',
        'holder_name',
        'bank_account',
        'remark',
        'created_by',
    ];

    protected $casts = [
        'refund_date' => 'date:Y-m-d',
        'refund_amount' => 'float',
    ];

    public function voucher(): BelongsTo
    {
        return $this->belongsTo(SaleAdvanceVoucher::class, 'sale_advance_voucher_id');
    }
}
