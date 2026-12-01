<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class ProductionType extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_production_types';

    protected $fillable = [
        'organization_id',
        'name',
    ];
}
