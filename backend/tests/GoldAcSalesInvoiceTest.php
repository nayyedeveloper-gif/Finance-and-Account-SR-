<?php

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Controllers\GoldAcInventoryController;
use App\Modules\FaSr\Controllers\SalesInvoiceController;
use App\Modules\FaSr\Models\GoldAcInventory;
use App\Modules\FaSr\Models\SalesInvoice;
use App\Modules\FaSr\Support\GoldAcInvoiceSnapshot;
use App\Modules\FaSr\Support\GoldAcItemLabel;
use App\Modules\FaSr\Support\GoldWeight;
use App\Support\OrganizationContext;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PHPUnit\Framework\TestCase;

final class GoldAcSalesInvoiceTest extends TestCase
{
    private GoldAcInventoryController $inventory;

    private string $branchA;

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
        DB::table('fa_sr_item_groups')->insert([
            'id' => (string) Str::uuid(), 'organization_id' => 'org-a', 'name' => 'Gold AC',
            'created_at' => $now, 'updated_at' => $now,
        ]);
        DB::table('fa_sr_item_types')->insert([
            'id' => (string) Str::uuid(), 'organization_id' => 'org-a', 'name' => 'AC အပိုင်း',
            'created_at' => $now, 'updated_at' => $now,
        ]);
        DB::table('fa_sr_item_categories')->insert([
            'id' => (string) Str::uuid(), 'organization_id' => 'org-a', 'name' => 'AC အပိုင်း',
            'created_at' => $now, 'updated_at' => $now,
        ]);
        DB::table('fa_sr_densities')->insert([
            'id' => (string) Str::uuid(), 'organization_id' => 'org-a',
            'name' => 'စံချိန်မီရွှေ (၁၆ပဲရည်)', 'prefix' => '16',
            'created_at' => $now, 'updated_at' => $now,
        ]);

        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_31_000001_create_fa_sr_gold_ac_inventories_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_31_000002_create_fa_sr_gold_ac_transfers_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_13_000001_create_fa_sr_sales_invoices_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_15_000004_expand_fa_sr_sales_invoices_and_create_payments.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_21_000001_add_metal_type_to_fa_sr_sales_invoices.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_31_000005_ac_gold_item_codes_and_invoice_snapshots.php')->up();

        $context = new OrganizationContext;
        $context->setOrganizationId('org-a');
        app()->instance(OrganizationContext::class, $context);
        $this->inventory = app()->make(GoldAcInventoryController::class);

        $a = Branch::create(['organization_id' => 'org-a', 'name' => 'ဆိုင်အမှတ်-၁', 'code' => 'B1', 'status' => 'active']);
        $this->branchA = $a->id;
    }

    protected function tearDown(): void
    {
        DB::disconnect('sqlite');
        restore_error_handler();
        restore_exception_handler();
        parent::tearDown();
    }

    public function test_label_formatting_omits_zero_units_and_trims_trailing_zeros(): void
    {
        self::assertSame('AC (150 ကျပ်)', GoldAcItemLabel::fromWeights(150, 0, 0));
        self::assertSame('AC (6 ပဲ 3.5 ရွေး)', GoldAcItemLabel::fromWeights(0, 6, 3.5));
        self::assertSame('AC (7 ကျပ် 5.2 ပဲ 7.8 ရွေး)', GoldAcItemLabel::fromWeights(7, 5.2, 7.8));
        self::assertSame('AC အပိုင်း', GoldAcItemLabel::fromWeights(0, 0, 0));
        self::assertSame('AC (7.8 ရွေး)', GoldAcItemLabel::fromWeights(null, null, 7.80));
    }

    public function test_rounded_gram_restores_the_exact_kyat_conversion(): void
    {
        $exact = GoldWeight::gramOf(1, 0, 0.4);
        self::assertEqualsWithDelta(16.380028125, $exact, 0.0000000001);
        self::assertEqualsWithDelta($exact, GoldWeight::restoreRoundedGram(16.38, $exact), 0.0000000001);
        self::assertEqualsWithDelta($exact, GoldWeight::restoreRoundedGram(16.3800, $exact), 0.0000000001);
        self::assertSame(16.5, GoldWeight::restoreRoundedGram(16.5, $exact));
        self::assertEqualsWithDelta(6921562.5, ($exact / 16.329) * 6900000, 0.0001);
    }

    public function test_lookup_and_checkout_snapshot_stay_immutable_after_stock_changes(): void
    {
        $created = $this->inventory->store(Request::create('/', 'POST', [
            'register_date' => '2026-12-24',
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
        ]))->getData(true)['data'];

        $lookup = app()->make(SalesInvoiceController::class)->lookupItem(
            Request::create('/', 'GET', ['metal' => 'gold-ac']),
            $created['item_code'],
        )->getData(true)['data'];

        self::assertSame($created['item_code'], $lookup['item_code']);
        self::assertSame('AC (7 ပဲ 5.2 ရွေး)', $lookup['display_label']);
        self::assertSame('16', $lookup['density_prefix']);
        self::assertEquals(7, $lookup['item_pe']);
        self::assertEquals(5.2, $lookup['item_ywe']);
        self::assertEqualsWithDelta(
            GoldWeight::gramOf(0, 7, 5.2),
            $lookup['item_gram'],
            0.0000001,
        );
        self::assertEqualsWithDelta($lookup['item_gram'], $lookup['w_gold_gram'], 0.0000001);
        self::assertEquals(100000, $lookup['gold_price']);

        $row = GoldAcInventory::query()->findOrFail($created['id']);
        $snapshot = GoldAcInvoiceSnapshot::fromInventory($row);
        $invoice = new SalesInvoice($snapshot);
        $invoice->inventory_id = $row->id;
        $invoice->item_category = $row->item_category;
        $invoice->item_name = $row->item_name;

        $row->original_p = 9;
        $row->original_y = 1;
        $row->gold_price = 1;
        $row->save();

        $preserved = GoldAcInvoiceSnapshot::preserve($invoice, [
            'item_code' => 'ACG-CHANGED',
            'display_label' => 'AC (changed)',
            'density' => 'changed',
            'density_prefix' => '99',
            'item_kyat' => 99,
            'item_pe' => 9,
            'item_ywe' => 1,
            'item_gram' => 1,
            'w_gold_gram' => 1,
            'gold_price' => 1,
            'inventory_id' => $row->id,
            'customer_name' => 'Updated Customer',
        ]);

        self::assertSame($snapshot['item_code'], $preserved['item_code']);
        self::assertSame('AC (7 ပဲ 5.2 ရွေး)', $preserved['display_label']);
        self::assertSame($snapshot['density_prefix'], $preserved['density_prefix']);
        self::assertEquals(7, $preserved['item_pe']);
        self::assertEquals(5.2, $preserved['item_ywe']);
        self::assertEquals($snapshot['item_gram'], $preserved['item_gram']);
        self::assertEquals(100000, $preserved['gold_price']);
        self::assertSame('Updated Customer', $preserved['customer_name']);
    }
}
