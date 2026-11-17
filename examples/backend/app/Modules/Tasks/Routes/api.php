<?php

use App\Modules\Tasks\Controllers\TaskController;
use Illuminate\Support\Facades\Route;

// Auto-mounted under /api/v1 by ModuleServiceProvider::registerRoutes().
//
// Middleware conventions:
//   auth:sanctum   — logged-in user token required
//   org.context    — resolves OrganizationContext (tenant scoping)
//   permission:x   — CheckPermission middleware; name must match a row
//                    created in TasksServiceProvider::SECTIONS
//                    (tasks.<section>.<action>). Supports {route_param}
//                    placeholders and "a|b" OR syntax.

Route::middleware(['auth:sanctum', 'org.context'])->prefix('tasks')->group(function () {
    Route::get('/', [TaskController::class, 'index'])
        ->middleware('permission:tasks.tasks.view');

    Route::post('/', [TaskController::class, 'store'])
        ->middleware('permission:tasks.tasks.create');

    Route::get('{id}', [TaskController::class, 'show'])
        ->middleware('permission:tasks.tasks.view');

    Route::put('{id}', [TaskController::class, 'update'])
        ->middleware('permission:tasks.tasks.update');

    Route::delete('{id}', [TaskController::class, 'destroy'])
        ->middleware('permission:tasks.tasks.delete');
});
