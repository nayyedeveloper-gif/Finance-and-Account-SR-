<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class ItemCategory extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_item_categories';

    protected $fillable = [
        'organization_id',
        'name',
    ];
}
