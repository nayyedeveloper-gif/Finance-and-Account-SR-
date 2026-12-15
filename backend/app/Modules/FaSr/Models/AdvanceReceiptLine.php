<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AdvanceReceiptLine extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_advance_receipt_lines';

    protected $fillable = [
        'receipt_voucher_id',
        'line_no',
        'descriptions',
        'reference',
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
        return $this->belongsTo(AdvanceReceiptVoucher::class, 'receipt_voucher_id');
    }
}
