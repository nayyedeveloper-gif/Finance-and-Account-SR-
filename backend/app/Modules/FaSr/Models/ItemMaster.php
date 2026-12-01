<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class ItemMaster extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_item_masters';

    protected $fillable = [
        'organization_id',
        'item_code',
        'item_group',
        'item_type',
        'item_category',
        'item_name',
        'density',
        'density_prefix',
        'production_type',
        'smith_name',
        'every_long_string_ring',
        'dia_qty',
        'gems_qty',
        'diamond_carat',
        'gems_carat',
        'total_gram',
        'original_price',
        'ready_to_sale_price',
    ];

    protected $casts = [
        'dia_qty' => 'float',
        'gems_qty' => 'float',
        'diamond_carat' => 'float',
        'gems_carat' => 'float',
        'total_gram' => 'float',
        'original_price' => 'float',
        'ready_to_sale_price' => 'float',
    ];
}
