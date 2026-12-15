<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class AdvancePayment extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_advance_payments';

    public const SOURCE_TYPE = 'advance_payment';

    protected $fillable = [
        'organization_id',
        'book_target',
        'branch_id',
        'advance_date',
        'advance_vr',
        'name',
        'descriptions',
        'advance_amount',
        'claim_date',
        'receipt_vr',
        'receipt_amount',
        'remark',
        'due_date',
        'fine_override',
        'status',
        'cashier_name',
        'account_by',
        'approving_authority',
        'created_by',
    ];

    protected $casts = [
        'advance_date' => 'date:Y-m-d',
        'claim_date' => 'date:Y-m-d',
        'due_date' => 'date:Y-m-d',
        'advance_amount' => 'decimal:2',
        'receipt_amount' => 'decimal:2',
        'fine_override' => 'decimal:2',
    ];

    protected $appends = ['book_type', 'balance', 'overdue_days', 'fine_amount', 'effective_status'];

    /** Advance Payment Balance = Advance Payment Amount − Advance Receipt Amount. */
    public function getBalanceAttribute(): float
    {
        return round((float) $this->advance_amount - (float) $this->receipt_amount, 2);
    }

    public function getBookTypeAttribute(): string
    {
        return LedgerEntry::BOOK_LABELS[$this->book_target] ?? (string) $this->book_target;
    }

    /** Days past due — 0 when not overdue or already settled. */
    public function getOverdueDaysAttribute(): int
    {
        if ($this->balance <= 0.005 || ! $this->due_date) {
            return 0;
        }
        return max(0, $this->due_date->startOfDay()->diffInDays(now()->startOfDay(), false) * -1);
    }

    /**
     * 2% Fine — editable override wins; otherwise ROUND(Balance × 0.02, 0)
     * once the advance is overdue.
     */
    public function getFineAmountAttribute(): float
    {
        if ($this->fine_override !== null) {
            return round((float) $this->fine_override, 2);
        }
        return $this->overdue_days > 0 ? round($this->balance * 0.02) : 0.0;
    }

    /** stored status + derived overdue state for filtering/display. */
    public function getEffectiveStatusAttribute(): string
    {
        if ($this->status === 'settled') {
            return 'settled';
        }
        return $this->overdue_days > 0 ? 'overdue' : $this->status;
    }

    public function lines(): HasMany
    {
        return $this->hasMany(AdvancePaymentLine::class, 'advance_payment_id')->orderBy('line_no');
    }

    public function receiptVouchers(): HasMany
    {
        return $this->hasMany(AdvanceReceiptVoucher::class, 'advance_payment_id')
            ->orderBy('receipt_date')
            ->orderBy('created_at');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class, 'branch_id');
    }

    /** Recompute cumulative receipt + latest settlement meta + status. */
    public function refreshReceiptState(): void
    {
        $vouchers = $this->receiptVouchers()->get();
        $total = round($vouchers->sum(fn ($v) => (float) $v->total_amount), 2);
        $latest = $vouchers
            ->sortByDesc(fn ($v) => [$v->receipt_date?->format('Y-m-d'), $v->created_at])
            ->first();

        $this->receipt_amount = $total;
        $this->claim_date = $latest?->receipt_date;
        $this->receipt_vr = $latest?->receipt_vr;
        $this->status = $total <= 0 ? 'open' : ($this->balance > 0.005 ? 'partial' : 'settled');
        $this->save();
    }
}
