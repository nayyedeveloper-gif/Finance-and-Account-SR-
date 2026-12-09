<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class PlatinumAdjustment extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_platinum_adjustments';

    protected $fillable = [
        'organization_id',
        'sort_order',
        'adjustment_date',
        'repair_invoice',
        'item_code',
        'inventory_id',
        'item_category',
        'original_gram',
        'finish_gram',
        'remark',
    ];

    protected $casts = [
        'adjustment_date' => 'date:Y-m-d',
        'sort_order' => 'integer',
        'original_gram' => 'float',
        'finish_gram' => 'float',
    ];

    protected $appends = [
        'adj_gram',
    ];

    /** Excel: G = F − E */
    public function getAdjGramAttribute(): ?float
    {
        if ($this->finish_gram === null && $this->original_gram === null) {
            return null;
        }

        return (float) ($this->finish_gram ?? 0) - (float) ($this->original_gram ?? 0);
    }
    public function inventory()
    {
        return $this->belongsTo(PlatinumInventory::class, 'inventory_id')->withTrashed();
    }
}
