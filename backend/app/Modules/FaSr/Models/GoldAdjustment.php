<?php

namespace App\Modules\FaSr\Models;

use App\Modules\FaSr\Support\GoldWeight;
use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class GoldAdjustment extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_gold_adjustments';

    protected $fillable = [
        'organization_id',
        'sort_order',
        'adjustment_date',
        'repair_invoice',
        'item_code',
        'inventory_id',
        'item_category',
        'original_kyat',
        'original_pe',
        'original_ywe',
        'finish_kyat',
        'finish_pe',
        'finish_ywe',
        'remark',
    ];

    protected $casts = [
        'adjustment_date' => 'date:Y-m-d',
        'sort_order' => 'integer',
        'original_kyat' => 'float',
        'original_pe' => 'float',
        'original_ywe' => 'float',
        'finish_kyat' => 'float',
        'finish_pe' => 'float',
        'finish_ywe' => 'float',
    ];

    protected $appends = [
        'original_gram',
        'finish_gram',
        'adj_gram',
        'adj_kyat',
        'adj_pe',
        'adj_ywe',
    ];

    public function getOriginalGramAttribute(): ?float
    {
        return GoldWeight::gramOf($this->original_kyat, $this->original_pe, $this->original_ywe);
    }

    public function getFinishGramAttribute(): ?float
    {
        return GoldWeight::gramOf($this->finish_kyat, $this->finish_pe, $this->finish_ywe);
    }

    /** Adjustment Gram = Finish − Original. */
    public function getAdjGramAttribute(): ?float
    {
        $values = [$this->finish_gram, $this->original_gram];
        if (! array_filter($values, fn ($value) => $value !== null)) {
            return null;
        }

        return (float) ($this->finish_gram ?? 0) - (float) ($this->original_gram ?? 0);
    }

    public function getAdjKyatAttribute(): ?int
    {
        return GoldWeight::decompose($this->adj_gram)['kyat'] ?? null;
    }

    public function getAdjPeAttribute(): ?int
    {
        return GoldWeight::decompose($this->adj_gram)['pe'] ?? null;
    }

    public function getAdjYweAttribute(): ?float
    {
        return GoldWeight::decompose($this->adj_gram)['ywe'] ?? null;
    }
    public function inventory()
    {
        return $this->belongsTo(GoldInventory::class, 'inventory_id')->withTrashed();
    }
}
