<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class GoldAcTransfer extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_gold_ac_transfers';

    protected $fillable = [
        'organization_id',
        'transfer_group',
        'source_inventory_id',
        'target_inventory_id',
        'item_code',
        'item_name',
        'item_group',
        'item_group_id',
        'item_type',
        'item_type_id',
        'item_category',
        'item_category_id',
        'density',
        'density_id',
        'density_prefix',
        'original_k',
        'original_p',
        'original_y',
        'original_gram',
        'quantity',
        'from_branch',
        'from_branch_id',
        'to_branch',
        'to_branch_id',
        'transfer_date',
        'reference_no',
        'notes',
    ];

    protected $casts = [
        'original_k' => 'float',
        'original_p' => 'float',
        'original_y' => 'float',
        'original_gram' => 'float',
        'quantity' => 'float',
        'transfer_date' => 'date:Y-m-d',
    ];
}
