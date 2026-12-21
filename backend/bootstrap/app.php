<?php

use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        channels: __DIR__.'/../routes/channels.php',
        health: '/up',
    )
    ->withCommands([
        \App\Console\Commands\AuditUnmappedInventoryMasterData::class,
        \App\Console\Commands\BackfillInventoryMasterDataIds::class,
    ])
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->alias([
            'org.context' => \App\Support\OrganizationContextMiddleware::class,
            'super.admin' => \App\Modules\Auth\Middleware\RequireSuperAdmin::class,
            'permission' => \App\Modules\Auth\Middleware\CheckPermission::class,
            'abilities' => \Laravel\Sanctum\Http\Middleware\CheckAbilities::class,
            'ability' => \Laravel\Sanctum\Http\Middleware\CheckForAnyAbility::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        //
    })->create();
