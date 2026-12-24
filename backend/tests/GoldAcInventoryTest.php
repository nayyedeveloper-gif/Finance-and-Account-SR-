<?php

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Controllers\GoldAcInventoryController;
use App\Modules\FaSr\Controllers\GoldAcReportController;
use App\Modules\FaSr\Controllers\GoldAcStockTransferController;
use App\Modules\FaSr\Models\GoldAcInventory;
use App\Modules\FaSr\Models\GoldAcTransfer;
use App\Modules\FaSr\Support\GoldAcItemLabel;
use App\Modules\FaSr\Support\GoldWeight;
use App\Support\OrganizationContext;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use PHPUnit\Framework\TestCase;

final class GoldAcInventoryTest extends TestCase
{
    private GoldAcInventoryController $controller;

    private GoldAcStockTransferController $history;

    private GoldAcReportController $report;

    private string $branchA;

    private string $branchB;

    private string $groupId;

    private string $typeId;

    private string $categoryId;

    private string $densityId;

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
            '2026_11_28_000002_create_fa_sr_master_lookups_table.php',
            '2026_11_30_000003_recreate_fa_sr_item_categories_table.php',
            '2026_11_30_000004_create_fa_sr_item_types_table.php',
            '2026_11_30_000005_create_fa_sr_densities_table.php',
            '2026_12_01_000005_create_fa_sr_item_groups_table.php',
        ] as $migration) {
            (require __DIR__.'/../app/Modules/FaSr/Migrations/'.$migration)->up();
        }

        DB::table('organizations')->insert([
            'id' => 'org-a',
            'name' => 'Test Org',
            'code' => 'ORG-A',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        $now = now();
        $this->groupId = (string) Str::uuid();
        $this->typeId = (string) Str::uuid();
        $this->categoryId = (string) Str::uuid();
        $this->densityId = (string) Str::uuid();
        DB::table('fa_sr_item_groups')->insert([
            'id' => $this->groupId, 'organization_id' => 'org-a', 'name' => 'Gold AC',
            'created_at' => $now, 'updated_at' => $now,
        ]);
        DB::table('fa_sr_item_types')->insert([
            'id' => $this->typeId, 'organization_id' => 'org-a', 'name' => 'AC အပိုင်း',
            'created_at' => $now, 'updated_at' => $now,
        ]);
        DB::table('fa_sr_item_categories')->insert([
            'id' => $this->categoryId, 'organization_id' => 'org-a', 'name' => 'AC အပိုင်း',
            'created_at' => $now, 'updated_at' => $now,
        ]);
        DB::table('fa_sr_densities')->insert([
            'id' => $this->densityId, 'organization_id' => 'org-a',
            'name' => 'စံချိန်မီရွှေ (၁၆ပဲရည်)', 'prefix' => '16',
            'created_at' => $now, 'updated_at' => $now,
        ]);

        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_31_000001_create_fa_sr_gold_ac_inventories_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_31_000002_create_fa_sr_gold_ac_transfers_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_31_000005_ac_gold_item_codes_and_invoice_snapshots.php')->up();

        $context = new OrganizationContext;
        $context->setOrganizationId('org-a');
        app()->instance(OrganizationContext::class, $context);
        $this->controller = app()->make(GoldAcInventoryController::class);
        $this->history = new GoldAcStockTransferController($context);
        $this->report = new GoldAcReportController($context);

        $a = Branch::create(['organization_id' => 'org-a', 'name' => 'ဆိုင်အမှတ်-၁', 'code' => 'B1', 'status' => 'active']);
        $b = Branch::create(['organization_id' => 'org-a', 'name' => 'ဆိုင်အမှတ်-၂', 'code' => 'B2', 'status' => 'active']);
        Branch::create(['organization_id' => 'org-a', 'name' => 'ဆိုင်အမှတ်-၃', 'code' => 'B3', 'status' => 'active']);
        $this->branchA = $a->id;
        $this->branchB = $b->id;
    }

    protected function tearDown(): void
    {
        DB::disconnect('sqlite');
        restore_error_handler();
        restore_exception_handler();
        parent::tearDown();
    }

    /** @return array<string, mixed> */
    private function payload(array $overrides = []): array
    {
        return array_replace([
            'register_date' => '2025-05-16',
            'item_group' => 'Gold AC',
            'item_type' => 'AC အပိုင်း',
            'item_category' => 'AC အပိုင်း',
            'item_name' => 'AC အပိုင်း',
            'density' => 'စံချိန်မီရွှေ (၁၆ပဲရည်)',
            'original_k' => 0,
            'original_p' => 7,
            'original_y' => 5.2,
            'gold_price' => 100000,
            'internal_purchase' => 'ဆိုင်အမှတ်-၁',
            'branch_id' => $this->branchA,
            'opening_qty' => 1,
            'purchase_qty' => 0,
            'out_qty' => 0,
        ], $overrides);
    }

    private function store(array $overrides = []): array
    {
        $response = $this->controller->store(Request::create('/', 'POST', $this->payload($overrides)));

        return $response->getData(true)['data'];
    }

    public function test_crud_and_exact_workbook_formulas(): void
    {
        $created = $this->store();
        $expectedGram = GoldWeight::gramOf(0, 7, 5.2);
        $expectedKyat = GoldWeight::kyatTotalOf(0, 7, 5.2);
        self::assertEqualsWithDelta($expectedGram, $created['original_gram'], 0.0000001);
        self::assertEqualsWithDelta($expectedKyat * 100000, $created['purchase_amount'], 0.0001);
        self::assertEquals(1, $created['closing_qty']);
        self::assertEqualsWithDelta($expectedGram, $created['closing_gram'], 0.0000001);
        self::assertSame($this->groupId, $created['item_group_id']);
        self::assertSame($this->typeId, $created['item_type_id']);
        self::assertSame($this->categoryId, $created['item_category_id']);
        self::assertSame($this->densityId, $created['density_id']);
        self::assertSame('16', $created['density_prefix']);
        self::assertSame($this->branchA, $created['branch_id']);

        $updated = $this->controller->update(
            Request::create('/', 'PUT', $this->payload(['original_p' => 8, 'original_y' => 4.8, 'opening_qty' => 2, 'purchase_qty' => 1, 'out_qty' => 1])),
            $created['id'],
        )->getData(true)['data'];
        $gram2 = GoldWeight::gramOf(0, 8, 4.8);
        self::assertEqualsWithDelta($gram2, $updated['original_gram'], 0.0000001);
        self::assertEquals(2, $updated['closing_qty']);
        self::assertEqualsWithDelta(2 * $gram2, $updated['closing_gram'], 0.0000001);

        $index = $this->controller->index(Request::create('/', 'GET', ['stock_view' => 'all']))->getData(true);
        self::assertCount(1, $index['data']);

        $this->controller->destroy(Request::create('/', 'DELETE'), $created['id']);
        self::assertNull(GoldAcInventory::query()->find($created['id']));
        self::assertNotNull(GoldAcInventory::withTrashed()->find($created['id']));
    }

    public function test_domain_bounds_reject_invalid_kpy_and_negatives(): void
    {
        foreach ([
            ['original_p' => 16],
            ['original_y' => 8],
            ['original_k' => -1],
            ['opening_qty' => -0.1],
            ['gold_price' => -5],
        ] as $bad) {
            try {
                $this->controller->store(Request::create('/', 'POST', $this->payload($bad)));
                self::fail('Expected validation failure for '.json_encode($bad));
            } catch (ValidationException $e) {
                self::assertNotEmpty($e->errors());
            }
        }
    }

    public function test_unknown_master_data_is_rejected_until_mapped_or_created(): void
    {
        try {
            $this->controller->store(Request::create('/', 'POST', $this->payload(['item_type' => 'Unknown Type'])));
            self::fail('Unknown item type should 422');
        } catch (ValidationException $e) {
            self::assertArrayHasKey('item_type', $e->errors());
        }

        $path = $this->writeImportSheet([
            ['Register Date', 'Item Group', 'Item Type', 'Item Category', 'Item Name', 'Density', 'ပဲ', 'ရွေး', 'Internal Purchase', 'Opening Qty'],
            ['2025-05-16', 'Gold AC', 'Brand New Type', 'AC အပိုင်း', 'AC အပိုင်း', 'စံချိန်မီရွှေ (၁၆ပဲရည်)', 7, 5.2, 'ဆိုင်အမှတ်-၁', 1],
        ]);
        $file = new UploadedFile($path, 'ac.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);

        $preflight = $this->controller->preflightImport(Request::create('/', 'POST', [], [], ['file' => $file]))->getData(true);
        self::assertTrue($preflight['data']['preflight']);
        self::assertNotEmpty($preflight['data']['unknown_values']);
        self::assertSame(0, GoldAcInventory::query()->count());

        $createFile = new UploadedFile($path, 'ac.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);
        $importCreate = Request::create('/', 'POST', [
            'resolutions' => json_encode([
                ['field' => 'item_type', 'raw_value' => 'Brand New Type', 'action' => 'create', 'name' => 'Brand New Type'],
            ]),
        ], [], ['file' => $createFile]);
        $created = $this->controller->import($importCreate)->getData(true);
        self::assertSame(1, $created['data']['imported']);
        $row = GoldAcInventory::query()->first();
        self::assertSame('Brand New Type', $row->item_type);
        self::assertNotNull($row->item_type_id);

        $mapPath = $this->writeImportSheet([
            ['Register Date', 'Item Group', 'Item Type', 'Item Category', 'Item Name', 'Density', 'ပဲ', 'ရွေး', 'Internal Purchase', 'Opening Qty'],
            ['2025-05-16', 'Gold AC', 'Alias Type', 'AC အပိုင်း', 'AC အပိုင်း', 'စံချိန်မီရွှေ (၁၆ပဲရည်)', 6, 3.5, 'ဆိုင်အမှတ်-၂', 1],
        ]);
        $mapFile = new UploadedFile($mapPath, 'map.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);
        $mapped = $this->controller->import(Request::create('/', 'POST', [
            'resolutions' => json_encode([
                ['field' => 'item_type', 'raw_value' => 'Alias Type', 'action' => 'map', 'master_id' => $this->typeId],
            ]),
        ], [], ['file' => $mapFile]))->getData(true);
        self::assertSame(1, $mapped['data']['imported']);
        $mappedRow = GoldAcInventory::query()->where('original_p', 6)->first();
        self::assertSame('AC အပိုင်း', $mappedRow->item_type);
        self::assertSame($this->typeId, $mappedRow->item_type_id);
    }

    public function test_transfer_updates_balances_and_history(): void
    {
        $created = $this->store(['item_code' => 'AC-1']);
        $result = $this->controller->transfer(Request::create('/', 'POST', [
            'destination_branch_id' => $this->branchB,
            'movement_date' => '2026-12-10',
            'reference_no' => 'TR-1',
        ]), $created['id'])->getData(true)['data'];

        self::assertEquals(0, $result['source']['closing_qty']);
        self::assertSame('Transferred', $result['source']['out_type']);
        self::assertEquals(1, $result['target']['closing_qty']);
        self::assertSame($this->branchB, $result['target']['branch_id']);
        self::assertSame($this->groupId, $result['target']['item_group_id']);
        self::assertSame($this->densityId, $result['target']['density_id']);
        self::assertSame(1, GoldAcTransfer::query()->count());

        $history = $this->history->index(Request::create('/', 'GET'))->getData(true)['data'];
        self::assertCount(1, $history);
        self::assertSame('ဆိုင်အမှတ်-၁', $history[0]['from_branch']);
        self::assertSame('ဆိုင်အမှတ်-၂', $history[0]['to_branch']);
        self::assertSame('in_stock', $history[0]['item_status']);
    }

    public function test_report_groups_by_active_branches_with_grand_total(): void
    {
        $this->store(['register_date' => '2026-12-01', 'opening_qty' => 0, 'purchase_qty' => 1]);
        $created = $this->store([
            'register_date' => '2026-11-01',
            'opening_qty' => 1,
            'purchase_qty' => 0,
            'item_code' => 'AC-OPEN',
        ]);
        $this->controller->transfer(Request::create('/', 'POST', [
            'destination_branch_id' => $this->branchB,
            'movement_date' => '2026-12-05',
        ]), $created['id']);
        $sale = $this->store([
            'register_date' => '2026-12-02',
            'opening_qty' => 0,
            'purchase_qty' => 1,
            'item_code' => 'AC-SALE',
            'branch_id' => $this->branchA,
            'internal_purchase' => 'ဆိုင်အမှတ်-၁',
        ]);
        $this->controller->sell(Request::create('/', 'POST', [
            'movement_date' => '2026-12-08',
            'out_type' => 'Sale',
        ]), $sale['id']);

        $payload = $this->report->show(Request::create('/', 'GET', [
            'from_date' => '2026-12-01',
            'to_date' => '2026-12-31',
        ]))->getData(true)['data'];

        self::assertCount(2, $payload['data']['rows']);
        $byName = [];
        foreach ($payload['data']['rows'] as $row) {
            $byName[$row['branch_name']] = $row;
        }
        self::assertArrayHasKey('ဆိုင်အမှတ်-၁', $byName);
        self::assertArrayHasKey('ဆိုင်အမှတ်-၂', $byName);

        $a = $byName['ဆိုင်အမှတ်-၁'];
        $b = $byName['ဆိုင်အမှတ်-၂'];
        self::assertEquals(1, $a['opening']['qty']);
        self::assertEquals(2, $a['internal_purchase']['qty']);
        self::assertEquals(1, $a['internal_sale']['qty']);
        self::assertEquals(1, $a['sale']['qty']);
        self::assertEquals(1, $a['closing']['qty']);
        self::assertEquals(1, $b['internal_purchase']['qty']);
        self::assertEquals(1, $b['closing']['qty']);
        self::assertEquals(
            $a['closing']['qty'] + $b['closing']['qty'],
            $payload['data']['grand_total']['closing']['qty'],
        );
        self::assertEquals($payload['data']['grand_total']['closing']['qty'], $payload['kpis']['closing_qty']);
        self::assertEquals($payload['data']['grand_total']['closing']['gram'], $payload['kpis']['closing_gram']);
        self::assertEquals($payload['data']['grand_total']['sale']['qty'], $payload['kpis']['sold_qty']);
        self::assertEquals($payload['data']['grand_total']['sale']['gram'], $payload['kpis']['sold_gram']);
    }

    public function test_bulk_delete_skips_transferred_rows_and_export_can_target_ids(): void
    {
        $free = $this->store(['item_code' => 'AC-FREE']);
        $moved = $this->store(['item_code' => 'AC-MOVED']);
        $this->controller->transfer(Request::create('/', 'POST', [
            'destination_branch_id' => $this->branchB,
            'movement_date' => '2026-12-10',
        ]), $moved['id']);

        $check = $this->controller->bulkDeleteCheck(Request::create('/', 'POST', [
            'ids' => [$free['id'], $moved['id']],
        ]))->getData(true)['data']['items'];
        $byId = collect($check)->keyBy('id');
        self::assertTrue($byId[$free['id']]['deletable']);
        self::assertFalse($byId[$moved['id']]['deletable']);
        self::assertSame(1, $byId[$moved['id']]['movement_types']['transfer_out']);

        $result = $this->controller->bulkDestroy(Request::create('/', 'POST', [
            'ids' => [$free['id'], $moved['id']],
        ]))->getData(true)['data'];
        self::assertCount(1, $result['deleted']);
        self::assertSame($free['id'], $result['deleted'][0]['id']);
        self::assertCount(1, $result['skipped']);
        self::assertSame($moved['id'], $result['skipped'][0]['id']);
        self::assertNull(GoldAcInventory::query()->find($free['id']));
        self::assertNotNull(GoldAcInventory::query()->find($moved['id']));

        $selected = $this->controller->index(Request::create('/', 'GET', [
            'ids' => $moved['id'],
            'stock_view' => 'all',
        ]))->getData(true)['data'];
        self::assertCount(1, $selected);
        self::assertSame($moved['id'], $selected[0]['id']);
    }

    public function test_import_reads_all_rows_from_the_inventory_sheet_when_report_is_active(): void
    {
        $book = new Spreadsheet;
        $master = $book->getActiveSheet();
        $master->setTitle('Master Data');
        $master->fromArray([
            ['Item Group', '', 'Item Type'],
            ['Gold AC', '', 'AC အပိုင်း'],
        ]);

        $inventory = $book->createSheet();
        $inventory->setTitle('Gold AC Inventory');
        $inventory->fromArray([
            [],
            ['', '', '', '', '', '', '', 'အထည်ချိန် (Original )'],
            ['Register Date', 'Item Group', 'Item Type', 'Item Category', 'Item Name', 'Density', 'Density Prefix', 'ကျပ်', 'ပဲ', 'ရွေး', 'Gram', 'Gold Price', 'Purchase Amount', 'Internal Purchase', 'Opening Qty', 'Purchase Qty'],
            ['2025-05-16', 'Gold AC', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း', 'စံချိန်မီရွှေ (၁၆ပဲရည်)', '16', '', 7, 5.2, '', '', '', 'ဆိုင်အမှတ်-၁', 1, ''],
            ['2025-05-16', 'Gold AC', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း', 'စံချိန်မီရွှေ (၁၆ပဲရည်)', '16', '', 8, 4.8, '', '', '', 'ဆိုင်အမှတ်-၂', '', 1],
            ['2025-05-16', 'Gold AC', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း', 'စံချိန်မီရွှေ (၁၆ပဲရည်)', '16', '', 6, 3.5, '', '', '', 'ဆိုင်အမှတ်-၁', '', 1],
            ['2025-05-16', 'Gold AC', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း', 'စံချိန်မီရွှေ (၁၆ပဲရည်)', '16', '', 9, 2.1, '', '', '', 'ဆိုင်အမှတ်-၂', '', 1],
        ]);

        $report = $book->createSheet();
        $report->setTitle('Report');
        $report->fromArray([
            ['', 'Branch', 'Opening'],
            ['', 'ဆိုင်အမှတ်-၁', 0],
        ]);
        $book->setActiveSheetIndex(2);

        $path = sys_get_temp_dir().DIRECTORY_SEPARATOR.'gold-ac-workbook-'.Str::uuid().'.xlsx';
        (new Xlsx($book))->save($path);
        $file = new UploadedFile($path, '29 Software ( AC Gold Inventory ).xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);

        $imported = $this->controller->import(Request::create('/', 'POST', [], [], ['file' => $file]))->getData(true);
        self::assertSame(4, $imported['data']['imported']);
        self::assertSame(4, GoldAcInventory::query()->count());
        self::assertSame(
            ['ဆိုင်အမှတ်-၁', 'ဆိုင်အမှတ်-၂', 'ဆိုင်အမှတ်-၁', 'ဆိုင်အမှတ်-၂'],
            GoldAcInventory::query()->orderBy('sort_order')->pluck('internal_purchase')->all(),
        );
        self::assertSame(
            GoldAcInventory::query()->orderBy('sort_order')->pluck('internal_purchase')->all(),
            GoldAcInventory::query()->orderBy('sort_order')->pluck('branch_name')->all(),
        );
        $codes = GoldAcInventory::query()->orderBy('sort_order')->pluck('item_code')->all();
        self::assertCount(4, array_unique($codes));
        foreach ($codes as $code) {
            self::assertMatchesRegularExpression('/^ACG-\d{6}-\d{4}$/', (string) $code);
        }
    }

    public function test_ac_label_formatting(): void
    {
        self::assertSame('AC (150 ကျပ်)', GoldAcItemLabel::fromWeights(150.0, 0.0, 0.0));
        self::assertSame('AC (6 ပဲ 3.5 ရွေး)', GoldAcItemLabel::fromWeights(0.0, 6.0, 3.5));
        self::assertSame('AC (7 ကျပ် 5.2 ပဲ 7.8 ရွေး)', GoldAcItemLabel::fromWeights(7.0, 5.2, 7.8));
        self::assertSame('AC အပိုင်း', GoldAcItemLabel::fromWeights(0.0, 0.0, 0.0));
    }

    public function test_manual_create_and_import_generate_unique_hidden_item_codes(): void
    {
        $first = $this->store(['item_code' => 'CLIENT-CODE', 'register_date' => '2026-12-24']);
        $second = $this->store(['register_date' => '2026-12-24', 'original_p' => 6, 'original_y' => 3.5]);
        self::assertMatchesRegularExpression('/^ACG-261224-\d{4}$/', (string) $first['item_code']);
        self::assertMatchesRegularExpression('/^ACG-261224-\d{4}$/', (string) $second['item_code']);
        self::assertNotSame($first['item_code'], $second['item_code']);
        self::assertNotSame('CLIENT-CODE', $first['item_code']);
        self::assertSame('AC (7 ပဲ 5.2 ရွေး)', $first['display_label']);

        $path = $this->writeImportSheet([
            ['Register Date', 'Item Group', 'Item Type', 'Item Category', 'Item Name', 'Density', 'ပဲ', 'ရွေး', 'Internal Purchase', 'Opening Qty'],
            ['2026-12-24', 'Gold AC', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း', 'စံချိန်မီရွှေ (၁၆ပဲရည်)', 7, 5.2, 'ဆိုင်အမှတ်-၁', 1],
            ['2026-12-24', 'Gold AC', 'AC အပိုင်း', 'AC အပိုင်း', 'AC အပိုင်း', 'စံချိန်မီရွှေ (၁၆ပဲရည်)', 6, 3.5, 'ဆိုင်အမှတ်-၁', 1],
        ]);
        $file = new UploadedFile($path, 'ac.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', null, true);
        $imported = $this->controller->import(Request::create('/', 'POST', [], [], ['file' => $file]))->getData(true);
        self::assertSame(2, $imported['data']['imported']);
        $importedCodes = GoldAcInventory::query()->whereNotIn('id', [$first['id'], $second['id']])->pluck('item_code');
        self::assertCount(2, $importedCodes->unique());
        foreach ($importedCodes as $code) {
            self::assertMatchesRegularExpression('/^ACG-261224-\d{4}$/', (string) $code);
        }
        self::assertSame(4, GoldAcInventory::query()->distinct('item_code')->count('item_code'));
    }

    public function test_picker_index_lists_only_in_stock_rows_for_the_active_branch(): void
    {
        $inStockA = $this->store(['branch_id' => $this->branchA, 'internal_purchase' => 'ဆိုင်အမှတ်-၁']);
        $soldA = $this->store(['branch_id' => $this->branchA, 'internal_purchase' => 'ဆိုင်အမှတ်-၁', 'original_p' => 6]);
        $inStockB = $this->store(['branch_id' => $this->branchB, 'internal_purchase' => 'ဆိုင်အမှတ်-၂', 'original_p' => 8]);
        $this->controller->sell(Request::create('/', 'POST', [
            'movement_date' => '2026-12-24',
            'out_type' => 'Sale',
        ]), $soldA['id']);

        $rows = $this->controller->index(Request::create('/', 'GET', [
            'branch_id' => $this->branchA,
            'stock_view' => 'in_stock',
        ]))->getData(true)['data'];
        $ids = array_column($rows, 'id');
        self::assertContains($inStockA['id'], $ids);
        self::assertNotContains($soldA['id'], $ids);
        self::assertNotContains($inStockB['id'], $ids);
        foreach ($rows as $row) {
            self::assertGreaterThan(0, (float) $row['closing_qty']);
            self::assertSame($this->branchA, $row['branch_id']);
            self::assertNotEmpty($row['item_code']);
            self::assertNotEmpty($row['display_label']);
        }
    }

    /** @param  list<list<mixed>>  $rows */
    private function writeImportSheet(array $rows): string
    {
        $book = new Spreadsheet;
        $sheet = $book->getActiveSheet();
        foreach ($rows as $r => $cols) {
            foreach ($cols as $c => $value) {
                $sheet->setCellValue([$c + 1, $r + 1], $value);
            }
        }
        $path = sys_get_temp_dir().DIRECTORY_SEPARATOR.'gold-ac-'.Str::uuid().'.xlsx';
        (new Xlsx($book))->save($path);

        return $path;
    }
}
