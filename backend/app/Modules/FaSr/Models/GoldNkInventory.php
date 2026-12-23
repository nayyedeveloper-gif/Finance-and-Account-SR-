<?php

namespace App\Modules\FaSr\Models;

use App\Modules\FaSr\Support\GoldWeight;
use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class GoldNkInventory extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_gold_nk_inventories';

    protected $fillable = [
        'organization_id',
        'sort_order',
        'register_date',
        'goldsmith_date',
        'item_code',
        'item_group',
        'item_group_id',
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
        'original_k',
        'original_p',
        'original_y',
        'original_gram',
        'pan_theim_fee',
        'let_khar_fee',
        'let_lee_fee',
        'gold_price',
        'purchase_amount',
        'internal_purchase',
        'branch_id',
        'branch_name',
        'opening_qty',
        'purchase_qty',
        'out_of_date',
        'out_qty',
        'out_type',
        'closing_qty',
        'closing_gram',
        'deleted_by',
    ];

    protected $casts = [
        'register_date' => 'date:Y-m-d',
        'goldsmith_date' => 'date:Y-m-d',
        'out_of_date' => 'date:Y-m-d',
        'sort_order' => 'integer',
        'original_k' => 'float',
        'original_p' => 'float',
        'original_y' => 'float',
        'original_gram' => 'float',
        'pan_theim_fee' => 'float',
        'let_khar_fee' => 'float',
        'let_lee_fee' => 'float',
        'gold_price' => 'float',
        'purchase_amount' => 'float',
        'opening_qty' => 'float',
        'purchase_qty' => 'float',
        'out_qty' => 'float',
        'closing_qty' => 'float',
        'closing_gram' => 'float',
    ];

    protected static function booted(): void
    {
        static::saving(function (GoldNkInventory $row): void {
            $row->recomputeDerived();
        });
    }

    /** Server-side workbook formulas. Always overwrite stored derived columns. */
    public function recomputeDerived(): void
    {
        $this->original_gram = GoldWeight::gramOf($this->original_k, $this->original_p, $this->original_y);

        $kyatTotal = GoldWeight::kyatTotalOf($this->original_k, $this->original_p, $this->original_y);
        if ($this->gold_price !== null) {
            $this->purchase_amount = (($kyatTotal ?? 0) * (float) $this->gold_price)
                + (float) ($this->pan_theim_fee ?? 0);
        } elseif ($kyatTotal === null && $this->purchase_amount === null) {
            $this->purchase_amount = null;
        }

        $qtyParts = [$this->opening_qty, $this->purchase_qty, $this->out_qty];
        if (! array_filter($qtyParts, fn ($value) => $value !== null)) {
            $this->closing_qty = null;
        } else {
            $this->closing_qty = (float) ($this->opening_qty ?? 0)
                + (float) ($this->purchase_qty ?? 0)
                - (float) ($this->out_qty ?? 0);
        }

        if ($this->closing_qty === null || $this->original_gram === null) {
            $this->closing_gram = null;
        } else {
            $this->closing_gram = (float) $this->closing_qty * (float) $this->original_gram;
        }
    }
}
