<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdvancePaymentLine extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_advance_payment_lines';

    protected $fillable = [
        'advance_payment_id',
        'line_no',
        'descriptions',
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

    public function advance(): BelongsTo
    {
        return $this->belongsTo(AdvancePayment::class, 'advance_payment_id');
    }
}
