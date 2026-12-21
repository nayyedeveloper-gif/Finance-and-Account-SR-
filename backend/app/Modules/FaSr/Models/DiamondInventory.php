<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class DiamondInventory extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_diamond_inventories';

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
        'every_long_string_ring',
        'diamond_qty',
        'gem_qty',
        'diamond_carat',
        'gem_carat',
        'total_gram',
        'original_price',
        'adjustment',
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
        'diamond_qty' => 'float',
        'gem_qty' => 'float',
        'diamond_carat' => 'float',
        'gem_carat' => 'float',
        'total_gram' => 'float',
        'original_price' => 'float',
        'adjustment' => 'float',
        'opening_qty' => 'float',
        'purchase_qty' => 'float',
        'transfer_in_qty' => 'float',
        'transfer_out_qty' => 'float',
        'out_qty' => 'float',
    ];

    /**
     * Virtual: Excel S = SUMIFS(GIA Detail!AA by Item Code).
     * Set by controller via withGiaPrice().
     */
    protected $appends = [
        'gia_price',
        'ready_to_sale_price',
        'closing_qty',
        'closing_amount',
    ];

    /** @var float|null */
    protected $giaPriceOverride = null;

    public function withAdjustment(?DiamondAdjustment $adjustment): self
    {
        if ($adjustment === null) {
            return $this;
        }

        foreach (['diamond_qty', 'gem_qty', 'diamond_carat', 'gem_carat', 'total_gram'] as $field) {
            $value = $adjustment->getAttribute('finish_'.$field);
            if ($value !== null) {
                $this->setAttribute($field, $value);
            }
        }

        if ($adjustment->finish_amount !== null) {
            $this->adjustment = $adjustment->adj_amount;
        }

        return $this;
    }

    public function withGiaPrice(?float $sum): self
    {
        $this->giaPriceOverride = $sum;
        // Force append refresh
        $this->append('gia_price');

        return $this;
    }

    /** Excel S */
    public function getGiaPriceAttribute(): ?float
    {
        return $this->giaPriceOverride;
    }

    /** Excel U = R + S + T */
    public function getReadyToSalePriceAttribute(): ?float
    {
        $r = $this->original_price;
        $s = $this->gia_price;
        $t = $this->adjustment;
        if ($r === null && $s === null && $t === null) {
            return null;
        }

        return (float) ($r ?? 0) + (float) ($s ?? 0) + (float) ($t ?? 0);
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

    /** Excel AC = AB * U */
    public function getClosingAmountAttribute(): ?float
    {
        $ab = $this->closing_qty;
        $u = $this->ready_to_sale_price;
        if ($ab === null || $u === null) {
            return null;
        }

        return (float) $ab * (float) $u;
    }
}
