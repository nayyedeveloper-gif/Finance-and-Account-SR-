<?php

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Controllers\DiamondAdjustmentController;
use App\Modules\FaSr\Controllers\DiamondInventoryController;
use App\Modules\FaSr\Controllers\DiamondStockTransferController;
use App\Modules\FaSr\Models\DiamondAdjustment;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GiaPrice;
use App\Modules\FaSr\Models\GiaPriceCard;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Models\StockMovement;
use App\Support\OrganizationContext;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\TestCase;

final class DiamondInventoryAdjustmentTest extends TestCase
{
    private DiamondInventoryController $controller;

    private DiamondStockTransferController $transferHistory;

    protected function setUp(): void
    {
        require_once __DIR__.'/../vendor/autoload.php';
        $app = require __DIR__.'/../bootstrap/app.php';
        $app->make(Kernel::class)->bootstrap();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:']);
        DB::purge('sqlite');
        (require __DIR__.'/../app/Modules/Core/Migrations/2025_01_01_000001_create_core_tables.php')->up();
        (require __DIR__.'/../app/Modules/Audit/Migrations/2025_01_01_000002_create_audit_logs_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_11_30_000001_add_shop_license_fields_to_branches.php')->up();
        foreach ([
            '2026_12_01_000004_create_fa_sr_diamond_adjustments_table.php',
            '2026_12_01_000006_create_fa_sr_gia_prices_tables.php',
            '2026_12_01_000007_create_fa_sr_item_masters_table.php',
            '2026_12_01_000008_add_prices_to_fa_sr_item_masters_table.php',
            '2026_12_01_000009_create_fa_sr_diamond_inventories_table.php',
            '2026_12_02_000011_add_fa_sr_item_movement_support.php',
            '2026_12_03_000013_add_branch_id_to_fa_sr_item_tables.php',
            '2026_12_03_000014_add_stock_branch_to_fa_sr_diamond_inventories.php',
            '2026_12_05_000016_create_fa_sr_platinum_inventories_table.php',
            '2026_12_05_000017_create_fa_sr_platinum_adjustments_table.php',
            '2026_12_07_000018_create_fa_sr_gold_inventories_table.php',
            '2026_12_07_000019_create_fa_sr_gold_adjustments_table.php',
            '2026_12_10_000020_add_soft_deletes_to_fa_sr_stock_tables.php',
            '2026_12_11_000021_add_deleted_by_to_fa_sr_stock_tables.php',
            '2026_12_13_000002_add_inventory_id_to_fa_sr_adjustments_tables.php',
            '2026_12_14_000003_require_inventory_id_on_fa_sr_adjustments_tables.php',
        ] as $migration) {
            (require __DIR__.'/../app/Modules/FaSr/Migrations/'.$migration)->up();
        }
        // Test org rows are referenced by core branches; satisfy the FK once.
        DB::table('organizations')->insert([
            'id' => 'org-a',
            'name' => 'Test Org',
            'code' => 'ORG-A',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        foreach ([
            '2026_11_28_000002_create_fa_sr_master_lookups_table.php',
            '2026_11_30_000003_recreate_fa_sr_item_categories_table.php',
            '2026_11_30_000004_create_fa_sr_item_types_table.php',
            '2026_11_30_000005_create_fa_sr_densities_table.php',
            '2026_12_01_000001_create_fa_sr_production_types_table.php',
            '2026_12_01_000002_create_fa_sr_color_types_table.php',
            '2026_12_01_000003_create_fa_sr_smith_names_table.php',
        ] as $migration) {
            (require __DIR__.'/../app/Modules/FaSr/Migrations/'.$migration)->up();
        }
        foreach ([
            ['fa_sr_item_categories', 'Ring', null],
            ['fa_sr_item_categories', 'Category', null],
            ['fa_sr_item_types', 'Type', null],
            ['fa_sr_densities', 'Density', '12'],
            ['fa_sr_production_types', 'Production', null],
            ['fa_sr_smith_names', 'Smith', null],
        ] as [$table, $name, $prefix]) {
            $catalogRow = [
                'id' => (string) \Illuminate\Support\Str::uuid(),
                'organization_id' => 'org-a',
                'name' => $name,
                'created_at' => now(),
                'updated_at' => now(),
            ];
            if ($prefix !== null) {
                $catalogRow['prefix'] = $prefix;
            }
            DB::table($table)->insert($catalogRow);
        }
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_30_000001_add_master_data_foreign_keys_to_inventory_tables.php')->up();
        $context = new OrganizationContext;
        $context->setOrganizationId('org-a');
        app()->instance(OrganizationContext::class, $context);
        $this->controller = app()->make(DiamondInventoryController::class);
        $this->transferHistory = new DiamondStockTransferController($context);
        foreach (['Main', 'Shan Shan'] as $branchName) {
            Branch::create(['organization_id' => 'org-a', 'name' => $branchName, 'code' => $branchName, 'status' => 'active']);
        }
    }

    protected function tearDown(): void
    {
        DB::disconnect('sqlite');
        restore_error_handler();
        restore_exception_handler();
        parent::tearDown();
    }

    private function inventory(): DiamondInventory
    {
        return DiamondInventory::create([
            'organization_id' => 'org-a', 'item_code' => 'MEE-10048262',
            'diamond_qty' => 1, 'gem_qty' => 2, 'diamond_carat' => 0.3,
            'gem_carat' => 0.4, 'total_gram' => 1.5,
            'original_price' => 1000, 'adjustment' => 10, 'opening_qty' => 2,
        ]);
    }

    private function adjustment(array $attributes = []): DiamondAdjustment
    {
        if (! array_key_exists('inventory_id', $attributes)) {
            $attributes['inventory_id'] = DiamondInventory::query()
                ->where('organization_id', 'org-a')
                ->orderBy('created_at')
                ->value('id');
        }

        return DiamondAdjustment::create(array_replace([
            'organization_id' => 'org-a', 'item_code' => 'MEE-10048262',
            'adjustment_date' => '2026-12-01', 'original_amount' => 1000,
            'finish_amount' => 1250.5, 'finish_diamond_qty' => 3,
            'finish_gem_qty' => 0, 'finish_diamond_carat' => 0.75,
            'finish_gem_carat' => 0.25, 'finish_total_gram' => 2.75,
        ], $attributes));
    }

    private function rows(): array
    {
        return $this->controller->index(Request::create('/'))->getData(true)['data'];
    }

    public function test_latest_adjustment_updates_inventory_and_computed_prices(): void
    {
        $inventory = $this->inventory();
        $latest = $this->adjustment();
        $this->adjustment(['adjustment_date' => '2026-11-30', 'finish_total_gram' => 99]);
        $this->adjustment(['organization_id' => 'org-b', 'adjustment_date' => '2027-01-01']);
        $this->adjustment(['item_code' => 'OTHER', 'adjustment_date' => '2027-01-01']);
        $row = $this->rows()[0];
        self::assertEquals(3, $row['diamond_qty']);
        self::assertEquals(0, $row['gem_qty']);
        self::assertEquals(0.75, $row['diamond_carat']);
        self::assertEquals(0.25, $row['gem_carat']);
        self::assertEquals(2.75, $row['total_gram']);
        self::assertEquals(250.5, $row['adjustment']);
        self::assertEquals(1250.5, $row['ready_to_sale_price']);
        self::assertEquals(2501, $row['closing_amount']);
        self::assertEquals(1.5, $inventory->fresh()->total_gram);
        $latest->update(['finish_total_gram' => 3.125]);
        self::assertEquals(3.125, $this->rows()[0]['total_gram']);
    }

    public function test_blank_fields_preserve_inventory_and_deleting_adjustment_restores_baseline(): void
    {
        $this->inventory();
        $adjustment = $this->adjustment(['finish_total_gram' => null, 'finish_amount' => null]);
        self::assertEquals(1.5, $this->rows()[0]['total_gram']);
        self::assertEquals(10, $this->rows()[0]['adjustment']);
        $adjustment->delete();
        self::assertEquals(1, $this->rows()[0]['diamond_qty']);
        self::assertEquals(1010, $this->rows()[0]['ready_to_sale_price']);
    }

    public function test_lookup_and_export_use_adjusted_values(): void
    {
        $this->inventory();
        $this->adjustment();
        $lookup = $this->controller->lookup(Request::create('/', 'GET', ['item_code' => 'MEE-10048262']))->getData(true)['data'];
        self::assertEquals(2.75, $lookup['total_gram']);
        self::assertEquals(250.5, $lookup['adjustment']);
        $response = $this->controller->export(Request::create('/', 'GET', ['format' => 'csv']));
        ob_start();
        $response->sendContent();
        $csv = ob_get_clean();
        $lines = explode("\n", trim($csv));
        $headers = str_getcsv($lines[0], ',', '"', '');
        self::assertSame('Stock Branch', $headers[22]);
        self::assertSame('Purchase Qty', $headers[24]);
        self::assertSame('Out Of Date', $headers[25]);
        self::assertCount(30, $headers);
        $row = str_getcsv($lines[1], ',', '"', '');
        self::assertCount(30, $row);
        self::assertEquals(2.75, (float) $row[16]);
        self::assertEquals(250.5, (float) $row[19]);
        self::assertEquals(1250.5, (float) $row[20]);
    }

    public function test_no_adjustment_keeps_manual_inventory_values(): void
    {
        $this->inventory();
        $row = $this->rows()[0];
        self::assertEquals(1.5, $row['total_gram']);
        self::assertEquals(10, $row['adjustment']);
    }

    public function test_purchase_registers_item_master_inventory_and_movement_once(): void
    {
        $response = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-UNIT-1', 'item_category' => 'Ring', 'item_name' => 'Unit ring',
            'total_gram' => 2.5, 'original_price' => 1000, 'internal_purchase' => 'Main',
            'register_date' => '2026-12-02',
        ]));
        self::assertSame(201, $response->getStatusCode());
        self::assertNotNull(ItemMaster::where('item_code', 'MEE-UNIT-1')->first());
        $row = $response->getData(true)['data'];
        self::assertEquals(0, $row['opening_qty']);
        self::assertEquals(1, $row['purchase_qty']);
        self::assertEquals(1, $row['closing_qty']);
        self::assertSame('Main', $row['internal_purchase']);
        self::assertSame('Main', $row['stock_branch']);
        self::assertSame('purchase', StockMovement::where('item_code', 'MEE-UNIT-1')->sole()->movement_type);
    }

    public function test_transfer_sets_destination_purchase_qty_and_keeps_history(): void
    {
        $purchase = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-TRF-1', 'internal_purchase' => 'Main', 'original_price' => 1000,
            'register_date' => '2026-12-01',
        ]))->getData(true)['data'];
        $response = $this->controller->transfer(Request::create('/', 'POST', [
            'destination_branch' => 'Shan Shan', 'movement_date' => '2026-12-02', 'reference_no' => 'TRF-1',
        ]), $purchase['id'])->getData(true)['data'];
        self::assertEquals(1, $response['source']['purchase_qty']);
        self::assertEquals(0, $response['source']['closing_qty']);
        self::assertEquals(1, $response['target']['purchase_qty']);
        self::assertEquals(1, $response['target']['closing_qty']);
        // Internal Purchase stays at origin; Stock Branch moves to destination.
        self::assertSame('Main', $response['target']['internal_purchase']);
        self::assertSame('Shan Shan', $response['target']['stock_branch']);
        self::assertSame('Main', $response['source']['internal_purchase']);
        self::assertNull($response['target']['transfer_in_qty'] ?? null);
        self::assertNull($response['source']['transfer_out_qty'] ?? null);
        $movements = $this->controller->movements($response['target']['id'])->getData(true)['data'];
        self::assertSame(['purchase', 'transfer_out', 'transfer_in'], array_column($movements, 'movement_type'));
        self::assertSame('Shan Shan', $movements[1]['meta']['destination_branch']);
        self::assertSame('Main', $movements[2]['meta']['source_branch']);
        self::assertCount(1, array_unique(array_filter(array_column($movements, 'transfer_group'))));

        $visibleRows = $this->rows();
        self::assertCount(1, $visibleRows);
        self::assertSame($response['target']['id'], $visibleRows[0]['id']);
        self::assertSame('Transferred', $response['source']['out_type']);

        $transferredRows = $this->controller->index(Request::create('/', 'GET', ['stock_view' => 'transferred']))->getData(true)['data'];
        self::assertCount(1, $transferredRows);
        self::assertSame($response['target']['id'], $transferredRows[0]['id']);

        $allRows = $this->controller->index(Request::create('/', 'GET', ['stock_view' => 'all']))->getData(true)['data'];
        self::assertCount(2, $allRows);
        $allIds = array_column($allRows, 'id');
        sort($allIds);
        $expectedAll = [$response['source']['id'], $response['target']['id']];
        sort($expectedAll);
        self::assertSame($expectedAll, $allIds);
        self::assertCount(0, $this->controller->index(Request::create('/', 'GET', ['stock_view' => 'sold_out']))->getData(true)['data']);

        $history = $this->transferHistory->index(Request::create('/'))->getData(true)['data'];
        self::assertCount(1, $history);
        self::assertSame('MEE-TRF-1', $history[0]['item_code']);
        self::assertSame('Main', $history[0]['from_branch']);
        self::assertSame('Shan Shan', $history[0]['to_branch']);
        self::assertSame('TRF-1', $history[0]['reference_no']);
        self::assertSame('2026-12-02', $history[0]['movement_date']);
        self::assertEquals(1, $history[0]['quantity']);
        self::assertSame($response['transfer_group'], $history[0]['transfer_group']);
        self::assertSame('in_stock', $history[0]['item_status']);

        $filtered = $this->transferHistory->index(Request::create('/', 'GET', [
            'branch' => 'Shan Shan', 'search' => 'MEE-TRF', 'from_date' => '2026-12-02', 'to_date' => '2026-12-02',
        ]))->getData(true)['data'];
        self::assertCount(1, $filtered);
        self::assertCount(0, $this->transferHistory->index(Request::create('/', 'GET', ['branch' => 'Other']))->getData(true)['data']);
    }

    public function test_transfer_carries_ready_to_sale_as_new_original_and_drops_adjustment(): void
    {
        $purchase = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-TRF-3', 'internal_purchase' => 'Main', 'original_price' => 500000,
            'register_date' => '2026-12-01',
        ]))->getData(true)['data'];

        // Row has an applied adjustment (stored snapshot) → ready to sale 650000.
        $row = DiamondInventory::findOrFail($purchase['id']);
        $row->adjustment = 150000;
        $row->save();

        $response = $this->controller->transfer(Request::create('/', 'POST', [
            'destination_branch' => 'Shan Shan', 'movement_date' => '2026-12-02',
        ]), $purchase['id'])->getData(true)['data'];

        self::assertEquals(650000, (float) $response['target']['original_price']);
        self::assertNull($response['target']['adjustment']);
        // Source row keeps its own adjustment snapshot.
        self::assertEquals(150000, (float) $response['source']['adjustment']);
    }

    public function test_second_transfer_records_previous_stock_branch_as_internal_purchase(): void
    {
        Branch::create(['organization_id' => 'org-a', 'name' => 'Yangon', 'code' => 'Yangon', 'status' => 'active']);
        $purchase = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-TRF-2', 'internal_purchase' => 'Main', 'original_price' => 500,
            'register_date' => '2026-12-01',
        ]))->getData(true)['data'];

        // Hop 1: Main -> Shan Shan. Purchase branch is also the from branch.
        $first = $this->controller->transfer(Request::create('/', 'POST', [
            'destination_branch' => 'Shan Shan', 'movement_date' => '2026-12-02',
        ]), $purchase['id'])->getData(true)['data'];
        self::assertSame('Main', $first['target']['internal_purchase']);
        self::assertSame('Shan Shan', $first['target']['stock_branch']);

        // Hop 2: Shan Shan -> Yangon. Internal Purchase must now read Shan Shan.
        $second = $this->controller->transfer(Request::create('/', 'POST', [
            'destination_branch' => 'Yangon', 'movement_date' => '2026-12-03',
        ]), $first['target']['id'])->getData(true)['data'];
        self::assertSame('Shan Shan', $second['target']['internal_purchase']);
        self::assertSame('Yangon', $second['target']['stock_branch']);
        self::assertSame('Transferred', $second['source']['out_type']);

        // The hop-2 row still surfaces in the Transferred view.
        $transferredRows = $this->controller->index(Request::create('/', 'GET', ['stock_view' => 'transferred']))->getData(true)['data'];
        self::assertCount(1, $transferredRows);
        self::assertSame($second['target']['id'], $transferredRows[0]['id']);
    }

    public function test_inventory_import_registers_missing_item_master_and_folds_legacy_transfer_columns(): void
    {
        $headers = [
            'Register Date', 'Goldsmith Date', 'Item Code', 'Item Group', 'Item Type', 'Item Category',
            'Item Name', 'Density', 'Density Prefix', 'Production Type', 'Smith Name', 'Every long string/ring',
            'Diamond Qty', 'Gem Qty', 'Diamond Carat', 'Gem Carat', 'Total Gram', 'Original Price', 'Adjustment',
            'Internal Purchase', 'Opening Qty', 'Purchase Qty', 'Transfer In', 'Transfer Out', 'Out Of Date', 'Out Qty', 'Out Type',
        ];
        $values = [
            '2026-12-01', '', 'MEE-IMP-1', 'Group', 'Type', 'Category', 'Imported ring', 'Density', '12',
            'Production', 'Smith', '', 1, 2, 0.3, 0.4, 1.5, 1000, '', 'Main', 0, 0, 1, '', '', '', '',
        ];
        $path = tempnam(sys_get_temp_dir(), 'inventory-import-').'.csv';
        $file = fopen($path, 'w');
        fputcsv($file, $headers);
        fputcsv($file, $values);
        fclose($file);

        try {
            $response = $this->controller->import(Request::create('/', 'POST', [], [], [
                'file' => new UploadedFile($path, 'inventory.csv', 'text/csv', null, true),
            ]));
            self::assertSame(1, $response->getData(true)['data']['imported']);
        } finally {
            @unlink($path);
        }

        $master = ItemMaster::where('item_code', 'MEE-IMP-1')->sole();
        self::assertSame('Imported ring', $master->item_name);
        self::assertEquals(1.5, $master->total_gram);
        self::assertEquals(1000, $master->original_price);
        $inventory = DiamondInventory::where('item_code', 'MEE-IMP-1')->sole();
        self::assertEquals(1, $inventory->purchase_qty);
        self::assertNull($inventory->transfer_in_qty);
        self::assertEquals(1, $inventory->closing_qty);
    }

    public function test_active_physical_item_cannot_be_purchased_twice(): void
    {
        $payload = [
            'item_code' => 'MEE-DUP-1', 'internal_purchase' => 'Main', 'original_price' => 1000,
            'register_date' => '2026-12-01',
        ];
        $this->controller->purchase(Request::create('/', 'POST', $payload));

        $this->expectException(ValidationException::class);
        $this->controller->purchase(Request::create('/', 'POST', $payload));
    }

    public function test_edit_can_update_all_inventory_fields_after_movements(): void
    {
        $purchase = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-LOCK-1', 'internal_purchase' => 'Main', 'original_price' => 1000,
            'item_name' => 'Before', 'register_date' => '2026-12-01',
        ]))->getData(true)['data'];

        $updated = $this->controller->update(Request::create('/', 'PUT', [
            'item_code' => 'MEE-LOCK-1',
            'internal_purchase' => 'Main',
            'item_name' => 'After',
            'opening_qty' => 0,
            'purchase_qty' => 1,
            'out_of_date' => null,
            'out_qty' => null,
            'out_type' => null,
            'original_price' => 1500,
        ]), $purchase['id'])->getData(true)['data'];
        self::assertEquals(1500, $updated['original_price']);
        self::assertSame('After', $updated['item_name']);
        self::assertEquals(1, $updated['purchase_qty']);
        self::assertEquals(1, $updated['closing_qty']);
    }

    public function test_deleting_inventory_removes_item_master_when_no_rows_remain(): void
    {
        $purchase = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-DEL-1', 'internal_purchase' => 'Main', 'original_price' => 1000,
            'item_name' => 'Delete me', 'register_date' => '2026-12-01',
        ]))->getData(true)['data'];
        DiamondAdjustment::create(['organization_id' => 'org-a', 'item_code' => 'MEE-DEL-1', 'inventory_id' => $purchase['id']]);
        GiaPrice::create(['organization_id' => 'org-a', 'item_code' => 'MEE-DEL-1']);
        self::assertNotNull(ItemMaster::where('item_code', 'MEE-DEL-1')->first());
        self::assertSame(1, StockMovement::where('item_code', 'MEE-DEL-1')->count());

        $this->controller->destroy($this->adminRequest(), $purchase['id']);

        // Last row for the code: row + code records soft-delete; master + movements stay.
        self::assertNull(DiamondInventory::where('item_code', 'MEE-DEL-1')->first());
        self::assertNotNull(DiamondInventory::withTrashed()->where('item_code', 'MEE-DEL-1')->first());
        self::assertNotNull(ItemMaster::where('item_code', 'MEE-DEL-1')->first());
        self::assertNull(DiamondAdjustment::where('item_code', 'MEE-DEL-1')->first());
        self::assertNotNull(DiamondAdjustment::withTrashed()->where('item_code', 'MEE-DEL-1')->first());
        self::assertNull(GiaPrice::where('item_code', 'MEE-DEL-1')->first());
        self::assertNotNull(GiaPrice::withTrashed()->where('item_code', 'MEE-DEL-1')->first());
        self::assertSame(1, StockMovement::where('item_code', 'MEE-DEL-1')->count());
    }

    public function test_deleting_one_transferred_row_keeps_item_master_while_other_row_exists(): void
    {
        $purchase = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-DEL-2', 'internal_purchase' => 'Main', 'original_price' => 1000,
            'register_date' => '2026-12-01',
        ]))->getData(true)['data'];
        $transfer = $this->controller->transfer(Request::create('/', 'POST', [
            'destination_branch' => 'Shan Shan',
        ]), $purchase['id'])->getData(true)['data'];

        $this->controller->destroy($this->adminRequest(), $transfer['source']['id']);

        self::assertNotNull(ItemMaster::where('item_code', 'MEE-DEL-2')->first());
        self::assertNotNull(DiamondInventory::find($transfer['target']['id']));

        $this->controller->destroy($this->adminRequest(), $transfer['target']['id']);
        // Item Master is shared catalog data — it survives even the last row.
        self::assertNotNull(ItemMaster::where('item_code', 'MEE-DEL-2')->first());
        self::assertNull(DiamondInventory::where('item_code', 'MEE-DEL-2')->first());
        self::assertNotNull(DiamondInventory::withTrashed()->where('item_code', 'MEE-DEL-2')->first());
    }

    public function test_transfer_between_same_named_branches_uses_branch_id(): void
    {
        $tachileik = Branch::create([
            'organization_id' => 'org-a', 'name' => 'ဆိုင်အမှတ်-၇', 'code' => 'S7-TCL', 'township' => 'တာချီလိတ်မြို့', 'status' => 'active',
        ]);
        $kengtung = Branch::create([
            'organization_id' => 'org-a', 'name' => 'ဆိုင်အမှတ်-၇', 'code' => 'S7-KT', 'township' => 'ကျိုင်းတုံမြို့', 'status' => 'active',
        ]);

        // Purchase linked by UUID — the name alone is ambiguous and must not be guessed.
        $purchase = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-DUP-1', 'branch_id' => $tachileik->id, 'original_price' => 1000,
            'register_date' => '2026-12-01',
        ]))->getData(true)['data'];
        self::assertSame($tachileik->id, $purchase['branch_id']);
        self::assertSame($tachileik->id, $purchase['stock_branch_id']);
        self::assertSame('ဆိုင်အမှတ်-၇', $purchase['internal_purchase']);

        // Same-name transfer is allowed because identity is the UUID, not the string.
        $response = $this->controller->transfer(Request::create('/', 'POST', [
            'destination_branch_id' => $kengtung->id, 'movement_date' => '2026-12-03',
        ]), $purchase['id'])->getData(true)['data'];
        self::assertSame($tachileik->id, $response['target']['branch_id']);
        self::assertSame($kengtung->id, $response['target']['stock_branch_id']);
        self::assertEquals(0, $response['source']['closing_qty']);
        self::assertEquals(1, $response['target']['closing_qty']);

        $movements = $this->controller->movements($response['target']['id'])->getData(true)['data'];
        self::assertSame($tachileik->id, $movements[1]['branch_id']);
        self::assertSame($kengtung->id, $movements[2]['branch_id']);

        // Transferring back to the truly identical stock branch is still blocked.
        try {
            $this->controller->transfer(Request::create('/', 'POST', [
                'destination_branch_id' => $kengtung->id,
            ]), $response['target']['id']);
            self::fail('Same-branch transfer must be blocked.');
        } catch (ValidationException $exception) {
            self::assertArrayHasKey('destination_branch', $exception->errors());
        }

        // Ambiguous legacy name strings are never auto-resolved.
        try {
            $this->controller->purchase(Request::create('/', 'POST', [
                'item_code' => 'MEE-DUP-2', 'internal_purchase' => 'ဆိုင်အမှတ်-၇',
                'register_date' => '2026-12-01',
            ]));
            $row = DiamondInventory::where('item_code', 'MEE-DUP-2')->sole();
            self::assertNull($row->branch_id);
        } catch (ValidationException) {
            self::fail('Unresolvable names should still save as legacy strings.');
        }
    }

    public function test_branch_id_filter_excludes_rows_without_a_current_stock_location(): void
    {
        $main = Branch::where('organization_id', 'org-a')->where('name', 'Main')->sole();
        $linked = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-FLT-1', 'branch_id' => $main->id, 'register_date' => '2026-12-01',
        ]))->getData(true)['data'];
        DiamondInventory::create([
            'organization_id' => 'org-a', 'item_code' => 'MEE-FLT-LEGACY',
            'internal_purchase' => 'Main', 'purchase_qty' => 1,
        ]);
        DiamondInventory::create([
            'organization_id' => 'org-a', 'item_code' => 'MEE-FLT-OTHER',
            'internal_purchase' => 'Shan Shan', 'purchase_qty' => 1,
        ]);

        $rows = $this->controller->index(Request::create('/', 'GET', ['branch_id' => $main->id]))
            ->getData(true)['data'];
        $codes = array_column($rows, 'item_code');
        sort($codes);
        self::assertSame(['MEE-FLT-1'], $codes);
        self::assertSame($main->id, $linked['branch_id']);
    }

    public function test_sell_marks_item_out_hides_it_from_current_stock_and_keeps_history(): void
    {
        $purchase = $this->controller->purchase(Request::create('/', 'POST', [
            'item_code' => 'MEE-SALE-1', 'internal_purchase' => 'Main', 'original_price' => 1000,
            'register_date' => '2026-12-01',
        ]))->getData(true)['data'];

        $sold = $this->controller->sell(Request::create('/', 'POST', [
            'movement_date' => '2026-12-03', 'out_type' => 'Sale', 'reference_no' => 'INV-1',
        ]), $purchase['id'])->getData(true)['data'];

        self::assertEquals(1, $sold['out_qty']);
        self::assertEquals(0, $sold['closing_qty']);
        self::assertSame('Sale', $sold['out_type']);
        self::assertCount(0, $this->rows());
        $soldRows = $this->controller->index(Request::create('/', 'GET', ['stock_view' => 'sold_out']))->getData(true)['data'];
        self::assertCount(1, $soldRows);
        self::assertSame($purchase['id'], $soldRows[0]['id']);
        $allRows = $this->controller->index(Request::create('/', 'GET', ['stock_view' => 'all']))->getData(true)['data'];
        self::assertCount(1, $allRows);
        self::assertSame($purchase['id'], $allRows[0]['id']);
        $movements = $this->controller->movements($purchase['id'])->getData(true)['data'];
        self::assertSame(['purchase', 'sale'], array_column($movements, 'movement_type'));

        try {
            $this->controller->sell(Request::create('/', 'POST', []), $purchase['id']);
            self::fail('A sold-out physical item must not be sold twice.');
        } catch (ValidationException $exception) {
            self::assertArrayHasKey('item_code', $exception->errors());
        }
    }

    private function adminRequest(): Request
    {
        $request = Request::create('/', 'DELETE');
        $request->setUserResolver(fn () => (object) ['id' => 'admin-1', 'is_super_admin' => true]);

        return $request;
    }

    public function test_force_delete_last_row_cascades_code_records_and_restore_recovers_them(): void
    {
        $inventory = $this->inventory();
        $adjustment = $this->adjustment();
        $otherOrg = $this->adjustment(['organization_id' => 'org-b']);
        $otherCode = $this->adjustment(['item_code' => 'OTHER']);
        $gia = GiaPrice::create(['organization_id' => 'org-a', 'item_code' => 'MEE-10048262']);
        $card = $gia->cards()->create(['gia_card_qty' => 1, 'other_plus' => 250]);

        $this->controller->destroy($this->adminRequest(), $inventory->id);

        self::assertNotNull(DiamondInventory::withTrashed()->find($inventory->id)->deleted_at);
        self::assertNotNull(DiamondAdjustment::withTrashed()->find($adjustment->id)->deleted_at);
        self::assertNotNull(GiaPrice::withTrashed()->find($gia->id)->deleted_at);
        self::assertNotNull(GiaPriceCard::withTrashed()->find($card->id)->deleted_at);
        self::assertNull(DiamondAdjustment::withTrashed()->find($otherOrg->id)->deleted_at);
        self::assertNull(DiamondAdjustment::withTrashed()->find($otherCode->id)->deleted_at);

        $this->controller->restore($this->adminRequest(), $inventory->id);

        self::assertNull(DiamondInventory::withTrashed()->find($inventory->id)->deleted_at);
        self::assertNull(DiamondAdjustment::withTrashed()->find($adjustment->id)->deleted_at);
        self::assertNull(GiaPrice::withTrashed()->find($gia->id)->deleted_at);
        self::assertNull(GiaPriceCard::withTrashed()->find($card->id)->deleted_at);
    }

    public function test_force_delete_with_live_sibling_keeps_code_records(): void
    {
        $inventory = $this->inventory();
        DiamondInventory::create([
            'organization_id' => 'org-a', 'item_code' => 'MEE-10048262',
            'internal_purchase' => 'Shan Shan', 'opening_qty' => 1,
        ]);
        $adjustment = $this->adjustment();
        $gia = GiaPrice::create(['organization_id' => 'org-a', 'item_code' => 'MEE-10048262']);
        $card = $gia->cards()->create(['gia_card_qty' => 1, 'other_plus' => 250]);

        $this->controller->destroy($this->adminRequest(), $inventory->id);

        self::assertNotNull(DiamondInventory::withTrashed()->find($inventory->id)->deleted_at);
        self::assertNull(DiamondAdjustment::withTrashed()->find($adjustment->id)->deleted_at);
        self::assertNull(GiaPrice::withTrashed()->find($gia->id)->deleted_at);
        self::assertNull(GiaPriceCard::withTrashed()->find($card->id)->deleted_at);
    }

    public function test_restore_does_not_resurrect_independently_deleted_records(): void
    {
        $inventory = $this->inventory();
        $independent = $this->adjustment();
        $independent->deleted_at = '2020-01-01 00:00:00';
        $independent->save();
        $cascade = $this->adjustment();

        $this->controller->destroy($this->adminRequest(), $inventory->id);
        $this->controller->restore($this->adminRequest(), $inventory->id);

        self::assertNotNull(DiamondAdjustment::withTrashed()->find($independent->id)->deleted_at);
        self::assertNull(DiamondAdjustment::withTrashed()->find($cascade->id)->deleted_at);
    }

    public function test_permanent_destroy_purges_row_and_cascade_stamped_records(): void
    {
        $inventory = $this->inventory();
        $movement = StockMovement::create([
            'organization_id' => 'org-a', 'inventory_id' => $inventory->id,
            'item_code' => 'MEE-10048262', 'movement_type' => 'purchase',
            'quantity' => 2, 'movement_date' => '2026-12-01',
        ]);
        $cascade = $this->adjustment();
        $independent = $this->adjustment();
        $independent->deleted_at = '2020-01-01 00:00:00';
        $independent->save();
        $gia = GiaPrice::create(['organization_id' => 'org-a', 'item_code' => 'MEE-10048262']);
        $card = $gia->cards()->create(['gia_card_qty' => 1, 'other_plus' => 250]);
        $otherCode = $this->adjustment(['item_code' => 'OTHER']);

        $this->controller->destroy($this->adminRequest(), $inventory->id);
        $response = $this->controller->permanentDestroy($this->adminRequest(), $inventory->id);

        self::assertSame(200, $response->getStatusCode());
        self::assertNull(DiamondInventory::withTrashed()->find($inventory->id));
        self::assertNull(DiamondAdjustment::withTrashed()->find($cascade->id));
        self::assertNull(GiaPrice::withTrashed()->find($gia->id));
        self::assertNull(GiaPriceCard::withTrashed()->find($card->id));
        // Records stamped with a different deleted_at and other codes survive.
        self::assertNotNull(DiamondAdjustment::withTrashed()->find($independent->id));
        self::assertNotNull(DiamondAdjustment::withTrashed()->find($otherCode->id));
        // Movement history always stays.
        self::assertNotNull(StockMovement::withTrashed()->find($movement->id));
    }

    public function test_permanent_destroy_requires_super_admin_and_trashed_row(): void
    {
        $inventory = $this->inventory();

        $nonAdmin = Request::create('/', 'DELETE');
        $nonAdmin->setUserResolver(fn () => (object) ['id' => 'u-1', 'is_super_admin' => false]);
        $response = $this->controller->permanentDestroy($nonAdmin, $inventory->id);
        self::assertSame(403, $response->getStatusCode());
        self::assertNull(DiamondInventory::withTrashed()->find($inventory->id)->deleted_at);

        // A live row cannot be purged — it must be archived first.
        try {
            $this->controller->permanentDestroy($this->adminRequest(), $inventory->id);
            self::fail('Live rows must not be permanently deleted.');
        } catch (\Illuminate\Database\Eloquent\ModelNotFoundException) {
        }
    }

    public function test_bulk_permanent_destroy_purges_archived_rows(): void
    {
        $first = $this->inventory();
        $second = DiamondInventory::create([
            'organization_id' => 'org-a', 'item_code' => 'MEE-20000000',
            'internal_purchase' => 'Shan Shan', 'opening_qty' => 1,
        ]);
        $live = DiamondInventory::create([
            'organization_id' => 'org-a', 'item_code' => 'MEE-30000000',
            'internal_purchase' => 'Shan Shan', 'opening_qty' => 1,
        ]);

        $this->controller->destroy($this->adminRequest(), $first->id);
        $this->controller->destroy($this->adminRequest(), $second->id);

        $request = Request::create('/', 'POST', ['ids' => [$first->id, $second->id, $live->id]]);
        $request->setUserResolver(fn () => (object) ['id' => 'admin-1', 'is_super_admin' => true]);
        $response = $this->controller->bulkPermanentDestroy($request);
        $data = $response->getData(true);

        self::assertSame(200, $response->getStatusCode());
        self::assertCount(2, $data['data']['deleted']);
        self::assertNull(DiamondInventory::withTrashed()->find($first->id));
        self::assertNull(DiamondInventory::withTrashed()->find($second->id));
        // The live row passed in the payload is untouched — purge needs the archive.
        self::assertNull(DiamondInventory::withTrashed()->find($live->id)->deleted_at);
    }

    public function test_row_bound_adjustment_applies_only_to_its_row(): void
    {
        $first = $this->inventory();
        $second = DiamondInventory::create([
            'organization_id' => 'org-a', 'item_code' => 'MEE-10048262',
            'diamond_qty' => 2, 'gem_qty' => 2, 'diamond_carat' => 0.5,
            'gem_carat' => 0.5, 'total_gram' => 2.0,
            'original_price' => 2000, 'adjustment' => 40, 'opening_qty' => 1,
            'stock_branch' => 'Shan Shan',
        ]);

        // A row-bound adjustment (e.g. made at the destination branch) must
        // not overwrite the sibling row's own values.
        $this->adjustment(['inventory_id' => $second->id]);

        $rows = collect($this->rows())->keyBy('id');

        self::assertEquals(3, $rows[(string) $second->id]['diamond_qty']);
        self::assertEquals(250.5, $rows[(string) $second->id]['adjustment']);
        self::assertEquals(1, $rows[(string) $first->id]['diamond_qty']);
        self::assertEquals(10, $rows[(string) $first->id]['adjustment']);
    }

    public function test_adjustment_resync_is_scoped_to_each_stock_row(): void
    {
        $first = $this->inventory();
        $second = DiamondInventory::create([
            'organization_id' => 'org-a', 'item_code' => 'MEE-10048262',
            'diamond_qty' => 2, 'total_gram' => 2.0,
            'original_price' => 2000, 'adjustment' => 40, 'opening_qty' => 1,
        ]);
        $controller = app()->make(DiamondAdjustmentController::class);

        $adj = $this->adjustment(['inventory_id' => $first->id]);
        $controller->update(Request::create('/', 'PUT', [
            'item_code' => 'MEE-10048262',
            'inventory_id' => $first->id,
        ]), (string) $adj->id);
        self::assertEquals(250.5, $first->fresh()->adjustment);
        self::assertNull($second->fresh()->adjustment);

        // Rebinding to the other row moves the amount — the first row is
        // strictly derived and no longer carries it.
        $controller->update(Request::create('/', 'PUT', [
            'item_code' => 'MEE-10048262',
            'inventory_id' => $second->id,
        ]), (string) $adj->id);
        self::assertNull($first->fresh()->adjustment);
        self::assertEquals(250.5, $second->fresh()->adjustment);

        // Deleting clears the row's derived amount.
        $controller->destroy(Request::create('/', 'DELETE'), (string) $adj->id);
        self::assertNull($second->fresh()->adjustment);
    }

    public function test_adjustment_requires_a_stock_row_and_matching_code(): void
    {
        $first = $this->inventory();
        $other = DiamondInventory::create([
            'organization_id' => 'org-a', 'item_code' => 'OTHER-CODE',
            'diamond_qty' => 2, 'total_gram' => 2.0,
            'original_price' => 2000, 'opening_qty' => 1,
        ]);
        $controller = app()->make(DiamondAdjustmentController::class);

        try {
            $controller->store(Request::create('/', 'POST', ['item_code' => 'MEE-10048262']));
            self::fail('Missing inventory_id should be rejected');
        } catch (ValidationException $e) {
            self::assertArrayHasKey('inventory_id', $e->errors());
        }

        try {
            $controller->store(Request::create('/', 'POST', [
                'item_code' => 'MEE-10048262',
                'inventory_id' => $other->id,
            ]));
            self::fail('A stock row of another item code should be rejected');
        } catch (ValidationException $e) {
            self::assertArrayHasKey('inventory_id', $e->errors());
        }

        $controller->store(Request::create('/', 'POST', [
            'item_code' => 'MEE-10048262',
            'inventory_id' => $first->id,
        ]));
        self::assertEquals(1, DiamondAdjustment::where('item_code', 'MEE-10048262')->count());
    }
}
