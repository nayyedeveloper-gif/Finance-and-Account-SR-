<?php

namespace App\Modules;

use Illuminate\Support\Facades\Schema;
use Illuminate\Support\ServiceProvider;

abstract class ModuleServiceProvider extends ServiceProvider
{
    protected string $moduleName = '';

    public function boot(): void
    {
        $this->loadMigrationsFrom($this->modulePath('Migrations'));
        $this->registerRoutes();
    }

    public function register(): void
    {
        $this->registerServices();
    }

    protected function registerRoutes(): void
    {
        $routesFile = $this->modulePath('Routes/api.php');

        if (file_exists($routesFile)) {
            $this->app['router']->group([
                'prefix' => 'api/v1',
                'middleware' => ['api'],
            ], $routesFile);
        }
    }

    protected function registerServices(): void
    {
        // Override in child classes to bind module-specific services
    }

    /**
     * Permission seeding is ~150 queries, so it must never run on web requests;
     * artisan commands (migrate, route:cache, queue workers) keep it in sync.
     * (Workbench trim: swallow DB errors so artisan boots before the
     * database file/migrations exist — main project's version throws.)
     */
    protected function shouldSyncPermissions(): bool
    {
        try {
            return $this->app->runningInConsole()
                && Schema::hasTable('permissions');
        } catch (\Throwable) {
            return false;
        }
    }

    protected function modulePath(string $path = ''): string
    {
        $base = app_path("Modules/{$this->moduleName}");

        return $path === '' ? $base : "{$base}/{$path}";
    }
}
