<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class SmithName extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_smith_names';

    protected $fillable = [
        'organization_id',
        'name',
        'phone_number',
        'address',
    ];
}
