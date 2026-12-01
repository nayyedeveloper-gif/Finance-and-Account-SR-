<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Density extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_densities';

    protected $fillable = [
        'organization_id',
        'name',
        'prefix',
    ];
}
