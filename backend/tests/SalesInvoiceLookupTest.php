<?php

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Controllers\SalesInvoiceController;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\GoldInventory;
use App\Modules\FaSr\Models\PlatinumInventory;
use App\Support\OrganizationContext;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use PHPUnit\Framework\TestCase;

final class SalesInvoiceLookupTest extends TestCase
{
    private string $shopId;

    private string $otherShopId;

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
            '2026_12_01_000009_create_fa_sr_diamond_inventories_table.php',
            '2026_12_02_000011_add_fa_sr_item_movement_support.php',
            '2026_12_03_000013_add_branch_id_to_fa_sr_item_tables.php',
            '2026_12_03_000014_add_stock_branch_to_fa_sr_diamond_inventories.php',
            '2026_12_05_000016_create_fa_sr_platinum_inventories_table.php',
            '2026_12_05_000017_create_fa_sr_platinum_adjustments_table.php',
            '2026_12_07_000018_create_fa_sr_gold_inventories_table.php',
            '2026_12_07_000019_create_fa_sr_gold_adjustments_table.php',
            '2026_12_10_000020_add_soft_deletes_to_fa_sr_stock_tables.php',
            '2026_12_13_000002_add_inventory_id_to_fa_sr_adjustments_tables.php',
            '2026_12_14_000003_require_inventory_id_on_fa_sr_adjustments_tables.php',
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

        $context = new OrganizationContext;
        $context->setOrganizationId('org-a');
        app()->instance(OrganizationContext::class, $context);

        $shop = Branch::create(['organization_id' => 'org-a', 'name' => 'ဆိုင်အမှတ်-၉', 'code' => 'S9', 'status' => 'active']);
        $other = Branch::create(['organization_id' => 'org-a', 'name' => 'ဆိုင်အမှတ်-၇', 'code' => 'S7', 'status' => 'active']);
        $this->shopId = $shop->id;
        $this->otherShopId = $other->id;
    }

    protected function tearDown(): void
    {
        DB::disconnect('sqlite');
        restore_error_handler();
        restore_exception_handler();
        parent::tearDown();
    }

    public function test_locked_staff_can_look_up_in_stock_diamond_gold_and_platinum_codes(): void
    {
        DiamondInventory::create([
            'organization_id' => 'org-a',
            'item_code' => 'MP-10033340',
            'item_category' => 'Ring',
            'opening_qty' => 1,
            'purchase_qty' => 0,
            'out_qty' => 0,
            'internal_purchase' => 'ဆိုင်အမှတ်-၉',
            'branch_id' => $this->shopId,
            'stock_branch' => 'ဆိုင်အမှတ်-၉',
            'stock_branch_id' => $this->shopId,
            'original_price' => 1000,
        ]);
        GoldInventory::create([
            'organization_id' => 'org-a',
            'item_code' => 'HGE-868',
            'opening_qty' => 1,
            'purchase_qty' => 0,
            'out_qty' => 0,
            'internal_purchase' => 'ဆိုင်အမှတ်-၉',
            'branch_id' => $this->shopId,
            'stock_branch' => 'ဆိုင်အမှတ်-၉',
            'stock_branch_id' => $this->shopId,
        ]);
        PlatinumInventory::create([
            'organization_id' => 'org-a',
            'item_code' => 'MPTHC-10004089',
            'opening_qty' => 1,
            'purchase_qty' => 0,
            'out_qty' => 0,
            'internal_purchase' => 'ဆိုင်အမှတ်-၉',
            'branch_id' => $this->shopId,
            'stock_branch' => 'ဆိုင်အမှတ်-၉',
            'stock_branch_id' => $this->shopId,
        ]);

        $diamond = $this->lookup('MP-10033340', 'diamond');
        $gold = $this->lookup('HGE-868', 'gold');
        $platinum = $this->lookup('MPTHC-10004089', 'platinum');

        self::assertSame('MP-10033340', $diamond['item_code']);
        self::assertSame($this->shopId, $diamond['branch_id']);
        self::assertSame('HGE-868', $gold['item_code']);
        self::assertSame($this->shopId, $gold['branch_id']);
        self::assertSame('MPTHC-10004089', $platinum['item_code']);
        self::assertSame($this->shopId, $platinum['branch_id']);
    }

    public function test_locked_staff_skip_sold_out_and_other_branch_rows(): void
    {
        DiamondInventory::create([
            'organization_id' => 'org-a',
            'item_code' => 'MR-10059317',
            'opening_qty' => 1,
            'purchase_qty' => 0,
            'out_qty' => 0,
            'stock_branch' => 'ဆိုင်အမှတ်-၉',
            'stock_branch_id' => $this->shopId,
        ]);
        DiamondInventory::create([
            'organization_id' => 'org-a',
            'item_code' => 'MR-10059317',
            'opening_qty' => 1,
            'purchase_qty' => 0,
            'out_qty' => 1,
            'stock_branch' => 'ဆိုင်အမှတ်-၉',
            'stock_branch_id' => $this->shopId,
        ]);
        DiamondInventory::create([
            'organization_id' => 'org-a',
            'item_code' => 'MEE-10044977',
            'opening_qty' => 1,
            'purchase_qty' => 0,
            'out_qty' => 0,
            'stock_branch' => 'ဆိုင်အမှတ်-၇',
            'stock_branch_id' => $this->otherShopId,
        ]);

        $inStock = $this->lookup('MR-10059317', 'diamond');
        $otherBranch = $this->lookup('MEE-10044977', 'diamond');

        self::assertSame('MR-10059317', $inStock['item_code']);
        self::assertSame($this->shopId, $inStock['branch_id']);
        self::assertNull($otherBranch);
    }

    /** @return array<string, mixed>|null */
    private function lookup(string $itemCode, string $metal): ?array
    {
        $request = Request::create('/', 'GET', ['metal' => $metal]);
        $request->setUserResolver(fn () => (object) [
            'id' => 'staff-9',
            'is_super_admin' => false,
            'branch_id' => $this->shopId,
            'organization_id' => 'org-a',
        ]);

        return app()->make(SalesInvoiceController::class)
            ->lookupItem($request, $itemCode)
            ->getData(true)['data'];
    }
}
