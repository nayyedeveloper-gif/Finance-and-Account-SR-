<?php

use App\Modules\Audit\Controllers\AuditController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'org.context'])->group(function () {
    // Desktop app activity logs (page views, CRUD, login/logout, errors)
    Route::post('audit/desktop-activity', [AuditController::class, 'logDesktopActivity']);
    Route::post('audit/desktop-activity/batch', [AuditController::class, 'logDesktopActivityBatch']);

    // Audit log viewer (admin)
    Route::get('audit/logs', [AuditController::class, 'index']);
    Route::get('audit/modules', [AuditController::class, 'modules']);
});
