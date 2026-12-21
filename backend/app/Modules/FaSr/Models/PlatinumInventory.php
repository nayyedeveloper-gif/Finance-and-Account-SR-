<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class PlatinumInventory extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_platinum_inventories';

    protected $fillable = [
        'organization_id',
        'sort_order',
        'register_date',
        'goldsmith_date',
        'item_code',
        'item_group',
        'item_type',
        'item_type_id',
        'item_category',
        'item_category_id',
        'item_name',
        'density',
        'density_id',
        'density_prefix',
        'production_type',
        'production_type_id',
        'smith_name',
        'smith_id',
        'colour_type',
        'colour_type_id',
        'every_long_string_ring',
        'original_gram',
        'adjustment_gram',
        'gram_price',
        'internal_purchase',
        'branch_id',
        'stock_branch',
        'stock_branch_id',
        'opening_qty',
        'purchase_qty',
        'transfer_in_qty',
        'transfer_out_qty',
        'out_of_date',
        'out_qty',
        'out_type',
    ];

    protected $casts = [
        'register_date' => 'date:Y-m-d',
        'goldsmith_date' => 'date:Y-m-d',
        'out_of_date' => 'date:Y-m-d',
        'sort_order' => 'integer',
        'original_gram' => 'float',
        'adjustment_gram' => 'float',
        'gram_price' => 'float',
        'opening_qty' => 'float',
        'purchase_qty' => 'float',
        'transfer_in_qty' => 'float',
        'transfer_out_qty' => 'float',
        'out_qty' => 'float',
    ];

    /**
     * Computed columns (Excel P/R/Y/Z) are virtual — never stored.
     */
    protected $appends = [
        'ready_to_sale_gram',
        'purchase_amount',
        'closing_qty',
        'closing_gram',
    ];

    public function withAdjustment(?PlatinumAdjustment $adjustment): self
    {
        if ($adjustment === null) {
            return $this;
        }

        if ($adjustment->adj_gram !== null) {
            $this->adjustment_gram = $adjustment->adj_gram;
        }

        return $this;
    }

    /** Excel P = N + O */
    public function getReadyToSaleGramAttribute(): ?float
    {
        $values = [
            $this->original_gram,
            $this->adjustment_gram,
        ];
        if (! array_filter($values, fn ($value) => $value !== null)) {
            return null;
        }

        return (float) ($this->original_gram ?? 0)
            + (float) ($this->adjustment_gram ?? 0);
    }

    /** Excel R = Q * N */
    public function getPurchaseAmountAttribute(): ?float
    {
        $q = $this->gram_price;
        $n = $this->original_gram;
        if ($q === null || $n === null) {
            return null;
        }

        return (float) $q * (float) $n;
    }

    /** Current branch stock = opening + purchase − sale/out. */
    public function getClosingQtyAttribute(): ?float
    {
        $values = [
            $this->opening_qty,
            $this->purchase_qty,
            $this->out_qty,
        ];
        if (! array_filter($values, fn ($value) => $value !== null)) {
            return null;
        }

        return (float) ($this->opening_qty ?? 0)
            + (float) ($this->purchase_qty ?? 0)
            - (float) ($this->out_qty ?? 0);
    }

    /** Excel Z = Y * P */
    public function getClosingGramAttribute(): ?float
    {
        $y = $this->closing_qty;
        $p = $this->ready_to_sale_gram;
        if ($y === null || $p === null) {
            return null;
        }

        return (float) $y * (float) $p;
    }
}
