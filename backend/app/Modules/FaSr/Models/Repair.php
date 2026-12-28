<?php

namespace App\Modules\FaSr\Models;

use App\Modules\Core\Models\Branch;
use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Repair extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_repairs';

    protected $fillable = [
        'organization_id',
        'branch_id',
        'inventory_id',
        'jewellery_type',
        'repair_type',
        'repair_no',
        'repair_date',
        'status',
        'item_code',
        'item_group',
        'item_category',
        'diamond_qty',
        'gem_qty',
        'diamond_carat',
        'gem_carat',
        'total_gram',
        'ready_to_sale_price',
        'ready_to_sale_gram',
        'kyat',
        'pe',
        'ywe',
        'gram',
        'sr_voucher_no',
        'repair_reason',
        'due_date',
        'seller_name',
        'manager_name',
        'accounts_ack',
        'finished_date',
        'finished_payload',
        'total_charges',
    ];

    protected $casts = [
        'repair_date' => 'date:Y-m-d',
        'due_date' => 'date:Y-m-d',
        'finished_date' => 'date:Y-m-d',
        'diamond_qty' => 'float',
        'gem_qty' => 'float',
        'diamond_carat' => 'float',
        'gem_carat' => 'float',
        'total_gram' => 'float',
        'ready_to_sale_price' => 'float',
        'ready_to_sale_gram' => 'float',
        'kyat' => 'float',
        'pe' => 'float',
        'ywe' => 'float',
        'gram' => 'float',
        'finished_payload' => 'array',
        'total_charges' => 'float',
    ];

    public function branch()
    {
        return $this->belongsTo(Branch::class, 'branch_id');
    }
}
