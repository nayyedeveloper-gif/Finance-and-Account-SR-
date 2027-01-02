<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class GiaPriceCard extends Model
{
    use HasUuid, SoftDeletes;

    /** Excel: carat → diamond gram divisor (R = J / 5) */
    public const CARAT_TO_DIAMOND_GRAM = 5.0;

    /** Excel: 1 gram price divisor (V = U / 16.329) */
    public const GRAM_PRICE_DIVISOR = 16.329;

    /** Excel: Dia Price Calculate multiplier (O = N * 100) */
    public const RAPAPORT_MULTIPLIER = 100.0;

    protected $table = 'fa_sr_gia_price_cards';

    protected $fillable = [
        'gia_price_id',
        'sort_order',
        'gia_card_qty',
        'gia_date',
        'gia_report_number',
        'carat_weight',
        'colour_grade',
        'clarity_grade',
        'cut_grade',
        'rapaport_dia_price',
        'dollar_price',
        'pe16_price',
        'gold_value_minus',
        'other_plus',
    ];

    protected $casts = [
        'gia_date' => 'date:Y-m-d',
        'sort_order' => 'integer',
        'gia_card_qty' => 'float',
        'carat_weight' => 'float',
        'rapaport_dia_price' => 'float',
        'dollar_price' => 'float',
        'pe16_price' => 'float',
        'gold_value_minus' => 'float',
        'other_plus' => 'float',
    ];

    protected $appends = [
        'gram',
        'dia_price_calculate',
        'gia_diamond_value',
        'diamond_gram',
        'gold_gram',
        'pe12_price',
        'gram_price',
        'gold_value',
    ];

    public function giaPrice(): BelongsTo
    {
        return $this->belongsTo(GiaPrice::class, 'gia_price_id');
    }

    /** Excel F = TotalGram / cardCount */
    public function getGramAttribute(): ?float
    {
        $parent = $this->relationLoaded('giaPrice') ? $this->giaPrice : $this->giaPrice()->first();
        if (! $parent || $parent->total_gram === null) {
            return null;
        }
        $count = max(1, (int) ($parent->relationLoaded('cards')
            ? $parent->cards->count()
            : $parent->cards()->count()));

        return (float) $parent->total_gram / $count;
    }

    /** Excel O = N * 100 */
    public function getDiaPriceCalculateAttribute(): ?float
    {
        if ($this->rapaport_dia_price === null) {
            return null;
        }

        return (float) $this->rapaport_dia_price * self::RAPAPORT_MULTIPLIER;
    }

    /** Excel Q = J * O * P */
    public function getGiaDiamondValueAttribute(): ?float
    {
        if ($this->carat_weight === null && $this->dia_price_calculate === null && $this->dollar_price === null) {
            return null;
        }

        return (float) ($this->carat_weight ?? 0)
            * (float) ($this->dia_price_calculate ?? 0)
            * (float) ($this->dollar_price ?? 0);
    }

    /** Excel R = J / 5 */
    public function getDiamondGramAttribute(): ?float
    {
        if ($this->carat_weight === null) {
            return null;
        }

        return (float) $this->carat_weight / self::CARAT_TO_DIAMOND_GRAM;
    }

    /** Excel S = F − R */
    public function getGoldGramAttribute(): ?float
    {
        if ($this->gram === null && $this->diamond_gram === null) {
            return null;
        }

        return (float) ($this->gram ?? 0) - (float) ($this->diamond_gram ?? 0);
    }

    /** Excel U = (T / 20) * 16 */
    public function getPe12PriceAttribute(): ?float
    {
        if ($this->pe16_price === null) {
            return null;
        }

        return ((float) $this->pe16_price / 20.0) * 16.0;
    }

    /** Excel V = U / 16.329 */
    public function getGramPriceAttribute(): ?float
    {
        if ($this->pe12_price === null) {
            return null;
        }

        return (float) $this->pe12_price / self::GRAM_PRICE_DIVISOR;
    }

    /** Excel W = S * V */
    public function getGoldValueAttribute(): ?float
    {
        if ($this->gold_gram === null && $this->gram_price === null) {
            return null;
        }

        return (float) ($this->gold_gram ?? 0) * (float) ($this->gram_price ?? 0);
    }

    /**
     * Signed amount for Excel column X in card price (Q + W + X + Z).
     * Manual entry is stored positive and subtracted; empty column defaults to −W.
     */
    public function goldValueMinusContribution(): ?float
    {
        $stored = $this->attributes['gold_value_minus'] ?? null;
        if ($stored !== null) {
            return -abs((float) $stored);
        }

        $gold = $this->gold_value;

        return $gold === null ? null : -1 * (float) $gold;
    }
}
