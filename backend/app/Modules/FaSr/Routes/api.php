<?php

use App\Modules\FaSr\Controllers\StockItemController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'org.context'])->prefix('fa-sr')->group(function () {
    Route::get('stocks', [StockItemController::class, 'stockTypes'])
        ->middleware('permission:fa_sr.diamond_stock.view');

    Route::get('stocks/{stock}/items', [StockItemController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');

    Route::get('stocks/{stock}/export', [StockItemController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');

    Route::post('stocks/{stock}/import', [StockItemController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');

    Route::get('stocks/{stock}/items/{id}', [StockItemController::class, 'show'])
        ->middleware('permission:fa_sr.diamond_stock.view');

    Route::post('stocks/{stock}/items', [StockItemController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');

    Route::put('stocks/{stock}/items/{id}', [StockItemController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');

    Route::delete('stocks/{stock}/items/{id}', [StockItemController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.delete');
});
