<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AccessoryDocumentLine extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_accessory_document_lines';

    protected $fillable = [
        'document_id',
        'item_id',
        'item_code',
        'item_name',
        'unit',
        'quantity',
        'unit_price',
        'amount',
        'remarks',
        'sort_order',
    ];

    protected $casts = [
        'quantity' => 'float',
        'unit_price' => 'float',
        'amount' => 'float',
        'sort_order' => 'integer',
    ];

    public function document(): BelongsTo
    {
        return $this->belongsTo(AccessoryDocument::class, 'document_id');
    }
}
