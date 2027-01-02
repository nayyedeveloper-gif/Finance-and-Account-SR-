<?php

use App\Modules\FaSr\Controllers\AccessoryDocumentController;
use App\Modules\FaSr\Controllers\AccessoryStockController;
use App\Modules\FaSr\Controllers\AccountReceivableController;
use App\Modules\FaSr\Controllers\AccountingMasterController;
use App\Modules\FaSr\Controllers\AdvancePaymentController;
use App\Modules\FaSr\Controllers\BranchController;
use App\Modules\FaSr\Controllers\ColorTypeController;
use App\Modules\FaSr\Controllers\DensityController;
use App\Modules\FaSr\Controllers\EmployeeLookupController;
use App\Modules\FaSr\Controllers\DiamondAdjustmentController;
use App\Modules\FaSr\Controllers\DiamondInventoryController;
use App\Modules\FaSr\Controllers\DiamondReportController;
use App\Modules\FaSr\Controllers\PlatinumReportController;
use App\Modules\FaSr\Controllers\SalesPerformanceController;
use App\Modules\FaSr\Controllers\DiamondStockTransferController;
use App\Modules\FaSr\Controllers\FaSrUserController;
use App\Modules\FaSr\Controllers\GiaPriceController;
use App\Modules\FaSr\Controllers\GoldAdjustmentController;
use App\Modules\FaSr\Controllers\GoldAcInventoryController;
use App\Modules\FaSr\Controllers\GoldAcReportController;
use App\Modules\FaSr\Controllers\GoldAcStockTransferController;
use App\Modules\FaSr\Controllers\GoldNkInventoryController;
use App\Modules\FaSr\Controllers\GoldNkReportController;
use App\Modules\FaSr\Controllers\GoldNkStockTransferController;
use App\Modules\FaSr\Controllers\GoldInventoryController;
use App\Modules\FaSr\Controllers\GoldReportController;
use App\Modules\FaSr\Controllers\GoldStockTransferController;
use App\Modules\FaSr\Controllers\ItemCategoryController;
use App\Modules\FaSr\Controllers\ItemGroupController;
use App\Modules\FaSr\Controllers\ItemMasterController;
use App\Modules\FaSr\Controllers\ItemTypeController;
use App\Modules\FaSr\Controllers\JournalController;
use App\Modules\FaSr\Controllers\LedgerEntryController;
use App\Modules\FaSr\Controllers\MasterLookupController;
use App\Modules\FaSr\Controllers\OpeningBalanceController;
use App\Modules\FaSr\Controllers\OpeningSetupController;
use App\Modules\FaSr\Controllers\PlatinumAdjustmentController;
use App\Modules\FaSr\Controllers\PlatinumInventoryController;
use App\Modules\FaSr\Controllers\PlatinumStockTransferController;
use App\Modules\FaSr\Controllers\ProductionTypeController;
use App\Modules\FaSr\Controllers\PurchaseVoucherController;
use App\Modules\FaSr\Controllers\RepairController;
use App\Modules\FaSr\Controllers\SaleAdvanceVoucherController;
use App\Modules\FaSr\Controllers\SalesInvoiceController;
use App\Modules\FaSr\Controllers\SmithNameController;
use App\Modules\FaSr\Controllers\VoucherController;
use Illuminate\Support\Facades\Route;

Route::middleware(['auth:sanctum', 'org.context'])->prefix('fa-sr')->group(function () {
    Route::prefix('{masterType}')->whereIn('masterType', ['chart-of-accounts', 'bank-accounts'])->group(function () {
        Route::get('/', [AccountingMasterController::class, 'index'])
            ->middleware('permission:fa_sr.diamond_stock.view');
        Route::get('/template', [AccountingMasterController::class, 'template'])
            ->middleware('permission:fa_sr.diamond_stock.view');
        Route::get('/export', [AccountingMasterController::class, 'export'])
            ->middleware('permission:fa_sr.diamond_stock.view');
        Route::post('/import', [AccountingMasterController::class, 'import'])
            ->middleware('permission:fa_sr.diamond_stock.create');
        Route::post('/', [AccountingMasterController::class, 'store'])
            ->middleware('permission:fa_sr.diamond_stock.create');
        Route::put('/{id}', [AccountingMasterController::class, 'update'])
            ->middleware('permission:fa_sr.diamond_stock.update');
        Route::delete('/{id}', [AccountingMasterController::class, 'destroy'])
            ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');
    });

    Route::get('employees/lookup', [EmployeeLookupController::class, 'lookup'])
        ->middleware('permission:fa_sr.sales_invoices.view|fa_sr.purchase_vouchers.view|fa_sr.diamond_stock.view');

    Route::get('branches', [BranchController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('branches/export', [BranchController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('branches/template', [BranchController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('branches/import', [BranchController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('branches', [BranchController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('branches/{id}', [BranchController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('branches/{id}', [BranchController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('item-categories', [ItemCategoryController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('item-categories/export', [ItemCategoryController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('item-categories/template', [ItemCategoryController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('item-categories/import', [ItemCategoryController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('item-categories', [ItemCategoryController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('item-categories/{id}', [ItemCategoryController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('item-categories/{id}', [ItemCategoryController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('item-types', [ItemTypeController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('item-types/export', [ItemTypeController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('item-types/template', [ItemTypeController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('item-types/import', [ItemTypeController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('item-types', [ItemTypeController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('item-types/{id}', [ItemTypeController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('item-types/{id}', [ItemTypeController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('item-groups', [ItemGroupController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('item-groups/export', [ItemGroupController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('item-groups/template', [ItemGroupController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('item-groups/import', [ItemGroupController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('item-groups', [ItemGroupController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('item-groups/{id}', [ItemGroupController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('item-groups/{id}', [ItemGroupController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('densities', [DensityController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('densities/export', [DensityController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('densities/template', [DensityController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('densities/import', [DensityController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('densities', [DensityController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('densities/{id}', [DensityController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('densities/{id}', [DensityController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('production-types', [ProductionTypeController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('production-types/export', [ProductionTypeController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('production-types/template', [ProductionTypeController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('production-types/import', [ProductionTypeController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('production-types', [ProductionTypeController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('production-types/{id}', [ProductionTypeController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('production-types/{id}', [ProductionTypeController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('color-types', [ColorTypeController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('color-types/export', [ColorTypeController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('color-types/template', [ColorTypeController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('color-types/import', [ColorTypeController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('color-types', [ColorTypeController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('color-types/{id}', [ColorTypeController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('color-types/{id}', [ColorTypeController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('smith-names', [SmithNameController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('smith-names/export', [SmithNameController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('smith-names/template', [SmithNameController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('smith-names/import', [SmithNameController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('smith-names', [SmithNameController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('smith-names/{id}', [SmithNameController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('smith-names/{id}', [SmithNameController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('item-masters', [ItemMasterController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('item-masters/export', [ItemMasterController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('item-masters/template', [ItemMasterController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('item-masters/lookup', [ItemMasterController::class, 'lookup'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('item-masters/import', [ItemMasterController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('item-masters', [ItemMasterController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('item-masters/{id}', [ItemMasterController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('item-masters/{id}', [ItemMasterController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('gia-prices', [GiaPriceController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('gia-prices/lookup', [GiaPriceController::class, 'lookup'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('gia-prices/{id}', [GiaPriceController::class, 'show'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('gia-prices', [GiaPriceController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('gia-prices/{id}', [GiaPriceController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('gia-prices/{id}', [GiaPriceController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('repairs', [RepairController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('repairs/next-no', [RepairController::class, 'nextNo'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('repairs/lookup', [RepairController::class, 'lookup'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('repairs/item-codes', [RepairController::class, 'itemCodes'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('repairs/{id}', [RepairController::class, 'show'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('repairs', [RepairController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('repairs/{id}', [RepairController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::post('repairs/{id}/finish', [RepairController::class, 'finish'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('repairs/{id}', [RepairController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('diamond-adjustments', [DiamondAdjustmentController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('diamond-adjustments/export', [DiamondAdjustmentController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('diamond-adjustments/template', [DiamondAdjustmentController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('diamond-adjustments/lookup', [DiamondAdjustmentController::class, 'lookup'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('diamond-adjustments/{id}', [DiamondAdjustmentController::class, 'show'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('diamond-adjustments/import', [DiamondAdjustmentController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('diamond-adjustments', [DiamondAdjustmentController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('diamond-adjustments/{id}', [DiamondAdjustmentController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('diamond-adjustments/{id}', [DiamondAdjustmentController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('diamond-stock-transfers', [DiamondStockTransferController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('diamond-stock-transfers/export', [DiamondStockTransferController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');

    Route::get('diamond-inventories', [DiamondInventoryController::class, 'index'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('diamond-inventories/export', [DiamondInventoryController::class, 'export'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('diamond-inventories/template', [DiamondInventoryController::class, 'template'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::get('diamond-inventories/lookup', [DiamondInventoryController::class, 'lookup'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('diamond-inventories/import', [DiamondInventoryController::class, 'import'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('diamond-inventories/import/preflight', [DiamondInventoryController::class, 'preflightImport'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('diamond-inventories/purchase', [DiamondInventoryController::class, 'purchase'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::post('diamond-inventories/{id}/transfer', [DiamondInventoryController::class, 'transfer'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::post('diamond-inventories/{id}/sell', [DiamondInventoryController::class, 'sell'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::get('diamond-inventories/{id}/movements', [DiamondInventoryController::class, 'movements'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('diamond-inventories', [DiamondInventoryController::class, 'store'])
        ->middleware('permission:fa_sr.diamond_stock.create');
    Route::put('diamond-inventories/{id}', [DiamondInventoryController::class, 'update'])
        ->middleware('permission:fa_sr.diamond_stock.update');
    Route::delete('diamond-inventories/{id}', [DiamondInventoryController::class, 'destroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');
    Route::get('diamond-inventories/{id}/delete-check', [DiamondInventoryController::class, 'deleteCheck'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('diamond-inventories/{id}/restore', [DiamondInventoryController::class, 'restore'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');
    Route::post('diamond-inventories/bulk-delete-check', [DiamondInventoryController::class, 'bulkDeleteCheck'])
        ->middleware('permission:fa_sr.diamond_stock.view');
    Route::post('diamond-inventories/bulk-delete', [DiamondInventoryController::class, 'bulkDestroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');
    Route::delete('diamond-inventories/{id}/permanent', [DiamondInventoryController::class, 'permanentDestroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');
    Route::post('diamond-inventories/bulk-permanent', [DiamondInventoryController::class, 'bulkPermanentDestroy'])
        ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');

    Route::get('platinum-adjustments', [PlatinumAdjustmentController::class, 'index'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::get('platinum-adjustments/export', [PlatinumAdjustmentController::class, 'export'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::get('platinum-adjustments/template', [PlatinumAdjustmentController::class, 'template'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::get('platinum-adjustments/lookup', [PlatinumAdjustmentController::class, 'lookup'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::get('platinum-adjustments/{id}', [PlatinumAdjustmentController::class, 'show'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::post('platinum-adjustments/import', [PlatinumAdjustmentController::class, 'import'])
        ->middleware('permission:fa_sr.platinum_stock.create');
    Route::post('platinum-adjustments', [PlatinumAdjustmentController::class, 'store'])
        ->middleware('permission:fa_sr.platinum_stock.create');
    Route::put('platinum-adjustments/{id}', [PlatinumAdjustmentController::class, 'update'])
        ->middleware('permission:fa_sr.platinum_stock.update');
    Route::delete('platinum-adjustments/{id}', [PlatinumAdjustmentController::class, 'destroy'])
        ->middleware('permission:fa_sr.platinum_stock.view|fa_sr.platinum_stock.update|fa_sr.platinum_stock.delete');

    Route::get('platinum-stock-transfers', [PlatinumStockTransferController::class, 'index'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::get('platinum-stock-transfers/export', [PlatinumStockTransferController::class, 'export'])
        ->middleware('permission:fa_sr.platinum_stock.view');

    Route::get('platinum-inventories', [PlatinumInventoryController::class, 'index'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::get('platinum-inventories/export', [PlatinumInventoryController::class, 'export'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::get('platinum-inventories/template', [PlatinumInventoryController::class, 'template'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::get('platinum-inventories/lookup', [PlatinumInventoryController::class, 'lookup'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::post('platinum-inventories/import', [PlatinumInventoryController::class, 'import'])
        ->middleware('permission:fa_sr.platinum_stock.create');
    Route::post('platinum-inventories/import/preflight', [PlatinumInventoryController::class, 'preflightImport'])
        ->middleware('permission:fa_sr.platinum_stock.create');
    Route::post('platinum-inventories/purchase', [PlatinumInventoryController::class, 'purchase'])
        ->middleware('permission:fa_sr.platinum_stock.create');
    Route::post('platinum-inventories/{id}/transfer', [PlatinumInventoryController::class, 'transfer'])
        ->middleware('permission:fa_sr.platinum_stock.update');
    Route::post('platinum-inventories/{id}/sell', [PlatinumInventoryController::class, 'sell'])
        ->middleware('permission:fa_sr.platinum_stock.update');
    Route::get('platinum-inventories/{id}/movements', [PlatinumInventoryController::class, 'movements'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::post('platinum-inventories', [PlatinumInventoryController::class, 'store'])
        ->middleware('permission:fa_sr.platinum_stock.create');
    Route::put('platinum-inventories/{id}', [PlatinumInventoryController::class, 'update'])
        ->middleware('permission:fa_sr.platinum_stock.update');
    Route::delete('platinum-inventories/{id}', [PlatinumInventoryController::class, 'destroy'])
        ->middleware('permission:fa_sr.platinum_stock.view|fa_sr.platinum_stock.update|fa_sr.platinum_stock.delete');
    Route::get('platinum-inventories/{id}/delete-check', [PlatinumInventoryController::class, 'deleteCheck'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::post('platinum-inventories/{id}/restore', [PlatinumInventoryController::class, 'restore'])
        ->middleware('permission:fa_sr.platinum_stock.view|fa_sr.platinum_stock.update|fa_sr.platinum_stock.delete');
    Route::post('platinum-inventories/bulk-delete-check', [PlatinumInventoryController::class, 'bulkDeleteCheck'])
        ->middleware('permission:fa_sr.platinum_stock.view');
    Route::post('platinum-inventories/bulk-delete', [PlatinumInventoryController::class, 'bulkDestroy'])
        ->middleware('permission:fa_sr.platinum_stock.view|fa_sr.platinum_stock.update|fa_sr.platinum_stock.delete');
    Route::delete('platinum-inventories/{id}/permanent', [PlatinumInventoryController::class, 'permanentDestroy'])
        ->middleware('permission:fa_sr.platinum_stock.view|fa_sr.platinum_stock.update|fa_sr.platinum_stock.delete');
    Route::post('platinum-inventories/bulk-permanent', [PlatinumInventoryController::class, 'bulkPermanentDestroy'])
        ->middleware('permission:fa_sr.platinum_stock.view|fa_sr.platinum_stock.update|fa_sr.platinum_stock.delete');

    Route::get('gold-adjustments', [GoldAdjustmentController::class, 'index'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-adjustments/export', [GoldAdjustmentController::class, 'export'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-adjustments/template', [GoldAdjustmentController::class, 'template'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-adjustments/lookup', [GoldAdjustmentController::class, 'lookup'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-adjustments/{id}', [GoldAdjustmentController::class, 'show'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-adjustments/import', [GoldAdjustmentController::class, 'import'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::post('gold-adjustments', [GoldAdjustmentController::class, 'store'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::put('gold-adjustments/{id}', [GoldAdjustmentController::class, 'update'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::delete('gold-adjustments/{id}', [GoldAdjustmentController::class, 'destroy'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');

    Route::get('gold-stock-transfers', [GoldStockTransferController::class, 'index'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-stock-transfers/export', [GoldStockTransferController::class, 'export'])
        ->middleware('permission:fa_sr.gold_stock.view');

    Route::get('gold-inventories', [GoldInventoryController::class, 'index'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-inventories/export', [GoldInventoryController::class, 'export'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-inventories/template', [GoldInventoryController::class, 'template'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-inventories/lookup', [GoldInventoryController::class, 'lookup'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-inventories/import', [GoldInventoryController::class, 'import'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::post('gold-inventories/import/preflight', [GoldInventoryController::class, 'preflightImport'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::post('gold-inventories/purchase', [GoldInventoryController::class, 'purchase'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::post('gold-inventories/{id}/transfer', [GoldInventoryController::class, 'transfer'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::post('gold-inventories/{id}/sell', [GoldInventoryController::class, 'sell'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::get('gold-inventories/{id}/movements', [GoldInventoryController::class, 'movements'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-inventories', [GoldInventoryController::class, 'store'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::put('gold-inventories/{id}', [GoldInventoryController::class, 'update'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::delete('gold-inventories/{id}', [GoldInventoryController::class, 'destroy'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');
    Route::get('gold-inventories/{id}/delete-check', [GoldInventoryController::class, 'deleteCheck'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-inventories/{id}/restore', [GoldInventoryController::class, 'restore'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');
    Route::post('gold-inventories/bulk-delete-check', [GoldInventoryController::class, 'bulkDeleteCheck'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-inventories/bulk-delete', [GoldInventoryController::class, 'bulkDestroy'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');
    Route::delete('gold-inventories/{id}/permanent', [GoldInventoryController::class, 'permanentDestroy'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');
    Route::post('gold-inventories/bulk-permanent', [GoldInventoryController::class, 'bulkPermanentDestroy'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');

    Route::get('gold-ac-stock-transfers', [GoldAcStockTransferController::class, 'index'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-ac-stock-transfers/export', [GoldAcStockTransferController::class, 'export'])
        ->middleware('permission:fa_sr.gold_stock.view');

    Route::get('gold-ac-inventories', [GoldAcInventoryController::class, 'index'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-ac-inventories/export', [GoldAcInventoryController::class, 'export'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-ac-inventories/template', [GoldAcInventoryController::class, 'template'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-ac-inventories/import', [GoldAcInventoryController::class, 'import'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::post('gold-ac-inventories/import/preflight', [GoldAcInventoryController::class, 'preflightImport'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::post('gold-ac-inventories/{id}/transfer', [GoldAcInventoryController::class, 'transfer'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::post('gold-ac-inventories/{id}/sell', [GoldAcInventoryController::class, 'sell'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::get('gold-ac-inventories/{id}/movements', [GoldAcInventoryController::class, 'movements'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-ac-inventories', [GoldAcInventoryController::class, 'store'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::put('gold-ac-inventories/{id}', [GoldAcInventoryController::class, 'update'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::delete('gold-ac-inventories/{id}', [GoldAcInventoryController::class, 'destroy'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');
    Route::get('gold-ac-inventories/{id}/delete-check', [GoldAcInventoryController::class, 'deleteCheck'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-ac-inventories/{id}/restore', [GoldAcInventoryController::class, 'restore'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');
    Route::post('gold-ac-inventories/bulk-delete-check', [GoldAcInventoryController::class, 'bulkDeleteCheck'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-ac-inventories/bulk-delete', [GoldAcInventoryController::class, 'bulkDestroy'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');

    Route::get('gold-nk-stock-transfers', [GoldNkStockTransferController::class, 'index'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-nk-stock-transfers/export', [GoldNkStockTransferController::class, 'export'])
        ->middleware('permission:fa_sr.gold_stock.view');

    Route::get('gold-nk-inventories', [GoldNkInventoryController::class, 'index'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-nk-inventories/export', [GoldNkInventoryController::class, 'export'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::get('gold-nk-inventories/template', [GoldNkInventoryController::class, 'template'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-nk-inventories/import', [GoldNkInventoryController::class, 'import'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::post('gold-nk-inventories/import/preflight', [GoldNkInventoryController::class, 'preflightImport'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::post('gold-nk-inventories/{id}/transfer', [GoldNkInventoryController::class, 'transfer'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::post('gold-nk-inventories/{id}/sell', [GoldNkInventoryController::class, 'sell'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::get('gold-nk-inventories/{id}/movements', [GoldNkInventoryController::class, 'movements'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-nk-inventories', [GoldNkInventoryController::class, 'store'])
        ->middleware('permission:fa_sr.gold_stock.create');
    Route::put('gold-nk-inventories/{id}', [GoldNkInventoryController::class, 'update'])
        ->middleware('permission:fa_sr.gold_stock.update');
    Route::delete('gold-nk-inventories/{id}', [GoldNkInventoryController::class, 'destroy'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');
    Route::get('gold-nk-inventories/{id}/delete-check', [GoldNkInventoryController::class, 'deleteCheck'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-nk-inventories/{id}/restore', [GoldNkInventoryController::class, 'restore'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');
    Route::post('gold-nk-inventories/bulk-delete-check', [GoldNkInventoryController::class, 'bulkDeleteCheck'])
        ->middleware('permission:fa_sr.gold_stock.view');
    Route::post('gold-nk-inventories/bulk-delete', [GoldNkInventoryController::class, 'bulkDestroy'])
        ->middleware('permission:fa_sr.gold_stock.view|fa_sr.gold_stock.update|fa_sr.gold_stock.delete');

    Route::prefix('{lookupType}')
        ->whereIn('lookupType', ['transaction-types'])
        ->group(function () {
            Route::get('/', [MasterLookupController::class, 'index'])
                ->middleware('permission:fa_sr.diamond_stock.view');
            Route::get('/export', [MasterLookupController::class, 'export'])
                ->middleware('permission:fa_sr.diamond_stock.view');
            Route::get('/template', [MasterLookupController::class, 'template'])
                ->middleware('permission:fa_sr.diamond_stock.view');
            Route::post('/import', [MasterLookupController::class, 'import'])
                ->middleware('permission:fa_sr.diamond_stock.create');
            Route::post('/', [MasterLookupController::class, 'store'])
                ->middleware('permission:fa_sr.diamond_stock.create');
            Route::put('/{id}', [MasterLookupController::class, 'update'])
                ->middleware('permission:fa_sr.diamond_stock.update');
            Route::delete('/{id}', [MasterLookupController::class, 'destroy'])
                ->middleware('permission:fa_sr.diamond_stock.view|fa_sr.diamond_stock.update|fa_sr.diamond_stock.delete');
        });

    Route::get('accessory-items', [AccessoryStockController::class, 'items'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::put('accessory-items/{id}', [AccessoryStockController::class, 'updateItem'])
        ->middleware('permission:fa_sr.accessories_stock.update');
    Route::get('accessory-stock', [AccessoryStockController::class, 'balance'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::get('accessory-stock/export', [AccessoryStockController::class, 'export'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::get('accessory-stock/template', [AccessoryStockController::class, 'template'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::post('accessory-stock/import', [AccessoryStockController::class, 'import'])
        ->middleware('permission:fa_sr.accessories_stock.create');
    Route::post('accessory-stock/opening', [AccessoryStockController::class, 'setOpening'])
        ->middleware('permission:fa_sr.accessories_stock.update');
    Route::get('accessory-stock/transfers', [AccessoryStockController::class, 'transfers'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::get('accessory-stock/transfers/export', [AccessoryStockController::class, 'exportTransfers'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::post('accessory-stock/transfer', [AccessoryStockController::class, 'transfer'])
        ->middleware('permission:fa_sr.accessories_stock.update');

    Route::get('accessory-documents', [AccessoryDocumentController::class, 'index'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::get('accessory-documents/next-no', [AccessoryDocumentController::class, 'nextNo'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::get('accessory-documents/export', [AccessoryDocumentController::class, 'export'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::post('accessory-documents', [AccessoryDocumentController::class, 'store'])
        ->middleware('permission:fa_sr.accessories_stock.create');
    Route::get('accessory-documents/{id}', [AccessoryDocumentController::class, 'show'])
        ->middleware('permission:fa_sr.accessories_stock.view');
    Route::put('accessory-documents/{id}', [AccessoryDocumentController::class, 'update'])
        ->middleware('permission:fa_sr.accessories_stock.update');
    Route::delete('accessory-documents/{id}', [AccessoryDocumentController::class, 'destroy'])
        ->middleware('permission:fa_sr.accessories_stock.view|fa_sr.accessories_stock.update|fa_sr.accessories_stock.delete');

    Route::prefix('sales-invoices')->group(function () {
        Route::get('/', [SalesInvoiceController::class, 'index'])
            ->middleware('permission:fa_sr.sales_invoices.view');
        Route::get('/lookup-item/{itemCode}', [SalesInvoiceController::class, 'lookupItem'])
            ->middleware('permission:fa_sr.sales_invoices.view');
        Route::get('/book-types', [SalesInvoiceController::class, 'bookTypes'])
            ->middleware('permission:fa_sr.sales_invoices.view');
        Route::get('/template', [SalesInvoiceController::class, 'template'])
            ->middleware('permission:fa_sr.sales_invoices.view');
        Route::get('/export', [SalesInvoiceController::class, 'export'])
            ->middleware('permission:fa_sr.sales_invoices.view');
        Route::post('/import', [SalesInvoiceController::class, 'import'])
            ->middleware('permission:fa_sr.sales_invoices.create');
        Route::post('/bulk-delete', [SalesInvoiceController::class, 'bulkDestroy'])
            ->middleware('permission:fa_sr.sales_invoices.view|fa_sr.sales_invoices.update|fa_sr.sales_invoices.delete');
        Route::post('/', [SalesInvoiceController::class, 'store'])
            ->middleware('permission:fa_sr.sales_invoices.create');
        Route::get('/{id}', [SalesInvoiceController::class, 'show'])
            ->middleware('permission:fa_sr.sales_invoices.view');
        Route::put('/{id}', [SalesInvoiceController::class, 'update'])
            ->middleware('permission:fa_sr.sales_invoices.update');
        Route::delete('/{id}', [SalesInvoiceController::class, 'destroy'])
            ->middleware('permission:fa_sr.sales_invoices.view|fa_sr.sales_invoices.update|fa_sr.sales_invoices.delete');
    });

    Route::prefix('purchase-vouchers')->group(function () {
        Route::get('/', [PurchaseVoucherController::class, 'index'])
            ->middleware('permission:fa_sr.purchase_vouchers.view');
        Route::get('/next-no', [PurchaseVoucherController::class, 'nextNo'])
            ->middleware('permission:fa_sr.purchase_vouchers.view');
        Route::get('/lookup-invoice/{invoiceNo}', [PurchaseVoucherController::class, 'lookupInvoice'])
            ->middleware('permission:fa_sr.purchase_vouchers.view');
        Route::get('/template', [PurchaseVoucherController::class, 'template'])
            ->middleware('permission:fa_sr.purchase_vouchers.view');
        Route::get('/export', [PurchaseVoucherController::class, 'export'])
            ->middleware('permission:fa_sr.purchase_vouchers.view');
        Route::post('/import', [PurchaseVoucherController::class, 'import'])
            ->middleware('permission:fa_sr.purchase_vouchers.create');
        Route::post('/bulk-delete', [PurchaseVoucherController::class, 'bulkDestroy'])
            ->middleware('permission:fa_sr.purchase_vouchers.view|fa_sr.purchase_vouchers.update|fa_sr.purchase_vouchers.delete');
        Route::post('/', [PurchaseVoucherController::class, 'store'])
            ->middleware('permission:fa_sr.purchase_vouchers.create');
        Route::get('/{id}', [PurchaseVoucherController::class, 'show'])
            ->middleware('permission:fa_sr.purchase_vouchers.view');
        Route::put('/{id}', [PurchaseVoucherController::class, 'update'])
            ->middleware('permission:fa_sr.purchase_vouchers.update');
        Route::delete('/{id}', [PurchaseVoucherController::class, 'destroy'])
            ->middleware('permission:fa_sr.purchase_vouchers.view|fa_sr.purchase_vouchers.update|fa_sr.purchase_vouchers.delete');
    });

    Route::prefix('sale-advance-vouchers')->group(function () {
        Route::get('/', [SaleAdvanceVoucherController::class, 'index'])
            ->middleware('permission:fa_sr.sale_advance.view');
        Route::get('/open', [SaleAdvanceVoucherController::class, 'open'])
            ->middleware('permission:fa_sr.sale_advance.view');
        Route::get('/template', [SaleAdvanceVoucherController::class, 'template'])
            ->middleware('permission:fa_sr.sale_advance.view');
        Route::post('/import', [SaleAdvanceVoucherController::class, 'import'])
            ->middleware('permission:fa_sr.sale_advance.create');
        Route::get('/export', [SaleAdvanceVoucherController::class, 'export'])
            ->middleware('permission:fa_sr.sale_advance.view');
        Route::post('/', [SaleAdvanceVoucherController::class, 'store'])
            ->middleware('permission:fa_sr.sale_advance.create');
        Route::get('/refund-vr-preview', [SaleAdvanceVoucherController::class, 'refundVrPreview'])
            ->middleware('permission:fa_sr.sale_advance.view');
        Route::get('/{id}', [SaleAdvanceVoucherController::class, 'show'])
            ->middleware('permission:fa_sr.sale_advance.view');
        Route::put('/{id}', [SaleAdvanceVoucherController::class, 'update'])
            ->middleware('permission:fa_sr.sale_advance.update');
        Route::delete('/{id}', [SaleAdvanceVoucherController::class, 'destroy'])
            ->middleware('permission:fa_sr.sale_advance.view|fa_sr.sale_advance.update|fa_sr.sale_advance.delete');
        Route::post('/{id}/refund', [SaleAdvanceVoucherController::class, 'refund'])
            ->middleware('permission:fa_sr.sale_advance.update');
        Route::delete('/{id}/refund-vouchers/{vr}', [SaleAdvanceVoucherController::class, 'deleteRefundVoucher'])
            ->middleware('permission:fa_sr.sale_advance.update');
    });

    Route::prefix('account-receivables')->group(function () {
        Route::get('/', [AccountReceivableController::class, 'index'])
            ->middleware('permission:fa_sr.account_receivable.view');
        Route::get('/template', [AccountReceivableController::class, 'template'])
            ->middleware('permission:fa_sr.account_receivable.view');
        Route::get('/export', [AccountReceivableController::class, 'export'])
            ->middleware('permission:fa_sr.account_receivable.view');
        Route::post('/import', [AccountReceivableController::class, 'import'])
            ->middleware('permission:fa_sr.account_receivable.create');
        Route::post('/bulk-delete', [AccountReceivableController::class, 'bulkDestroy'])
            ->middleware('permission:fa_sr.account_receivable.view|fa_sr.account_receivable.update|fa_sr.account_receivable.delete');
        Route::post('/', [AccountReceivableController::class, 'store'])
            ->middleware('permission:fa_sr.account_receivable.create');
        Route::get('/{id}', [AccountReceivableController::class, 'show'])
            ->middleware('permission:fa_sr.account_receivable.view');
        Route::put('/{id}', [AccountReceivableController::class, 'update'])
            ->middleware('permission:fa_sr.account_receivable.update');
        Route::delete('/{id}', [AccountReceivableController::class, 'destroy'])
            ->middleware('permission:fa_sr.account_receivable.view|fa_sr.account_receivable.update|fa_sr.account_receivable.delete');
        Route::post('/{id}/receipts', [AccountReceivableController::class, 'receive'])
            ->middleware('permission:fa_sr.account_receivable.update');
        Route::delete('/{id}/receipts/{receiptId}', [AccountReceivableController::class, 'deleteReceipt'])
            ->middleware('permission:fa_sr.account_receivable.update');
        Route::delete('/{id}/receipt-vouchers/{vr}', [AccountReceivableController::class, 'deleteReceiptVoucher'])
            ->middleware('permission:fa_sr.account_receivable.update');
    });

    Route::prefix('journals')->group(function () {
        Route::get('/', [JournalController::class, 'index'])
            ->middleware('permission:fa_sr.journal.view');
        Route::get('/template', [JournalController::class, 'template'])
            ->middleware('permission:fa_sr.journal.view');
        Route::get('/export', [JournalController::class, 'export'])
            ->middleware('permission:fa_sr.journal.view');
        Route::get('/jr-no-preview', [JournalController::class, 'jrNoPreview'])
            ->middleware('permission:fa_sr.journal.view');
        Route::post('/import', [JournalController::class, 'import'])
            ->middleware('permission:fa_sr.journal.create');
        Route::post('/bulk-delete', [JournalController::class, 'bulkDestroy'])
            ->middleware('permission:fa_sr.journal.view|fa_sr.journal.update|fa_sr.journal.delete');
        Route::post('/', [JournalController::class, 'store'])
            ->middleware('permission:fa_sr.journal.create');
        Route::get('/{id}', [JournalController::class, 'show'])
            ->middleware('permission:fa_sr.journal.view');
        Route::put('/{id}', [JournalController::class, 'update'])
            ->middleware('permission:fa_sr.journal.update');
        Route::delete('/{id}', [JournalController::class, 'destroy'])
            ->middleware('permission:fa_sr.journal.view|fa_sr.journal.update|fa_sr.journal.delete');
    });

    Route::prefix('advance-payments')->group(function () {
        // Advance Receipt page reads this list too (open-advance picker) → OR with advance_receipt.view
        Route::get('/', [AdvancePaymentController::class, 'index'])
            ->middleware('permission:fa_sr.advance_payment.view|fa_sr.advance_receipt.view');
        Route::get('/template', [AdvancePaymentController::class, 'template'])
            ->middleware('permission:fa_sr.advance_payment.view');
        Route::get('/export', [AdvancePaymentController::class, 'export'])
            ->middleware('permission:fa_sr.advance_payment.view');
        Route::get('/payment-vr-preview', [AdvancePaymentController::class, 'paymentVrPreview'])
            ->middleware('permission:fa_sr.advance_payment.view');
        Route::get('/receipt-vouchers', [AdvancePaymentController::class, 'receiptVoucherIndex'])
            ->middleware('permission:fa_sr.advance_payment.view|fa_sr.advance_receipt.view');
        Route::get('/receipt-vouchers/export', [AdvancePaymentController::class, 'receiptVoucherExport'])
            ->middleware('permission:fa_sr.advance_payment.view|fa_sr.advance_receipt.view');
        Route::post('/import', [AdvancePaymentController::class, 'import'])
            ->middleware('permission:fa_sr.advance_payment.create');
        Route::post('/bulk-delete', [AdvancePaymentController::class, 'bulkDestroy'])
            ->middleware('permission:fa_sr.advance_payment.view|fa_sr.advance_payment.update|fa_sr.advance_payment.delete');
        Route::post('/', [AdvancePaymentController::class, 'store'])
            ->middleware('permission:fa_sr.advance_payment.create');
        Route::get('/{id}', [AdvancePaymentController::class, 'show'])
            ->middleware('permission:fa_sr.advance_payment.view');
        Route::get('/{id}/receipt-vr-preview', [AdvancePaymentController::class, 'receiptVrPreview'])
            ->middleware('permission:fa_sr.advance_payment.view|fa_sr.advance_receipt.view');
        Route::put('/{id}', [AdvancePaymentController::class, 'update'])
            ->middleware('permission:fa_sr.advance_payment.update');
        Route::delete('/{id}', [AdvancePaymentController::class, 'destroy'])
            ->middleware('permission:fa_sr.advance_payment.view|fa_sr.advance_payment.update|fa_sr.advance_payment.delete');
        Route::post('/{id}/receipt-vouchers', [AdvancePaymentController::class, 'settle'])
            ->middleware('permission:fa_sr.advance_payment.update|fa_sr.advance_receipt.create');
        Route::delete('/{id}/receipt-vouchers/{voucherId}', [AdvancePaymentController::class, 'deleteReceiptVoucher'])
            ->middleware('permission:fa_sr.advance_payment.update|fa_sr.advance_receipt.delete');
    });

    Route::prefix('reports')->group(function () {
        Route::get('/diamond/{report}', [DiamondReportController::class, 'show'])
            ->whereNumber('report')
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/diamond/{report}/export', [DiamondReportController::class, 'export'])
            ->whereNumber('report')
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/platinum/{report}', [PlatinumReportController::class, 'show'])
            ->whereNumber('report')
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/platinum/{report}/export', [PlatinumReportController::class, 'export'])
            ->whereNumber('report')
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/gold/{report}', [GoldReportController::class, 'show'])
            ->whereNumber('report')
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/gold/{report}/export', [GoldReportController::class, 'export'])
            ->whereNumber('report')
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/gold-ac', [GoldAcReportController::class, 'show'])
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/gold-ac/export', [GoldAcReportController::class, 'export'])
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/gold-nk', [GoldNkReportController::class, 'show'])
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/gold-nk/export', [GoldNkReportController::class, 'export'])
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/gold-nk/1', [GoldNkReportController::class, 'range'])
            ->middleware('permission:fa_sr.reports.view');
        Route::get('/gold-nk/1/export', [GoldNkReportController::class, 'exportRange'])
            ->middleware('permission:fa_sr.reports.view');
    });

    Route::prefix('sales-performance')->group(function () {
        Route::get('/{metal}/{report}', [SalesPerformanceController::class, 'show'])
            ->whereIn('metal', ['all', 'diamond', 'platinum', 'gold', 'gold-ac', 'gold-nk'])
            ->whereIn('report', ['1', '2', 'sale', 'all-net', 'ns-density', 'key-account'])
            ->middleware('permission:fa_sr.sales_performance.view');
        Route::get('/{metal}/{report}/export', [SalesPerformanceController::class, 'export'])
            ->whereIn('metal', ['all', 'diamond', 'platinum', 'gold', 'gold-ac', 'gold-nk'])
            ->whereIn('report', ['1', '2', 'sale', 'all-net', 'ns-density', 'key-account'])
            ->middleware('permission:fa_sr.sales_performance.view');
    });

    foreach ([
        'receipt-vouchers' => 'receipt_vouchers',
        'payment-vouchers' => 'payment_vouchers',
    ] as $prefix => $section) {
        Route::prefix($prefix)->group(function () use ($section) {
            Route::get('/', [VoucherController::class, 'index'])
                ->middleware("permission:fa_sr.{$section}.view");
            Route::get('/template', [VoucherController::class, 'template'])
                ->middleware("permission:fa_sr.{$section}.view");
            Route::get('/export', [VoucherController::class, 'export'])
                ->middleware("permission:fa_sr.{$section}.view");
            Route::post('/import', [VoucherController::class, 'import'])
                ->middleware("permission:fa_sr.{$section}.create");
            Route::post('/bulk-delete', [VoucherController::class, 'bulkDestroy'])
                ->middleware("permission:fa_sr.{$section}.delete");
            Route::post('/', [VoucherController::class, 'store'])
                ->middleware("permission:fa_sr.{$section}.create");
            Route::get('/{id}', [VoucherController::class, 'show'])
                ->middleware("permission:fa_sr.{$section}.view");
            Route::put('/{id}', [VoucherController::class, 'update'])
                ->middleware("permission:fa_sr.{$section}.update");
            Route::delete('/{id}', [VoucherController::class, 'destroy'])
                ->middleware("permission:fa_sr.{$section}.delete");
        });
    }

    Route::prefix('ledger-entries')->group(function () {
        Route::get('/', [LedgerEntryController::class, 'index'])
            ->middleware('permission:fa_sr.accounting_books.view');
        Route::post('/', [LedgerEntryController::class, 'store'])
            ->middleware('permission:fa_sr.accounting_books.create');
        Route::post('/export', [LedgerEntryController::class, 'export'])
            ->middleware('permission:fa_sr.accounting_books.view');
    });

    Route::prefix('opening-balances')->group(function () {
        Route::get('/template', [OpeningBalanceController::class, 'template'])
            ->middleware('permission:fa_sr.opening_balance.view');
        Route::get('/export', [OpeningBalanceController::class, 'export'])
            ->middleware('permission:fa_sr.opening_balance.view');
        Route::post('/import', [OpeningBalanceController::class, 'import'])
            ->middleware('permission:fa_sr.opening_balance.create');

        Route::get('/stock', [OpeningSetupController::class, 'stockIndex'])
            ->middleware('permission:fa_sr.opening_balance.view');
        Route::post('/stock', [OpeningSetupController::class, 'stockStore'])
            ->middleware('permission:fa_sr.opening_balance.create');
        Route::put('/stock/{id}', [OpeningSetupController::class, 'stockUpdate'])
            ->middleware('permission:fa_sr.opening_balance.update');
        Route::delete('/stock/{id}', [OpeningSetupController::class, 'stockDestroy'])
            ->middleware('permission:fa_sr.opening_balance.view|fa_sr.opening_balance.update|fa_sr.opening_balance.delete');

        Route::get('/advance-payments', [OpeningSetupController::class, 'advanceIndex'])
            ->middleware('permission:fa_sr.opening_balance.view');
        Route::post('/advance-payments', [OpeningSetupController::class, 'advanceStore'])
            ->middleware('permission:fa_sr.opening_balance.create');
        Route::put('/advance-payments/{id}', [OpeningSetupController::class, 'advanceUpdate'])
            ->middleware('permission:fa_sr.opening_balance.update');
        Route::delete('/advance-payments/{id}', [OpeningSetupController::class, 'advanceDestroy'])
            ->middleware('permission:fa_sr.opening_balance.view|fa_sr.opening_balance.update|fa_sr.opening_balance.delete');

        Route::get('/sale-advances', [OpeningSetupController::class, 'saleAdvanceIndex'])
            ->middleware('permission:fa_sr.opening_balance.view');
        Route::post('/sale-advances', [OpeningSetupController::class, 'saleAdvanceStore'])
            ->middleware('permission:fa_sr.opening_balance.create');
        Route::put('/sale-advances/{id}', [OpeningSetupController::class, 'saleAdvanceUpdate'])
            ->middleware('permission:fa_sr.opening_balance.update');
        Route::delete('/sale-advances/{id}', [OpeningSetupController::class, 'saleAdvanceDestroy'])
            ->middleware('permission:fa_sr.opening_balance.view|fa_sr.opening_balance.update|fa_sr.opening_balance.delete');

        Route::get('/', [OpeningBalanceController::class, 'index'])
            ->middleware('permission:fa_sr.opening_balance.view');
        Route::post('/', [OpeningBalanceController::class, 'store'])
            ->middleware('permission:fa_sr.opening_balance.create');
        Route::put('/{id}', [OpeningBalanceController::class, 'update'])
            ->middleware('permission:fa_sr.opening_balance.update');
        Route::delete('/{id}', [OpeningBalanceController::class, 'destroy'])
            ->middleware('permission:fa_sr.opening_balance.view|fa_sr.opening_balance.update|fa_sr.opening_balance.delete');
    });

    // F&A (SR) User Management — isolated from global Auth users
    Route::prefix('users')->group(function () {
        Route::get('/', [FaSrUserController::class, 'index'])
            ->middleware('permission:fa_sr.users.view');
        Route::post('/', [FaSrUserController::class, 'store'])
            ->middleware('permission:fa_sr.users.create');
        Route::get('/{id}', [FaSrUserController::class, 'show'])
            ->middleware('permission:fa_sr.users.view');
        Route::put('/{id}', [FaSrUserController::class, 'update'])
            ->middleware('permission:fa_sr.users.update');
        Route::delete('/{id}', [FaSrUserController::class, 'destroy'])
            ->middleware('permission:fa_sr.users.delete');
    });
});
