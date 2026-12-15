<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class AdvanceReceiptVoucher extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_advance_receipt_vouchers';

    protected $fillable = [
        'organization_id',
        'advance_payment_id',
        'receipt_vr',
        'receipt_date',
        'name',
        'total_amount',
        'cashier_name',
        'account_by',
        'approving_authority',
        'created_by',
    ];

    protected $casts = [
        'receipt_date' => 'date:Y-m-d',
        'total_amount' => 'decimal:2',
    ];

    public function lines(): HasMany
    {
        return $this->hasMany(AdvanceReceiptLine::class, 'receipt_voucher_id')->orderBy('line_no');
    }

    public function advance(): BelongsTo
    {
        return $this->belongsTo(AdvancePayment::class, 'advance_payment_id');
    }
}
