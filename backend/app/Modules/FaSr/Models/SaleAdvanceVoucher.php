<?php

namespace App\Modules\FaSr\Models;

use App\Modules\FaSr\StockTypes;
use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class SaleAdvanceVoucher extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_sale_advance_vouchers';

    public const COA_CASH_BOOK = '2003';
    public const COA_DIRECTOR_OFFICE = '2037';
    public const COA_LABELS = [
        self::COA_CASH_BOOK => 'Sale Advance',
        self::COA_DIRECTOR_OFFICE => 'Sale Advance-DO',
    ];

    public const JEWELLERY_TYPES = ['diamond', 'platinum', 'gold', 'gold-ac', 'gold-nk'];

    /**
     * Accept stored keys plus import labels such as "AC Gold" / "Shan Shan NK".
     * Unknown values fall back to diamond, matching the historical import rule.
     */
    public static function normalizeJewelleryType(?string $raw, bool $fallbackDiamond = true): ?string
    {
        $value = mb_strtolower(trim((string) $raw));
        if ($value === '') {
            return $fallbackDiamond ? 'diamond' : null;
        }

        $aliases = [
            'diamond' => 'diamond',
            'platinum' => 'platinum',
            'pt' => 'platinum',
            'gold' => 'gold',
            'gold-ac' => 'gold-ac',
            'gold ac' => 'gold-ac',
            'ac gold' => 'gold-ac',
            'ac' => 'gold-ac',
            'gold-nk' => 'gold-nk',
            'gold nk' => 'gold-nk',
            'shan shan nk' => 'gold-nk',
            'shan shan' => 'gold-nk',
            'ssnk' => 'gold-nk',
        ];

        if (isset($aliases[$value])) {
            return $aliases[$value];
        }

        return $fallbackDiamond ? 'diamond' : null;
    }

    public static function jewelleryTypeLabel(?string $type): string
    {
        return StockTypes::label($type ?: 'diamond');
    }

    public const STATUS_PENDING = 'Pending';
    public const STATUS_PARTIAL = 'Partial';
    public const STATUS_USED = 'Used';
    public const STATUS_REFUNDED = 'Refunded';

    protected $fillable = [
        'organization_id',
        'voucher_no',
        'coa_id',
        'book_target',
        'jewellery_type',
        'entry_date',
        'branch_id',
        'customer_name',
        'nrc_no',
        'phone',
        'township',
        'region',
        'address',
        'gold_price',
        'total_receipt_amount',
        'used_amount',
        'refund_amount',
        'balance_amount',
        'status',
        'is_opening',
        'use_date',
        'invoice_no',
        'cashier_by',
        'paid_by',
        'check_by',
        'account_by',
        'created_by',
    ];

    protected $casts = [
        'entry_date' => 'date:Y-m-d',
        'use_date' => 'date:Y-m-d',
        'gold_price' => 'float',
        'total_receipt_amount' => 'float',
        'used_amount' => 'float',
        'refund_amount' => 'float',
        'balance_amount' => 'float',
        'is_opening' => 'boolean',
    ];

    /** COA 2003 → Cash Book, 2037 → Director Office Book. */
    public static function bookTargetForCoa(?string $coaId): string
    {
        return trim((string) $coaId) === self::COA_DIRECTOR_OFFICE
            ? 'director_office_book'
            : 'cash_book';
    }

    /** Recompute balance + status after used/refund changes. */
    public function refreshTotals(): void
    {
        $this->balance_amount = round(
            (float) $this->total_receipt_amount
            - (float) $this->used_amount
            - (float) $this->refund_amount,
            2,
        );

        $used = (float) $this->used_amount;
        $refund = (float) $this->refund_amount;
        if ($this->balance_amount <= 0.00001) {
            $this->status = $refund > 0 && $used <= 0
                ? self::STATUS_REFUNDED
                : self::STATUS_USED;
        } elseif ($used > 0 || $refund > 0) {
            $this->status = self::STATUS_PARTIAL;
        } else {
            $this->status = self::STATUS_PENDING;
        }
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class, 'branch_id');
    }

    public function lines(): HasMany
    {
        return $this->hasMany(SaleAdvanceLine::class, 'sale_advance_voucher_id')
            ->orderBy('line_no');
    }

    public function refunds(): HasMany
    {
        return $this->hasMany(SaleAdvanceRefund::class, 'sale_advance_voucher_id')
            ->orderBy('refund_date');
    }
}
