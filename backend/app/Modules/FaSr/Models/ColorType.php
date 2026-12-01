<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class ColorType extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_color_types';

    protected $fillable = [
        'organization_id',
        'name',
    ];
}
