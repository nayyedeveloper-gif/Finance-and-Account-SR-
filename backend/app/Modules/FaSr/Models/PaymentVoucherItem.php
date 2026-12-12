<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PaymentVoucherItem extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_payment_voucher_items';

    protected $fillable = [
        'payment_voucher_id',
        'line_no',
        'descriptions',
        'reference_code',
        'amount',
        'coa_id',
        'coa_name',
        'paid_type',
        'bank_code',
        'bank_name',
        'holder_name',
        'bank_account',
        'remark',
    ];

    protected $casts = [
        'amount' => 'decimal:2',
    ];

    public function voucher(): BelongsTo
    {
        return $this->belongsTo(PaymentVoucher::class, 'payment_voucher_id');
    }
}
