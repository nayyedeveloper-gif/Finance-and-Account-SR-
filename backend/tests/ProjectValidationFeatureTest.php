<?php

use App\Modules\Auth\Controllers\RoleController;
use App\Modules\Auth\Controllers\UserController;
use App\Modules\Auth\Models\Module;
use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Role;
use App\Modules\Auth\Models\Section;
use App\Modules\Auth\Models\User;
use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Controllers\GoldInventoryController;
use App\Modules\FaSr\Controllers\GoldReportController;
use App\Modules\FaSr\Controllers\JournalController;
use App\Modules\FaSr\Controllers\PurchaseVoucherController;
use App\Modules\FaSr\Controllers\SalesInvoiceController;
use App\Modules\FaSr\Models\ChartOfAccount;
use App\Modules\FaSr\Models\GoldAdjustment;
use App\Modules\FaSr\Models\GoldInventory;
use App\Modules\FaSr\Support\PurchaseModeRules;
use App\Support\OrganizationContext;
use App\Support\OrganizationValidationRules;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

final class ProjectValidationFeatureTest extends TestCase
{
    private string $orgA;

    private string $orgB;

    private Branch $branchA;

    private Branch $branchB;

    private User $actor;

    private OrganizationContext $context;

    private Module $moduleA;

    private Module $moduleB;

    private Section $sectionA;

    private Section $sectionB;

    private Permission $permission;

    private array $temporaryFiles = [];

    protected function setUp(): void
    {
        require_once __DIR__.'/../vendor/autoload.php';
        $app = require __DIR__.'/../bootstrap/app.php';
        $app->make(Kernel::class)->bootstrap();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:']);
        DB::purge('sqlite');

        (require __DIR__.'/../app/Modules/Core/Migrations/2025_01_01_000001_create_core_tables.php')->up();
        $this->orgA = (string) \Illuminate\Support\Str::uuid();
        $this->orgB = (string) \Illuminate\Support\Str::uuid();
        foreach ([[$this->orgA, 'A'], [$this->orgB, 'B']] as [$id, $code]) {
            DB::table('organizations')->insert([
                'id' => $id,
                'name' => "Organization {$code}",
                'code' => "ORG-{$code}",
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }

        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_11_30_000001_add_shop_license_fields_to_branches.php')->up();
        (require __DIR__.'/../app/Modules/Audit/Migrations/2025_01_01_000002_create_audit_logs_table.php')->up();
        foreach ([
            '2025_01_01_000003_create_auth_tables.php',
            '2025_01_01_000004_create_sections_table.php',
            '2025_01_01_000005_create_user_permissions_table.php',
            '2025_01_01_000006_create_user_modules_sections_table.php',
        ] as $migration) {
            (require __DIR__.'/../app/Modules/Auth/Migrations/'.$migration)->up();
        }
        (require __DIR__.'/../database/migrations/2026_09_21_000009_add_is_assignable_to_sections.php')->up();

        $this->branchA = Branch::create([
            'organization_id' => $this->orgA, 'name' => 'Branch A', 'code' => 'A-1', 'status' => 'active',
        ]);
        $this->branchB = Branch::create([
            'organization_id' => $this->orgB, 'name' => 'Branch B', 'code' => 'B-1', 'status' => 'active',
        ]);

        foreach ([[$this->orgA, 'fa_sr'], [$this->orgA, 'sales'], [$this->orgB, 'fa_sr'], [$this->orgB, 'sales']] as [$orgId, $name]) {
            Module::create([
                'organization_id' => $orgId,
                'name' => $name,
                'display_name' => $name,
                'is_enabled' => true,
                'is_system' => true,
            ]);
        }
        $moduleA = Module::where('organization_id', $this->orgA)->where('name', 'fa_sr')->firstOrFail();
        $moduleB = Module::where('organization_id', $this->orgB)->where('name', 'fa_sr')->firstOrFail();
        $sectionA = Section::create([
            'module_id' => $moduleA->id, 'name' => 'stock', 'display_name' => 'Stock',
            'is_system' => true, 'is_assignable' => true,
        ]);
        $sectionB = Section::create([
            'module_id' => $moduleB->id, 'name' => 'stock', 'display_name' => 'Stock',
            'is_system' => true, 'is_assignable' => true,
        ]);
        $this->permission = Permission::create([
            'module' => 'fa_sr', 'section_id' => $sectionA->id,
            'name' => 'fa_sr.test.view', 'display_name' => 'Test',
        ]);
        $this->moduleA = $moduleA;
        $this->moduleB = $moduleB;
        $this->sectionA = $sectionA;
        $this->sectionB = $sectionB;

        $this->actor = User::create([
            'organization_id' => $this->orgA,
            'branch_id' => $this->branchA->id,
            'name' => 'Tester',
            'password' => 'password',
            'status' => 'active',
        ]);

        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_07_000018_create_fa_sr_gold_inventories_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_07_000019_create_fa_sr_gold_adjustments_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_01_000007_create_fa_sr_item_masters_table.php')->up();
        Schema::table('fa_sr_gold_adjustments', function (Blueprint $table) {
            $table->uuid('inventory_id')->nullable()->index();
        });
        Schema::create('fa_sr_stock_movements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->uuid('inventory_id')->nullable()->index();
            $table->string('item_code', 120)->nullable();
            $table->string('branch', 120)->nullable();
            $table->uuid('branch_id')->nullable();
            $table->string('movement_type', 40)->nullable();
            $table->decimal('quantity', 18, 4)->default(0);
            $table->date('movement_date')->nullable();
            $table->string('reference_no', 120)->nullable();
            $table->text('notes')->nullable();
            $table->json('meta')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });
        foreach (['fa_sr_gold_inventories', 'fa_sr_gold_adjustments'] as $tableName) {
            Schema::table($tableName, function (Blueprint $table) {
                $table->softDeletes();
            });
        }

        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_01_000010_create_fa_sr_accounting_masters_tables.php')->up();
        Schema::create('fa_sr_ledger_entries', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('source_type', 30)->nullable();
            $table->uuid('source_id')->nullable();
            $table->softDeletes();
        });
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_26_000003_create_fa_sr_journal_and_advance_payment_tables.php')->up();

        $this->context = new OrganizationContext;
        $this->context->setOrganizationId($this->orgA);
        app()->instance(OrganizationContext::class, $this->context);
    }

    protected function tearDown(): void
    {
        foreach ($this->temporaryFiles as $file) {
            if (is_file($file)) {
                unlink($file);
            }
        }
        DB::disconnect('sqlite');
        restore_error_handler();
        restore_exception_handler();
        parent::tearDown();
    }

    public function test_user_and_role_assignments_reject_foreign_or_disabled_catalog_ids_and_accept_local_ids(): void
    {
        $roleA = Role::create([
            'organization_id' => $this->orgA, 'branch_id' => $this->branchA->id, 'name' => 'Local',
        ]);
        $roleB = Role::create([
            'organization_id' => $this->orgB, 'branch_id' => $this->branchB->id, 'name' => 'Foreign',
        ]);
        $roleCreated = app(RoleController::class)->store($this->userRequest([
            'branch_id' => $this->branchA->id,
            'name' => 'Created Role',
            'permission_ids' => [$this->permission->id],
        ]));
        self::assertSame(201, $roleCreated->getStatusCode());

        $validUser = $this->userRequest([
            'branch_id' => $this->branchA->id,
            'name' => 'Assigned User',
            'password' => 'password',
            'role_ids' => [$roleA->id],
            'permission_ids' => [$this->permission->id],
            'module_ids' => [$this->moduleA->id],
            'section_ids' => [$this->sectionA->id],
        ]);
        $created = app(UserController::class)->store($validUser);
        self::assertSame(201, $created->getStatusCode());
        self::assertSame(1, DB::table('user_roles')->where('user_id', $created->getData(true)['data']['id'])->count());
        $this->assertValidationError(
            fn () => app(UserController::class)->update($this->userRequest([
                'role_ids' => [$roleB->id],
            ]), $created->getData(true)['data']['id']),
            'role_ids.0'
        );
        $this->assertValidationError(
            fn () => app(UserController::class)->assignRoles($this->userRequest([
                'role_ids' => [$roleB->id],
            ]), $created->getData(true)['data']['id']),
            'role_ids.0'
        );
        self::assertSame(
            $roleA->id,
            DB::table('user_roles')->where('user_id', $created->getData(true)['data']['id'])->value('role_id')
        );

        $cases = [
            ['branch_id' => $this->branchB->id],
            ['branch_id' => $this->branchA->id, 'role_ids' => [$roleB->id]],
            ['branch_id' => $this->branchA->id, 'module_ids' => [$this->moduleB->id]],
            ['branch_id' => $this->branchA->id, 'section_ids' => [$this->sectionB->id]],
        ];
        foreach ($cases as $overrides) {
            $field = array_key_first($overrides);
            if ($field === 'branch_id' && $overrides['branch_id'] === $this->branchA->id && count($overrides) > 1) {
                $field = array_key_first(array_diff_key($overrides, ['branch_id' => true]));
            }
            $this->assertValidationError(
                fn () => app(UserController::class)->store($this->userRequest([
                    'branch_id' => $this->branchA->id,
                    'name' => 'Rejected User',
                    'password' => 'password',
                    ...$overrides,
                ])),
                in_array($field, ['role_ids', 'module_ids', 'section_ids'], true) ? "{$field}.0" : $field
            );
        }

        $roleController = app(RoleController::class);
        $this->assertValidationError(
            fn () => $roleController->store($this->userRequest([
                'branch_id' => $this->branchB->id,
                'name' => 'Rejected Role',
            ])),
            'branch_id'
        );
        $this->assertValidationError(
            fn () => $roleController->update($this->userRequest([
                'branch_id' => $this->branchB->id,
            ]), $roleA->id),
            'branch_id'
        );
        $this->moduleA->update(['is_enabled' => false]);

        $this->assertValidationError(
            fn () => $roleController->assignPermissions($this->userRequest([
                'permission_ids' => [$this->permission->id],
            ]), $roleA->id),
            'permission_ids.0'
        );
        $this->assertValidationError(
            fn () => app(UserController::class)->store($this->userRequest([
                'branch_id' => $this->branchA->id,
                'name' => 'Disabled Catalog User',
                'password' => 'password',
                'permission_ids' => [$this->permission->id],
            ])),
            'permission_ids.0'
        );
    }

    public function test_gold_inventory_create_and_import_enforce_kpy_bounds_but_keep_signed_adjustments(): void
    {
        $controller = app(GoldInventoryController::class);
        $base = ['item_code' => 'G-VALID', 'original_kyat' => 1, 'original_pe' => 15.9999, 'original_ywe' => 7.9999];

        foreach ([
            ['original_pe' => 16],
            ['original_pe' => -1],
            ['original_ywe' => 8],
            ['original_ywe' => -0.5],
            ['opening_qty' => -1],
            ['gold_price' => 10000000000000000],
        ] as $invalid) {
            $field = array_key_first($invalid);
            $this->assertValidationError(
                fn () => $controller->store($this->request([...$base, ...$invalid])),
                $field
            );
        }

        $accepted = $controller->store($this->request([
            ...$base,
            'item_code' => 'G-SIGNED',
            'adjustment_gram' => -0.25,
            'opening_qty' => 0,
        ]));
        self::assertSame(201, $accepted->getStatusCode());
        self::assertSame(-0.25, (float) GoldInventory::where('item_code', 'G-SIGNED')->value('adjustment_gram'));
        $goldId = $accepted->getData(true)['data']['id'];
        $this->assertValidationError(
            fn () => $controller->update($this->request(['original_ywe' => 8]), $goldId),
            'original_ywe'
        );
        $controller->update($this->request(['adjustment_gram' => -0.5]), $goldId);
        self::assertSame(-0.5, (float) GoldInventory::findOrFail($goldId)->adjustment_gram);

        $invalidImport = $this->uploadedWorkbook([
            ['Item Code', 'Original ပဲ', 'Original ရွေး'],
            ['G-IMPORT-BAD', 16, 8],
        ]);
        $this->assertValidationError(
            fn () => $controller->import($this->fileRequest($invalidImport)),
            'rows.2.original_pe',
            'less than 16'
        );
        self::assertSame(0, GoldInventory::where('item_code', 'G-IMPORT-BAD')->count());

        $validImport = $this->uploadedWorkbook([
            ['Item Code', 'Adjustment Gram', 'Adjustment ရွေး'],
            ['CGPC-5970', -0.58, -4.5465],
        ]);
        $response = $controller->import($this->fileRequest($validImport));
        self::assertSame(1, $response->getData(true)['data']['imported']);
        $item = GoldInventory::where('item_code', 'CGPC-5970')->firstOrFail();
        self::assertSame(-0.58, (float) $item->adjustment_gram);
        $adjustment = GoldAdjustment::where('inventory_id', $item->id)->firstOrFail();
        self::assertEqualsWithDelta(-4.5465, (float) $adjustment->finish_ywe, 0.0001);
    }

    public function test_journal_rejects_missing_and_foreign_coa_ids_and_accepts_org_account_ids(): void
    {
        $accountA = ChartOfAccount::where('organization_id', $this->orgA)->firstOrFail();
        $accountB = ChartOfAccount::create([
            'organization_id' => $this->orgB, 'dr_cr' => 'Debit', 'statement' => 'Balance Sheet',
            'account_type' => 'Test', 'account_id' => 'B-ONLY', 'account_name' => 'Other Org',
        ]);
        $controller = app(JournalController::class);

        foreach (['NO-SUCH-ACCOUNT', $accountB->account_id] as $badAccount) {
            $this->assertValidationError(
                fn () => $controller->store($this->journalRequest($badAccount)),
                'lines.0.coa_id'
            );
        }

        $response = $controller->store($this->journalRequest($accountA->account_id));
        self::assertSame(201, $response->getStatusCode());
        self::assertSame(2, DB::table('fa_sr_journal_lines')->count());
        $journalId = $response->getData(true)['data']['id'];
        $this->assertValidationError(
            fn () => $controller->update($this->journalRequest('NO-SUCH-ACCOUNT'), $journalId),
            'lines.0.coa_id'
        );

        $badImport = $this->uploadedWorkbook([
            ['Branch', 'Date', 'JR No', 'Product Code/ Reference', 'Description', 'Debit', 'Credit', 'COA ID', 'COA Name', 'CF', 'Remark'],
            ['', '2026-12-01', 'JR-IMPORT-BAD', '', 'Debit', 100, 0, 'B-ONLY', 'Other Org', '', ''],
            ['', '2026-12-01', 'JR-IMPORT-BAD', '', 'Credit', 0, 100, $accountA->account_id, 'Local', '', ''],
        ]);
        $this->assertValidationError(
            fn () => $controller->import($this->fileRequest($badImport)),
            'rows.2.lines.0.coa_id',
            'invalid'
        );
        self::assertSame(1, DB::table('fa_sr_journals')->count());

        $validImport = $this->uploadedWorkbook([
            ['Branch', 'Date', 'JR No', 'Product Code/ Reference', 'Description', 'Debit', 'Credit', 'COA ID', 'COA Name', 'CF', 'Remark'],
            ['', '2026-12-02', 'JR-IMPORT-OK', '', 'Debit', 50, 0, $accountA->account_id, 'Local', '', ''],
            ['', '2026-12-02', 'JR-IMPORT-OK', '', 'Credit', 0, 50, $accountA->account_id, 'Local', '', ''],
            ['', '2026-12-03', 'JR-IMPORT-OK-2', '', 'Debit', 25, 0, $accountA->account_id, 'Local', '', ''],
            ['', '2026-12-03', 'JR-IMPORT-OK-2', '', 'Credit', 0, 25, $accountA->account_id, 'Local', '', ''],
        ]);
        self::assertSame(2, $controller->import($this->fileRequest($validImport))->getData(true)['data']['imported']);
        self::assertSame(3, DB::table('fa_sr_journals')->count());
    }

    public function test_report_query_rejects_foreign_branch_and_accepts_valid_empty_gold_report(): void
    {
        $controller = app(GoldReportController::class);
        $this->assertValidationError(
            fn () => $controller->show($this->request(['branch_id' => $this->branchB->id], 'GET'), 3),
            'branch_id'
        );

        $response = $controller->show($this->request([], 'GET'), 3);
        self::assertSame(200, $response->getStatusCode());
        self::assertArrayHasKey('meta', $response->getData(true)['data']);

        try {
            $controller->show($this->request([], 'GET'), 4);
            self::fail('Unsupported report number was accepted');
        } catch (NotFoundHttpException) {
            self::assertTrue(true);
        }
    }

    public function test_sales_and_purchase_imports_reject_branch_names_from_other_organizations(): void
    {
        $sales = app(SalesInvoiceController::class);
        $salesFile = $this->uploadedWorkbook([
            ['INV-FOREIGN-BRANCH', '2026-12-01', 'Branch B', 'offline', 'Cash Book', 'Customer', '', '', 'ITEM-1', '', 100, 0, '', ''],
        ]);
        $this->assertValidationError(
            fn () => $sales->import($this->fileRequest($salesFile)),
            'rows.1.branch_id',
            'Branch does not exist'
        );

        $purchase = app(PurchaseVoucherController::class);
        $purchaseFile = $this->uploadedWorkbook([
            ['PV-FOREIGN-BRANCH', '2026-12-01', 'Branch B', 'Repurchase', '', 'Customer', '', 'ITEM-1', 100, 100, 100],
        ]);
        $this->assertValidationError(
            fn () => $purchase->import($this->fileRequest($purchaseFile)),
            'rows.1.branch_id',
            'Branch does not exist'
        );
    }

    public function test_imports_reject_invalid_sale_numbers_and_purchase_modes(): void
    {
        Schema::create('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('invoice_no', 60);
            $table->softDeletes();
        });
        Schema::create('fa_sr_purchase_vouchers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('voucher_no', 60);
            $table->softDeletes();
        });

        $salesFile = $this->uploadedWorkbook([
            ['INV-BAD-AMOUNT', '2026-12-01', '', 'offline', 'Cash Book', 'Customer', '', '', 'ITEM-1', '', 'not-a-number', 0, '', ''],
        ]);
        $this->assertValidationError(
            fn () => app(SalesInvoiceController::class)->import($this->fileRequest($salesFile)),
            'rows.1.sale_amount',
            'valid number'
        );

        $purchaseFile = $this->uploadedWorkbook([
            ['PV-BAD-MODE', '2026-12-01', '', 'Not A Mode', '', 'Customer', '', 'ITEM-1', 100, 100, 100],
        ]);
        $this->assertValidationError(
            fn () => app(PurchaseVoucherController::class)->import($this->fileRequest($purchaseFile)),
            'rows.1.purchase_mode',
            'invalid'
        );
        $returnWithoutInvoice = $this->uploadedWorkbook([
            ['Voucher No', 'Date', 'Branch', 'Purchase Mode', 'Purchase Type', 'Customer', 'Phone', 'Item Code', 'Total Due', 'Net Payable', 'Net Paid', 'Sale Invoice Number'],
            ['PV-RETURN-NO-INVOICE', '2026-12-01', '', 'Return', '', 'Customer', '', 'ITEM-1', 100, 100, 100, ''],
        ]);
        $this->assertValidationError(
            fn () => app(PurchaseVoucherController::class)->import($this->fileRequest($returnWithoutInvoice)),
            'rows.2.sale_invoice_number',
            'required for Return'
        );
        $this->assertValidationError(
            fn () => PurchaseModeRules::normalize(['purchase_mode' => 'Return']),
            'sale_invoice_number'
        );
    }

    public function test_soft_delete_aware_unique_helper_keeps_reusable_invoice_and_voucher_numbers(): void
    {
        Schema::create('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('invoice_no', 60);
            $table->softDeletes();
        });
        Schema::create('fa_sr_purchase_vouchers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('voucher_no', 60);
            $table->softDeletes();
        });
        DB::table('fa_sr_sales_invoices')->insert([
            'id' => (string) \Illuminate\Support\Str::uuid(),
            'organization_id' => $this->orgA,
            'invoice_no' => 'SOFT-INVOICE',
            'deleted_at' => now(),
        ]);
        DB::table('fa_sr_purchase_vouchers')->insert([
            'id' => (string) \Illuminate\Support\Str::uuid(),
            'organization_id' => $this->orgA,
            'voucher_no' => 'SOFT-VOUCHER',
            'deleted_at' => now(),
        ]);

        self::assertTrue(Validator::make(['invoice_no' => 'SOFT-INVOICE'], [
            'invoice_no' => ['required', OrganizationValidationRules::unique(
                'fa_sr_sales_invoices', 'invoice_no', $this->orgA, null, true,
            )],
        ])->passes());
        self::assertTrue(Validator::make(['voucher_no' => 'SOFT-VOUCHER'], [
            'voucher_no' => ['required', OrganizationValidationRules::unique(
                'fa_sr_purchase_vouchers', 'voucher_no', $this->orgA, null, true,
            )],
        ])->passes());
        self::assertTrue(Validator::make(['purchase_mode' => 'Repurchase'], [
            'purchase_mode' => PurchaseModeRules::mode(),
        ])->passes());
    }

    private function userRequest(array $payload): Request
    {
        return $this->request($payload)->setUserResolver(fn () => $this->actor);
    }

    private function request(array $payload, string $method = 'POST'): Request
    {
        return Request::create('/', $method, $payload);
    }

    private function fileRequest(string $path): Request
    {
        $request = Request::create('/', 'POST', [], [], [
            'file' => new UploadedFile($path, basename($path), null, null, true),
        ]);
        $request->setUserResolver(fn () => $this->actor);

        return $request;
    }

    private function uploadedWorkbook(array $rows): string
    {
        $file = tempnam(sys_get_temp_dir(), 'validation-');
        $this->temporaryFiles[] = $file;
        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();
        foreach ($rows as $rowIndex => $row) {
            foreach ($row as $columnIndex => $value) {
                $sheet->setCellValue([$columnIndex + 1, $rowIndex + 1], $value);
            }
        }
        (new Xlsx($spreadsheet))->save($file);

        return $file;
    }

    private function journalRequest(string $accountId): Request
    {
        return $this->request([
            'journal_date' => '2026-12-01',
            'lines' => [
                ['debit' => 100, 'credit' => 0, 'coa_id' => $accountId, 'coa_name' => 'Account'],
                ['debit' => 0, 'credit' => 100, 'coa_id' => $accountId, 'coa_name' => 'Account'],
            ],
        ])->setUserResolver(fn () => $this->actor);
    }

    private function assertValidationError(callable $call, string $key, ?string $reason = null): void
    {
        try {
            $call();
            self::fail("Expected validation error for {$key}");
        } catch (ValidationException $exception) {
            self::assertSame(422, $exception->status);
            self::assertArrayHasKey(
                $key,
                $exception->errors(),
                'Actual validation keys: '.implode(', ', array_keys($exception->errors())),
            );
            if ($reason !== null) {
                self::assertStringContainsString($reason, implode(' ', $exception->errors()[$key]));
            }
        }
    }
}
