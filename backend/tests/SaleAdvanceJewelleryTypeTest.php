<?php

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Controllers\SaleAdvanceVoucherController;
use App\Modules\FaSr\Models\SaleAdvanceVoucher;
use App\Modules\FaSr\Support\SaleAdvanceService;
use App\Support\OrganizationContext;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\TestCase;

final class SaleAdvanceJewelleryTypeTest extends TestCase
{
    private SaleAdvanceVoucherController $controller;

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
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_13_000001_create_fa_sr_sales_invoices_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_15_000004_expand_fa_sr_sales_invoices_and_create_payments.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_21_000001_add_metal_type_to_fa_sr_sales_invoices.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_22_000010_create_ledger_entries_and_book_target.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_23_000011_rename_ledger_columns_to_official_schema.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_23_000012_create_sale_advance_tables.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_24_000014_add_jewellery_type_to_fa_sr_sale_advance_vouchers.php')->up();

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

        $branch = Branch::create([
            'organization_id' => 'org-a',
            'name' => 'ဆိုင်အမှတ်-၁',
            'code' => 'B1',
            'mtl_shop_no' => 'S1',
            'status' => 'active',
        ]);
        $this->branchA = $branch->id;
        $this->controller = app()->make(SaleAdvanceVoucherController::class);
    }

    protected function tearDown(): void
    {
        DB::disconnect('sqlite');
        restore_error_handler();
        restore_exception_handler();
        parent::tearDown();
    }

    public function test_normalize_accepts_new_metal_keys_and_import_labels(): void
    {
        self::assertSame('gold-ac', SaleAdvanceVoucher::normalizeJewelleryType('AC Gold'));
        self::assertSame('gold-ac', SaleAdvanceVoucher::normalizeJewelleryType('gold-ac'));
        self::assertSame('gold-nk', SaleAdvanceVoucher::normalizeJewelleryType('Shan Shan NK'));
        self::assertSame('gold-nk', SaleAdvanceVoucher::normalizeJewelleryType('gold-nk'));
        self::assertSame('AC Gold', SaleAdvanceVoucher::jewelleryTypeLabel('gold-ac'));
        self::assertSame('Shan Shan NK', SaleAdvanceVoucher::jewelleryTypeLabel('gold-nk'));
        self::assertContains('gold-ac', SaleAdvanceVoucher::JEWELLERY_TYPES);
        self::assertContains('gold-nk', SaleAdvanceVoucher::JEWELLERY_TYPES);
    }

    public function test_store_and_filter_ac_gold_and_nk_sale_advances(): void
    {
        $ac = $this->storeAdvance('gold-ac', 'AC Customer');
        $nk = $this->storeAdvance('Shan Shan NK', 'NK Customer');
        $gold = $this->storeAdvance('gold', 'Gold Customer');

        self::assertSame('gold-ac', $ac['jewellery_type']);
        self::assertSame('gold-nk', $nk['jewellery_type']);
        self::assertSame('gold', $gold['jewellery_type']);

        $acRows = $this->controller->index(Request::create('/', 'GET', [
            'jewellery_type' => 'gold-ac',
        ]))->getData(true)['data'];
        self::assertCount(1, $acRows);
        self::assertSame($ac['id'], $acRows[0]['id']);

        $nkRows = $this->controller->index(Request::create('/', 'GET', [
            'jewellery_type' => 'gold-nk',
        ]))->getData(true)['data'];
        self::assertCount(1, $nkRows);
        self::assertSame($nk['id'], $nkRows[0]['id']);
    }

    public function test_invoice_can_only_redeem_matching_jewellery_advance(): void
    {
        $ac = $this->storeAdvance('gold-ac', 'AC Customer');
        $service = app()->make(SaleAdvanceService::class);

        $service->validateAdvanceLines('org-a', [[
            'paid_type' => 'Advance',
            'sale_advance_voucher_id' => $ac['id'],
        ]], $this->branchA, 'gold-ac');

        try {
            $service->validateAdvanceLines('org-a', [[
                'paid_type' => 'Advance',
                'sale_advance_voucher_id' => $ac['id'],
            ]], $this->branchA, 'gold');
            self::fail('Gold invoices must not redeem an AC Gold advance.');
        } catch (ValidationException $e) {
            self::assertStringContainsString('AC Gold', implode(' ', $e->errors()['payments'] ?? []));
        }
    }

    /** @return array<string, mixed> */
    private function storeAdvance(string $jewelleryType, string $customer): array
    {
        return $this->controller->store(Request::create('/', 'POST', [
            'coa_id' => '2003',
            'jewellery_type' => $jewelleryType,
            'entry_date' => '2026-12-24',
            'branch_id' => $this->branchA,
            'customer_name' => $customer,
            'phone' => '09123456789',
            'lines' => [[
                'descriptions' => 'Advance payment',
                'gold_price' => 100000,
                'method' => 'Cash',
                'receipt_amount' => 500000,
            ]],
        ]))->getData(true)['data'];
    }
}
