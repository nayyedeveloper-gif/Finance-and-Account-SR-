<?php

use App\Modules\Vouchers\Controllers\SalesInvoiceController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'org.context'])->prefix('vouchers')->group(function () {
    Route::get('sales-invoices', [SalesInvoiceController::class, 'index'])
        ->middleware('permission:vouchers.sales_invoices.view');
    Route::post('sales-invoices', [SalesInvoiceController::class, 'store'])
        ->middleware('permission:vouchers.sales_invoices.create');
    Route::get('sales-invoices/{id}', [SalesInvoiceController::class, 'show'])
        ->middleware('permission:vouchers.sales_invoices.view');
    Route::put('sales-invoices/{id}', [SalesInvoiceController::class, 'update'])
        ->middleware('permission:vouchers.sales_invoices.update');
    Route::delete('sales-invoices/{id}', [SalesInvoiceController::class, 'destroy'])
        ->middleware('permission:vouchers.sales_invoices.delete');
});
