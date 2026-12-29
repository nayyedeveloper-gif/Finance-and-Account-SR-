<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class AccessoryItem extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_accessory_items';

    protected $fillable = [
        'organization_id',
        'sort_order',
        'item_code',
        'item_name',
        'unit',
        'price',
    ];

    protected $casts = [
        'price' => 'float',
        'sort_order' => 'integer',
    ];
}
