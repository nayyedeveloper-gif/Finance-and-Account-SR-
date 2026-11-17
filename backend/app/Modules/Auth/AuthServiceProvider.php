<?php

namespace App\Modules\Auth;

use App\Modules\Auth\Models\PersonalAccessToken;
use App\Modules\ModuleServiceProvider;
use Laravel\Sanctum\Sanctum;

class AuthServiceProvider extends ModuleServiceProvider
{
    protected string $moduleName = 'Auth';

    public function boot(): void
    {
        parent::boot();

        Sanctum::usePersonalAccessTokenModel(PersonalAccessToken::class);
    }
}
