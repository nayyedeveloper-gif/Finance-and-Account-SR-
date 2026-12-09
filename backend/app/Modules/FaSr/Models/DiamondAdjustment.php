<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class DiamondAdjustment extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_diamond_adjustments';

    protected $fillable = [
        'organization_id',
        'sort_order',
        'adjustment_date',
        'repair_invoice',
        'item_code',
        'inventory_id',
        'item_category',
        'original_diamond_qty',
        'original_gem_qty',
        'original_diamond_carat',
        'original_gem_carat',
        'original_total_gram',
        'original_amount',
        'finish_diamond_qty',
        'finish_gem_qty',
        'finish_diamond_carat',
        'finish_gem_carat',
        'finish_total_gram',
        'finish_amount',
        'remark',
    ];

    protected $casts = [
        'adjustment_date' => 'date:Y-m-d',
        'sort_order' => 'integer',
        'original_diamond_qty' => 'float',
        'original_gem_qty' => 'float',
        'original_diamond_carat' => 'float',
        'original_gem_carat' => 'float',
        'original_total_gram' => 'float',
        'original_amount' => 'float',
        'finish_diamond_qty' => 'float',
        'finish_gem_qty' => 'float',
        'finish_diamond_carat' => 'float',
        'finish_gem_carat' => 'float',
        'finish_total_gram' => 'float',
        'finish_amount' => 'float',
    ];

    protected $appends = [
        'adj_diamond_qty',
        'adj_gem_qty',
        'adj_diamond_carat',
        'adj_gem_carat',
        'adj_total_gram',
        'adj_amount',
    ];

    /** Excel: Q = K - E */
    public function getAdjDiamondQtyAttribute(): ?float
    {
        return $this->diff($this->finish_diamond_qty, $this->original_diamond_qty);
    }

    /** Excel: R = L - F */
    public function getAdjGemQtyAttribute(): ?float
    {
        return $this->diff($this->finish_gem_qty, $this->original_gem_qty);
    }

    /** Excel: S = M - G */
    public function getAdjDiamondCaratAttribute(): ?float
    {
        return $this->diff($this->finish_diamond_carat, $this->original_diamond_carat);
    }

    /** Excel: T = N - H */
    public function getAdjGemCaratAttribute(): ?float
    {
        return $this->diff($this->finish_gem_carat, $this->original_gem_carat);
    }

    /** Excel: U = O - I */
    public function getAdjTotalGramAttribute(): ?float
    {
        return $this->diff($this->finish_total_gram, $this->original_total_gram);
    }

    /** Excel: V = P - J */
    public function getAdjAmountAttribute(): ?float
    {
        return $this->diff($this->finish_amount, $this->original_amount);
    }

    private function diff(mixed $finish, mixed $original): ?float
    {
        if ($finish === null && $original === null) {
            return null;
        }

        return (float) ($finish ?? 0) - (float) ($original ?? 0);
    }

    public function inventory()
    {
        return $this->belongsTo(DiamondInventory::class, 'inventory_id')->withTrashed();
    }
}
