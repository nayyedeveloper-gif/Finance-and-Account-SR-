<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class AccountReceivable extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_account_receivables';

    public const BOOK_LABELS = [
        'cash_book' => 'Cash Book',
        'director_office_book' => 'Director Office Book',
    ];

    protected $fillable = [
        'organization_id',
        'sales_invoice_id',
        'book_target',
        'branch_id',
        'sale_date',
        'invoice_no',
        'item_code',
        'item_category',
        'inventory_type',
        'customer_name',
        'phone_no',
        'invoice_amount',
        'credit_sale',
        'sale_name',
        'manager',
        'receipt_date',
        'receipt_vr',
        'receipt_amount',
        'status',
        'created_by',
    ];

    protected $casts = [
        'sale_date' => 'date:Y-m-d',
        'receipt_date' => 'date:Y-m-d',
        'invoice_amount' => 'decimal:2',
        'credit_sale' => 'decimal:2',
        'receipt_amount' => 'decimal:2',
    ];

    protected $appends = ['ar_balance', 'book_type'];

    /** AR Balance = Credit Sale − Receipt Amount (Voucher123.xlsx col R). */
    public function getArBalanceAttribute(): float
    {
        return round((float) $this->credit_sale - (float) $this->receipt_amount, 2);
    }

    public function getBookTypeAttribute(): string
    {
        return self::BOOK_LABELS[$this->book_target] ?? (string) $this->book_target;
    }

    public function receipts(): HasMany
    {
        return $this->hasMany(AccountReceivableReceipt::class, 'account_receivable_id')
            ->orderBy('receipt_date')
            ->orderBy('created_at');
    }

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(SalesInvoice::class, 'sales_invoice_id');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class, 'branch_id');
    }

    /** Recompute cumulative receipt + latest receipt meta + status. */
    public function refreshReceiptState(): void
    {
        $receipts = $this->receipts()->get();
        $total = $receipts->sum(fn ($r) => (float) $r->amount);
        $latest = $receipts->sortByDesc(fn ($r) => [$r->receipt_date?->format('Y-m-d'), $r->created_at])->first();

        $this->receipt_amount = round($total, 2);
        $this->receipt_date = $latest?->receipt_date;
        $this->receipt_vr = $latest?->receipt_vr;
        $balance = $this->ar_balance;
        $this->status = $total <= 0 ? 'open' : ($balance > 0.005 ? 'partial' : 'paid');
        $this->save();
    }
}
