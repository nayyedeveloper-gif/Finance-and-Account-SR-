<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class MasterLookup extends Model
{
    use HasUuid;
    use SoftDeletes;

    public const KIND_TRANSACTION_TYPE = 'transaction_type';

    protected $table = 'fa_sr_master_lookups';

    protected $fillable = [
        'organization_id',
        'kind',
        'code',
        'name',
        'name_en',
        'sort_order',
        'status',
    ];

    protected $casts = [
        'sort_order' => 'integer',
    ];
}
