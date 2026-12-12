<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

class AccountReceivableReceipt extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_ar_receipts';

    protected $fillable = [
        'organization_id',
        'account_receivable_id',
        'receipt_date',
        'receipt_vr',
        'method',
        'bank_code',
        'bank_name',
        'holder_name',
        'bank_account',
        'coa_id',
        'coa_name',
        'amount',
        'remark',
        'created_by',
    ];

    protected $casts = [
        'receipt_date' => 'date:Y-m-d',
        'amount' => 'decimal:2',
    ];

    public function receivable(): BelongsTo
    {
        return $this->belongsTo(AccountReceivable::class, 'account_receivable_id');
    }
}
