<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class SaleAdvanceLine extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_sale_advance_lines';

    protected $fillable = [
        'sale_advance_voucher_id',
        'line_no',
        'descriptions',
        'gold_price',
        'method',
        'bank_code',
        'bank_name',
        'holder_name',
        'bank_account',
        'receipt_amount',
        'remark',
    ];

    protected $casts = [
        'line_no' => 'integer',
        'gold_price' => 'float',
        'receipt_amount' => 'float',
    ];

    public function voucher(): BelongsTo
    {
        return $this->belongsTo(SaleAdvanceVoucher::class, 'sale_advance_voucher_id');
    }
}
