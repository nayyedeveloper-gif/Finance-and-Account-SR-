<?php

namespace App\Modules\Auth\Models;

use App\Support\HasUuid;
use Laravel\Sanctum\PersonalAccessToken as SanctumPersonalAccessToken;

class PersonalAccessToken extends SanctumPersonalAccessToken
{
    use HasUuid;

    public $incrementing = false;

    protected $keyType = 'string';
}
