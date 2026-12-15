<?php

use App\Modules\Auth\Controllers\AuthController;
use App\Modules\Auth\Controllers\UserController;
use App\Modules\Auth\Controllers\RoleController;
use App\Modules\Auth\Controllers\ModuleController;
use App\Modules\Auth\Controllers\ModuleUpdateHistoryController;
use App\Modules\Auth\Controllers\DatabaseController;
use Illuminate\Support\Facades\Route;

// Public
Route::post('auth/login', [AuthController::class, 'login']);

// Authenticated
Route::middleware(['auth:sanctum', 'org.context'])->group(function () {
    Route::post('auth/logout', [AuthController::class, 'logout']);
    Route::get('auth/me', [AuthController::class, 'me']);

    // Module update histories — viewable by all logged-in users
    Route::get('module-update-histories', [ModuleUpdateHistoryController::class, 'index']);

    // Super admin only — User Management
    Route::middleware(['super.admin'])->prefix('admin')->group(function () {
        // Users
        Route::get('users', [UserController::class, 'index']);
        Route::post('users', [UserController::class, 'store']);
        Route::get('users/{id}', [UserController::class, 'show']);
        Route::put('users/{id}', [UserController::class, 'update']);
        Route::delete('users/{id}', [UserController::class, 'destroy']);
        Route::post('users/{id}/roles', [UserController::class, 'assignRoles']);
        Route::get('users/{id}/permissions', [UserController::class, 'permissions']);
        Route::post('users/{id}/reset-password', [UserController::class, 'resetPassword']);
        Route::post('users/{id}/toggle-status', [UserController::class, 'toggleStatus']);

        // User & Access Management permission matrix
        Route::get('access-matrix', [\App\Modules\Auth\Controllers\AccessMatrixController::class, 'index']);

        // Roles
        Route::get('roles', [RoleController::class, 'index']);
        Route::post('roles', [RoleController::class, 'store']);
        Route::get('roles/{id}', [RoleController::class, 'show']);
        Route::put('roles/{id}', [RoleController::class, 'update']);
        Route::delete('roles/{id}', [RoleController::class, 'destroy']);
        Route::post('roles/{id}/permissions', [RoleController::class, 'assignPermissions']);

        // Modules + Permissions
        Route::get('modules', [ModuleController::class, 'index']);
        Route::patch('modules/{id}/toggle', [ModuleController::class, 'toggle']);
        Route::get('permissions', [ModuleController::class, 'permissions']);

        // Branches (for dropdowns)
        Route::get('branches', [ModuleController::class, 'branches']);

        // Database backup download
        Route::get('database/download', [DatabaseController::class, 'download']);

        // Module update histories — create/edit/delete by super admin
        Route::post('module-update-histories', [ModuleUpdateHistoryController::class, 'store']);
        Route::put('module-update-histories/{id}', [ModuleUpdateHistoryController::class, 'update']);
        Route::delete('module-update-histories/{id}', [ModuleUpdateHistoryController::class, 'destroy']);
    });
});
