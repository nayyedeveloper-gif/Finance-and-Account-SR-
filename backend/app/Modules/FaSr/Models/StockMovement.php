<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class StockMovement extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_stock_movements';

    protected $fillable = [
        'organization_id',
        'inventory_id',
        'item_code',
        'branch',
        'branch_id',
        'movement_type',
        'quantity',
        'transfer_group',
        'movement_date',
        'reference_no',
        'notes',
        'meta',
    ];

    protected $casts = [
        'quantity' => 'float',
        'movement_date' => 'date:Y-m-d',
        'meta' => 'array',
    ];
}
