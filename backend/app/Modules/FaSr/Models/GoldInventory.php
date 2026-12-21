<?php

namespace App\Modules\FaSr\Models;

use App\Modules\FaSr\Support\GoldWeight;
use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class GoldInventory extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_gold_inventories';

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
        'original_kyat',
        'original_pe',
        'original_ywe',
        'adjustment_gram',
        'pan_theim_kyat',
        'pan_theim_pe',
        'pan_theim_ywe',
        'let_khar_kyat',
        'let_khar_pe',
        'let_khar_ywe',
        'let_lee_kyat',
        'let_lee_pe',
        'let_lee_ywe',
        'pan_theim_fee',
        'let_khar_fee',
        'let_lee_fee',
        'gem_opening',
        'gem_amount',
        'plate_fee',
        'gold_price',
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
        'original_kyat' => 'float',
        'original_pe' => 'float',
        'original_ywe' => 'float',
        'adjustment_gram' => 'float',
        'pan_theim_kyat' => 'float',
        'pan_theim_pe' => 'float',
        'pan_theim_ywe' => 'float',
        'let_khar_kyat' => 'float',
        'let_khar_pe' => 'float',
        'let_khar_ywe' => 'float',
        'let_lee_kyat' => 'float',
        'let_lee_pe' => 'float',
        'let_lee_ywe' => 'float',
        'pan_theim_fee' => 'float',
        'let_khar_fee' => 'float',
        'let_lee_fee' => 'float',
        'gem_opening' => 'float',
        'gem_amount' => 'float',
        'plate_fee' => 'float',
        'gold_price' => 'float',
        'opening_qty' => 'float',
        'purchase_qty' => 'float',
        'transfer_in_qty' => 'float',
        'transfer_out_qty' => 'float',
        'out_qty' => 'float',
    ];

    /**
     * Computed columns (Excel P/QRS/U..X/AB/AF/AJ/AR/AY/AZ) are virtual — never stored.
     */
    protected $appends = [
        'original_gram',
        'adj_kyat',
        'adj_pe',
        'adj_ywe',
        'update_kyat',
        'update_pe',
        'update_ywe',
        'update_gram',
        'pan_theim_gram',
        'let_khar_gram',
        'let_lee_gram',
        'purchase_amount',
        'closing_qty',
        'closing_gram',
    ];

    public function withAdjustment(?GoldAdjustment $adjustment): self
    {
        if ($adjustment === null) {
            return $this;
        }

        if ($adjustment->adj_gram !== null) {
            $this->adjustment_gram = $adjustment->adj_gram;
        }
        $this->setAttribute('adjustment_id', $adjustment->id);

        return $this;
    }

    /** Excel P = ((((O/8)+N)/16)+M)*16.329 */
    public function getOriginalGramAttribute(): ?float
    {
        return GoldWeight::gramOf($this->original_kyat, $this->original_pe, $this->original_ywe);
    }

    public function getAdjKyatAttribute(): ?int
    {
        return GoldWeight::decompose($this->adjustment_gram)['kyat'] ?? null;
    }

    public function getAdjPeAttribute(): ?int
    {
        return GoldWeight::decompose($this->adjustment_gram)['pe'] ?? null;
    }

    public function getAdjYweAttribute(): ?float
    {
        return GoldWeight::decompose($this->adjustment_gram)['ywe'] ?? null;
    }

    /** Excel X = P + T (Update = Original + Adjustment). */
    public function getUpdateGramAttribute(): ?float
    {
        $values = [$this->original_gram, $this->adjustment_gram];
        if (! array_filter($values, fn ($value) => $value !== null)) {
            return null;
        }

        return (float) ($this->original_gram ?? 0) + (float) ($this->adjustment_gram ?? 0);
    }

    public function getUpdateKyatAttribute(): ?int
    {
        return GoldWeight::decompose($this->update_gram)['kyat'] ?? null;
    }

    public function getUpdatePeAttribute(): ?int
    {
        return GoldWeight::decompose($this->update_gram)['pe'] ?? null;
    }

    public function getUpdateYweAttribute(): ?float
    {
        return GoldWeight::decompose($this->update_gram)['ywe'] ?? null;
    }

    public function getPanTheimGramAttribute(): ?float
    {
        return GoldWeight::gramOf($this->pan_theim_kyat, $this->pan_theim_pe, $this->pan_theim_ywe);
    }

    public function getLetKharGramAttribute(): ?float
    {
        return GoldWeight::gramOf($this->let_khar_kyat, $this->let_khar_pe, $this->let_khar_ywe);
    }

    public function getLetLeeGramAttribute(): ?float
    {
        return GoldWeight::gramOf($this->let_lee_kyat, $this->let_lee_pe, $this->let_lee_ywe);
    }

    /**
     * Excel AR = originalKyatTotal*AQ + panTheimKyatTotal*AQ + AK + AO + AP
     * (let_khar_fee / let_lee_fee are informational — the workbook does not add them).
     */
    public function getPurchaseAmountAttribute(): ?float
    {
        $originalKyat = GoldWeight::kyatTotalOf($this->original_kyat, $this->original_pe, $this->original_ywe);
        $panTheimKyat = GoldWeight::kyatTotalOf($this->pan_theim_kyat, $this->pan_theim_pe, $this->pan_theim_ywe);
        $parts = [
            $this->gold_price,
            $originalKyat,
            $panTheimKyat,
            $this->pan_theim_fee,
            $this->gem_amount,
            $this->plate_fee,
        ];
        if (! array_filter($parts, fn ($value) => $value !== null)) {
            return null;
        }

        return ($originalKyat ?? 0) * ($this->gold_price ?? 0)
            + ($panTheimKyat ?? 0) * ($this->gold_price ?? 0)
            + (float) ($this->pan_theim_fee ?? 0)
            + (float) ($this->gem_amount ?? 0)
            + (float) ($this->plate_fee ?? 0);
    }

    /** Excel AY = AT + AU - AW */
    public function getClosingQtyAttribute(): ?float
    {
        $values = [$this->opening_qty, $this->purchase_qty, $this->out_qty];
        if (! array_filter($values, fn ($value) => $value !== null)) {
            return null;
        }

        return (float) ($this->opening_qty ?? 0)
            + (float) ($this->purchase_qty ?? 0)
            - (float) ($this->out_qty ?? 0);
    }

    /** Excel AZ = AY * X */
    public function getClosingGramAttribute(): ?float
    {
        $qty = $this->closing_qty;
        $gram = $this->update_gram;
        if ($qty === null || $gram === null) {
            return null;
        }

        return (float) $qty * (float) $gram;
    }
}
