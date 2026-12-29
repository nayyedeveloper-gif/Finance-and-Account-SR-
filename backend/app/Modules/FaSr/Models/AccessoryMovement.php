<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class AccessoryMovement extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_accessory_movements';

    protected $fillable = [
        'organization_id',
        'item_id',
        'item_code',
        'branch_id',
        'movement_date',
        'movement_type',
        'quantity',
        'unit_price',
        'amount',
        'document_id',
        'sales_invoice_id',
        'remarks',
    ];

    protected $casts = [
        'movement_date' => 'date:Y-m-d',
        'quantity' => 'float',
        'unit_price' => 'float',
        'amount' => 'float',
    ];
}
