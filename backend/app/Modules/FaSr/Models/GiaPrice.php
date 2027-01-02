<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Database\Eloquent\Relations\HasMany;

class GiaPrice extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_gia_prices';

    protected $fillable = [
        'organization_id',
        'sort_order',
        'register_date',
        'item_code',
        'item_category',
        'qty',
        'total_gram',
        'side_diamond_value',
    ];

    protected $casts = [
        'register_date' => 'date:Y-m-d',
        'sort_order' => 'integer',
        'qty' => 'float',
        'total_gram' => 'float',
        'side_diamond_value' => 'float',
    ];

    protected $appends = [
        'price',
    ];

    protected $with = ['cards'];

    public function cards(): HasMany
    {
        return $this->hasMany(GiaPriceCard::class, 'gia_price_id')
            ->orderBy('sort_order')
            ->orderBy('created_at');
    }

    /**
     * Excel AA = Σ(Q + W + X + Z)
     * Q = GIA စိန်ဖိုး, W = ရွှေဖိုး, X = ရွှေဖိုး (−) typed by the user,
     * Z = Other Plus. An empty X stays empty and is not auto-filled with −W.
     * Y (ဘေးစိန်ဖိုး) is not part of Price.
     *
     * Feeds Diamond Inventory "GIA Price"
     * (Excel: =SUMIFS('GIA Detail'!AA:AA, Item Code)).
     */
    public function getPriceAttribute(): ?float
    {
        $cards = $this->relationLoaded('cards') ? $this->cards : $this->cards()->get();
        if ($cards->isEmpty()) {
            return null;
        }

        $sum = 0.0;
        $any = false;
        foreach ($cards as $card) {
            $q = $card->gia_diamond_value;
            $w = $card->gold_value;
            $x = $card->goldValueMinusContribution();
            $z = $card->other_plus;
            if ($q === null && $w === null && $x === null && $z === null) {
                continue;
            }
            $any = true;
            $sum += (float) ($q ?? 0) + (float) ($w ?? 0) + (float) ($x ?? 0) + (float) ($z ?? 0);
        }

        return $any ? $sum : null;
    }
}
