<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class ReceiptVoucher extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_receipt_vouchers';

    public const VOUCHER_TYPE = 'receipt_voucher';

    protected $fillable = [
        'organization_id',
        'voucher_no',
        'book_target',
        'branch_id',
        'voucher_date',
        'party_name',
        'grand_total_amount',
        'cashier_name',
        'account_by',
        'approving_authority',
        'created_by',
    ];

    protected $casts = [
        'voucher_date' => 'date:Y-m-d',
        'grand_total_amount' => 'decimal:2',
    ];

    protected $appends = ['book_type'];

    public function getBookTypeAttribute(): string
    {
        return LedgerEntry::BOOK_LABELS[$this->book_target] ?? (string) $this->book_target;
    }

    public function items(): HasMany
    {
        return $this->hasMany(ReceiptVoucherItem::class, 'receipt_voucher_id')->orderBy('line_no');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class, 'branch_id');
    }
}
