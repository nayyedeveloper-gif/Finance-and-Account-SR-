<?php

namespace App\Providers;

use App\Support\OrganizationContext;
use App\Modules\Audit\Services\AuditService;
use App\Modules\Auth\Services\PermissionService;
use App\Modules\Settings\Services\SettingsService;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\ServiceProvider;
use Illuminate\Support\Str;

class AppServiceProvider extends ServiceProvider
{
    public function register(): void
    {
        $this->app->scoped(OrganizationContext::class);
        $this->app->singleton(AuditService::class);
        $this->app->singleton(PermissionService::class);
        $this->app->singleton(SettingsService::class);
    }

    public function boot(): void
    {
        // Whole branches share one office NAT IP and punch at the same time, so
        // throttle guesses per account; the per-IP cap still stops code spraying.
        RateLimiter::for('employee-login', function (Request $request) {
            $code = Str::lower(trim((string) $request->input('employee_code')));
            $ip = (string) $request->ip();

            return [
                Limit::perMinute(5)->by("employee-login:{$code}|{$ip}"),
                Limit::perMinute(300)->by("employee-login-ip:{$ip}"),
            ];
        });
    }
}
