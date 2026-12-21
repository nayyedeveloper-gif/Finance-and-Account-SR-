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
use App\Modules\FaSr\Controllers\DiamondInventoryController;
use App\Modules\FaSr\Controllers\DiamondReportController;
use App\Modules\FaSr\Controllers\PlatinumInventoryController;
use App\Modules\FaSr\Controllers\PlatinumReportController;
use App\Modules\FaSr\Controllers\JournalController;
use App\Modules\FaSr\Controllers\PurchaseVoucherController;
use App\Modules\FaSr\Controllers\SalesInvoiceController;
use App\Modules\FaSr\Models\ChartOfAccount;
use App\Modules\FaSr\Models\GoldAdjustment;
use App\Modules\FaSr\Models\GoldInventory;
use App\Modules\FaSr\Models\DiamondInventory;
use App\Modules\FaSr\Models\PlatinumInventory;
use App\Modules\FaSr\Models\ItemMaster;
use App\Modules\FaSr\Support\PurchaseModeRules;
use App\Support\OrganizationContext;
use App\Support\OrganizationValidationRules;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Artisan;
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
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_01_000009_create_fa_sr_diamond_inventories_table.php')->up();
        Schema::table('fa_sr_diamond_inventories', function (Blueprint $table) {
            $table->decimal('transfer_in_qty', 18, 4)->nullable();
            $table->decimal('transfer_out_qty', 18, 4)->nullable();
            $table->uuid('branch_id')->nullable();
            $table->string('stock_branch', 120)->nullable();
            $table->uuid('stock_branch_id')->nullable();
            $table->softDeletes();
        });
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_05_000016_create_fa_sr_platinum_inventories_table.php')->up();
        Schema::table('fa_sr_platinum_inventories', function (Blueprint $table) {
            $table->softDeletes();
        });
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_01_000004_create_fa_sr_diamond_adjustments_table.php')->up();
        Schema::table('fa_sr_diamond_adjustments', function (Blueprint $table) {
            $table->uuid('inventory_id')->nullable()->index();
            $table->softDeletes();
        });
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_05_000017_create_fa_sr_platinum_adjustments_table.php')->up();
        Schema::table('fa_sr_platinum_adjustments', function (Blueprint $table) {
            $table->uuid('inventory_id')->nullable()->index();
            $table->softDeletes();
        });
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_07_000018_create_fa_sr_gold_inventories_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_30_000001_add_master_data_foreign_keys_to_inventory_tables.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_07_000019_create_fa_sr_gold_adjustments_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_01_000007_create_fa_sr_item_masters_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_01_000008_add_prices_to_fa_sr_item_masters_table.php')->up();
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_01_000006_create_fa_sr_gia_prices_tables.php')->up();
        Schema::table('fa_sr_gia_prices', function (Blueprint $table) {
            $table->softDeletes();
        });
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
            ['Item Code', 'Item Category', 'Density', 'Density Prefix', 'Adjustment Gram', 'Adjustment ရွေး'],
            ['CGPC-5970', 'လက်စွပ်', '၁၅ ပဲရည်', '99', -0.58, -4.5465],
        ]);
        $response = $controller->import($this->fileRequest($validImport));
        self::assertSame(1, $response->getData(true)['data']['imported']);
        $item = GoldInventory::where('item_code', 'CGPC-5970')->firstOrFail();
        self::assertSame(-0.58, (float) $item->adjustment_gram);
        self::assertSame('15', (string) $item->density_prefix);
        $itemMaster = ItemMaster::where('item_code', 'CGPC-5970')->firstOrFail();
        self::assertSame('လက်စွပ်', $itemMaster->item_category);
        self::assertSame('၁၅ ပဲရည်', $itemMaster->density);
        $adjustment = GoldAdjustment::where('inventory_id', $item->id)->firstOrFail();
        self::assertEqualsWithDelta(-4.5465, (float) $adjustment->finish_ywe, 0.0001);
    }

    public function test_inventory_manual_writes_canonicalize_catalog_values_and_reject_unknown_names(): void
    {
        $category = $this->insertCatalog('fa_sr_item_categories', 'Gold Ring');
        $density = $this->insertCatalog('fa_sr_densities', '15 Pe', '15');
        $itemType = $this->insertCatalog('fa_sr_item_types', 'Canonical Type');
        $productionType = $this->insertCatalog('fa_sr_production_types', 'Canonical Production');
        $smith = $this->insertCatalog('fa_sr_smith_names', 'Canonical Smith');
        $whiteColour = DB::table('fa_sr_color_types')->where('organization_id', $this->orgA)->where('name', 'All White')->first();
        $goldColour = DB::table('fa_sr_color_types')->where('organization_id', $this->orgA)->where('name', 'All Gold')->first();

        $diamond = app(DiamondInventoryController::class)->store($this->request([
            'item_code' => 'D-CANON',
            'item_category' => '  Gold   Ring ',
            'density' => ' 15   Pe ',
            'density_prefix' => '999',
            'item_type' => 'Canonical Type',
            'production_type' => 'Canonical Production',
            'smith_name' => 'Canonical Smith',
        ]));
        self::assertSame(201, $diamond->getStatusCode());
        $diamondRow = DiamondInventory::where('item_code', 'D-CANON')->firstOrFail();
        self::assertSame('Gold Ring', $diamondRow->item_category);
        self::assertSame($category->id, $diamondRow->item_category_id);
        self::assertSame('15 Pe', $diamondRow->density);
        self::assertSame($density->id, $diamondRow->density_id);
        self::assertSame('15', $diamondRow->density_prefix);
        self::assertSame($itemType->id, $diamondRow->item_type_id);
        self::assertSame($productionType->id, $diamondRow->production_type_id);
        self::assertSame($smith->id, $diamondRow->smith_id);

        $platinum = app(PlatinumInventoryController::class)->store($this->request([
            'item_code' => 'P-CANON',
            'item_category' => 'Gold Ring',
            'density' => '15 Pe',
            'density_prefix' => 'bad-prefix',
            'item_type' => 'Canonical Type',
            'production_type' => 'Canonical Production',
            'smith_name' => 'Canonical Smith',
            'colour_type' => 'All White',
        ]));
        self::assertSame(201, $platinum->getStatusCode());
        $platinumRow = PlatinumInventory::where('item_code', 'P-CANON')->firstOrFail();
        self::assertSame($category->id, $platinumRow->item_category_id);
        self::assertSame($density->id, $platinumRow->density_id);
        self::assertSame($itemType->id, $platinumRow->item_type_id);
        self::assertSame($productionType->id, $platinumRow->production_type_id);
        self::assertSame($smith->id, $platinumRow->smith_id);
        self::assertSame($whiteColour->id, $platinumRow->colour_type_id);
        self::assertSame('15', (string) $platinumRow->density_prefix);
        self::assertSame('All White', $platinumRow->colour_type);

        $gold = app(GoldInventoryController::class)->store($this->request([
            'item_code' => 'G-CANON',
            'item_category' => 'Gold Ring',
            'density' => '15 Pe',
            'density_prefix' => 'bad-prefix',
            'item_type' => 'Canonical Type',
            'production_type' => 'Canonical Production',
            'smith_name' => 'Canonical Smith',
            'colour_type' => 'All Gold',
        ]));
        self::assertSame(201, $gold->getStatusCode());
        $goldRow = GoldInventory::where('item_code', 'G-CANON')->firstOrFail();
        self::assertSame('15', (string) $goldRow->density_prefix);
        self::assertSame($category->id, $goldRow->item_category_id);
        self::assertSame($density->id, $goldRow->density_id);
        self::assertSame($itemType->id, $goldRow->item_type_id);
        self::assertSame($productionType->id, $goldRow->production_type_id);
        self::assertSame($smith->id, $goldRow->smith_id);
        self::assertSame($goldColour->id, $goldRow->colour_type_id);

        $updatedCategory = $this->insertCatalog('fa_sr_item_categories', 'Updated Gold Ring');
        $updateResponse = app(DiamondInventoryController::class)->update($this->request([
            'item_code' => 'D-CANON',
            'item_category' => 'Updated Gold Ring',
        ]), (string) $diamondRow->id);
        self::assertSame(200, $updateResponse->getStatusCode());
        self::assertSame($updatedCategory->id, $diamondRow->fresh()->item_category_id);

        foreach ([
            app(DiamondInventoryController::class),
            app(PlatinumInventoryController::class),
            app(GoldInventoryController::class),
        ] as $index => $controller) {
            $this->assertValidationError(
                fn () => $controller->store($this->request([
                    'item_code' => 'UNKNOWN-'.$index,
                    'item_category' => 'Not In Master Data',
                ])),
                'item_category',
                'Master Data'
            );
        }
    }

    public function test_diamond_import_preflight_map_and_create_is_explicit_and_atomic(): void
    {
        $mappedCategory = $this->insertCatalog('fa_sr_item_categories', 'Mapped Category');
        $this->insertCatalog('fa_sr_densities', 'Known Density', '15');
        $workbook = $this->diamondWorkbook('Alias Category', 'New Density');
        $controller = app(DiamondInventoryController::class);

        $preflight = $controller->preflightImport($this->fileRequest($workbook));
        self::assertSame(200, $preflight->getStatusCode());
        $unknowns = $preflight->getData(true)['data']['unknown_values'];
        self::assertSame(
            ['item_category', 'density'],
            array_column($unknowns, 'field'),
        );
        self::assertSame([2], $unknowns[0]['rows']);
        self::assertSame(0, DiamondInventory::where('item_code', 'D-IMPORT-CANON')->count());
        self::assertSame(0, ItemMaster::where('item_code', 'D-IMPORT-CANON')->count());
        self::assertSame(0, DB::table('fa_sr_densities')->where('name', 'New Density')->count());

        $this->assertValidationError(
            fn () => $controller->import($this->fileRequest($workbook)),
            'rows.2.item_category',
            'Master Data'
        );
        self::assertSame(0, DiamondInventory::where('item_code', 'D-IMPORT-CANON')->count());

        $this->assertValidationError(
            fn () => $controller->import($this->fileRequest($workbook, [
                'resolutions' => json_encode([
                    ['field' => 'item_category', 'raw_value' => 'Alias Category', 'action' => 'create', 'name' => 'Rollback Category'],
                    ['field' => 'density', 'raw_value' => 'New Density', 'action' => 'create', 'name' => 'New Density'],
                ]),
            ])),
            'rows.2.density',
            'Master Data'
        );
        self::assertSame(0, DB::table('fa_sr_item_categories')->where('name', 'Rollback Category')->count());
        self::assertSame(0, DiamondInventory::where('item_code', 'D-IMPORT-CANON')->count());

        $response = $controller->import($this->fileRequest($workbook, [
            'resolutions' => json_encode([
                ['field' => 'item_category', 'raw_value' => 'Alias Category', 'action' => 'map', 'master_id' => $mappedCategory->id],
                ['field' => 'density', 'raw_value' => 'New Density', 'action' => 'create', 'name' => 'New Density', 'prefix' => '14'],
            ]),
        ]));
        self::assertSame(1, $response->getData(true)['data']['imported']);
        $inventory = DiamondInventory::where('item_code', 'D-IMPORT-CANON')->firstOrFail();
        self::assertSame('Mapped Category', $inventory->item_category);
        self::assertSame($mappedCategory->id, $inventory->item_category_id);
        self::assertSame('New Density', $inventory->density);
        self::assertSame(
            DB::table('fa_sr_densities')->where('organization_id', $this->orgA)->where('name', 'New Density')->value('id'),
            $inventory->density_id,
        );
        self::assertSame('14', $inventory->density_prefix);
        $itemMaster = ItemMaster::where('item_code', 'D-IMPORT-CANON')->firstOrFail();
        self::assertSame('Mapped Category', $itemMaster->item_category);
        self::assertSame('New Density', $itemMaster->density);
        self::assertSame('14', $itemMaster->density_prefix);
    }

    public function test_platinum_and_gold_imports_reject_unresolved_catalog_values_and_accept_resolutions(): void
    {
        $mappedCategory = $this->insertCatalog('fa_sr_item_categories', 'Mapped Import Category');
        $knownDensity = $this->insertCatalog('fa_sr_densities', 'Known Density', '15');

        $platinumFile = $this->platinumWorkbook('Alias Platinum Category', 'New Platinum Density');
        $platinumController = app(PlatinumInventoryController::class);
        $preflight = $platinumController->preflightImport($this->fileRequest($platinumFile));
        $unknowns = $preflight->getData(true)['data']['unknown_values'];
        self::assertSame(['item_category', 'density'], array_column($unknowns, 'field'));
        self::assertSame([2], $unknowns[0]['rows']);
        $this->assertValidationError(
            fn () => $platinumController->import($this->fileRequest($platinumFile)),
            'rows.2.item_category',
            'Master Data'
        );
        $platinumResponse = $platinumController->import($this->fileRequest($platinumFile, [
            'resolutions' => json_encode([
                ['field' => 'item_category', 'raw_value' => 'Alias Platinum Category', 'action' => 'map', 'master_id' => $mappedCategory->id],
                ['field' => 'density', 'raw_value' => 'New Platinum Density', 'action' => 'create', 'name' => 'New Platinum Density', 'prefix' => '15'],
            ]),
        ]));
        self::assertSame(1, $platinumResponse->getData(true)['data']['imported']);
        $platinumItem = PlatinumInventory::where('item_code', 'P-IMPORT-CANON')->firstOrFail();
        self::assertSame('Mapped Import Category', $platinumItem->item_category);
        self::assertSame($mappedCategory->id, $platinumItem->item_category_id);
        self::assertSame('New Platinum Density', $platinumItem->density);
        self::assertSame(
            DB::table('fa_sr_densities')->where('organization_id', $this->orgA)->where('name', 'New Platinum Density')->value('id'),
            $platinumItem->density_id,
        );
        self::assertSame('15', $platinumItem->density_prefix);
        self::assertSame('Mapped Import Category', ItemMaster::where('item_code', 'P-IMPORT-CANON')->value('item_category'));

        $goldFile = $this->goldWorkbook('New Gold Category', 'Known Density');
        $goldController = app(GoldInventoryController::class);
        $goldPreflight = $goldController->preflightImport($this->fileRequest($goldFile));
        self::assertSame(['item_category'], array_column($goldPreflight->getData(true)['data']['unknown_values'], 'field'));
        $this->assertValidationError(
            fn () => $goldController->import($this->fileRequest($goldFile)),
            'rows.2.item_category',
            'Master Data'
        );
        $goldResponse = $goldController->import($this->fileRequest($goldFile, [
            'resolutions' => json_encode([
                ['field' => 'item_category', 'raw_value' => 'New Gold Category', 'action' => 'create', 'name' => 'New Gold Category'],
            ]),
        ]));
        self::assertSame(1, $goldResponse->getData(true)['data']['imported']);
        $goldItem = GoldInventory::where('item_code', 'G-IMPORT-CANON')->firstOrFail();
        self::assertSame('New Gold Category', $goldItem->item_category);
        self::assertNotNull($goldItem->item_category_id);
        self::assertSame($knownDensity->id, $goldItem->density_id);
        self::assertSame('15', $goldItem->density_prefix);
        self::assertSame('New Gold Category', ItemMaster::where('item_code', 'G-IMPORT-CANON')->value('item_category'));
    }

    public function test_master_id_backfill_is_idempotent_and_reports_unmatched_values(): void
    {
        $category = $this->insertCatalog('fa_sr_item_categories', 'Backfill Category');
        $matched = DiamondInventory::create([
            'organization_id' => $this->orgA,
            'item_code' => 'BACKFILL-MATCHED',
            'item_category' => '  Backfill   Category ',
        ]);
        $unmatched = DiamondInventory::create([
            'organization_id' => $this->orgA,
            'item_code' => 'BACKFILL-UNMATCHED',
            'item_category' => 'Legacy Only Category',
        ]);
        $foreignOrg = DiamondInventory::create([
            'organization_id' => $this->orgB,
            'item_code' => 'BACKFILL-FOREIGN-ORG',
            'item_category' => 'Backfill Category',
        ]);

        self::assertNull($matched->item_category_id);
        self::assertNull($unmatched->item_category_id);

        self::assertSame(0, Artisan::call('fa-sr:backfill-inventory-master-ids', [
            '--organization' => $this->orgA,
        ]));
        $firstOutput = Artisan::output();
        self::assertStringContainsString('Diamond item_category ('.$this->orgA.'): matched=1 still-unmatched=1', $firstOutput);
        self::assertSame($category->id, $matched->fresh()->item_category_id);
        self::assertNull($unmatched->fresh()->item_category_id);
        self::assertNull($foreignOrg->fresh()->item_category_id);

        self::assertSame(0, Artisan::call('fa-sr:backfill-inventory-master-ids', [
            '--organization' => $this->orgA,
        ]));
        self::assertStringContainsString('Diamond item_category ('.$this->orgA.'): matched=1 still-unmatched=1 empty=0 updated=0', Artisan::output());
    }

    public function test_reports_use_only_ordered_master_categories_and_exclude_legacy_categories(): void
    {
        Schema::table('fa_sr_item_categories', function (Blueprint $table) {
            $table->unsignedInteger('sort_order')->default(0);
        });
        $masterLater = $this->insertCatalog('fa_sr_item_categories', 'Master Later', null, $this->orgA, 20);
        $masterEarlier = $this->insertCatalog('fa_sr_item_categories', 'Master Earlier', null, $this->orgA, 10);
        $masterDensity = $this->insertCatalog('fa_sr_densities', 'Master Density', '15');

        $diamondRows = collect([
            new DiamondInventory([
                'id' => 'diamond-later', 'item_category_id' => $masterLater->id,
                'item_category' => 'Master Later', 'item_group' => 'Diamond',
                'opening_qty' => 1, 'original_price' => 10,
            ]),
            new DiamondInventory([
                'id' => 'diamond-earlier', 'item_category_id' => $masterEarlier->id,
                'item_category' => 'Master Earlier', 'item_group' => 'Diamond',
                'opening_qty' => 1, 'original_price' => 10,
            ]),
            new DiamondInventory([
                'id' => 'diamond-null-fk-known-name',
                'item_category' => '  Master   Earlier ',
                'item_group' => 'Diamond',
                'opening_qty' => 1,
                'original_price' => 10,
            ]),
            new DiamondInventory([
                'id' => 'diamond-nonnull-stale-link',
                'item_category_id' => 'not-an-active-category-id',
                'item_category' => 'Master Earlier',
                'item_group' => 'Diamond',
                'opening_qty' => 1,
                'original_price' => 10,
            ]),
            new DiamondInventory([
                'id' => 'diamond-legacy', 'item_category' => 'Legacy Diamond', 'item_group' => 'Diamond',
                'opening_qty' => 1, 'original_price' => 10,
            ]),
        ]);
        $diamond = $this->invokePrivate(app(DiamondReportController::class), 'buildBalance', [
            'rows' => $diamondRows, 'movements' => collect(), 'date' => now()->toDateString(),
        ]);
        self::assertSame(['Master Earlier', 'Master Later'], array_column($diamond['rows'], 'category'));
        self::assertSame(3.0, $diamond['grand_total']['total']['qty']);
        self::assertSame(2.0, $diamond['rows'][0]['total']['qty']);

        $platinumRows = collect([
            new PlatinumInventory([
                'id' => 'platinum-later', 'item_category_id' => $masterLater->id,
                'item_category' => 'Master Later',
                'opening_qty' => 1, 'original_gram' => 2,
            ]),
            new PlatinumInventory([
                'id' => 'platinum-earlier', 'item_category_id' => $masterEarlier->id,
                'item_category' => 'Master Earlier',
                'opening_qty' => 1, 'original_gram' => 2,
            ]),
            new PlatinumInventory([
                'id' => 'platinum-legacy', 'item_category' => 'Legacy Platinum',
                'opening_qty' => 1, 'original_gram' => 2,
            ]),
        ]);
        $platinum = $this->invokePrivate(app(PlatinumReportController::class), 'buildBalance', [
            'rows' => $platinumRows, 'movements' => collect(), 'date' => now()->toDateString(), 'gram_price' => 1,
        ]);
        self::assertSame(['Master Earlier', 'Master Later'], array_column($platinum['rows'], 'category'));
        self::assertSame(2.0, $platinum['grand_total']['platinum']['qty']);

        $goldRows = collect([
            new GoldInventory([
                'id' => 'gold-later', 'item_category_id' => $masterLater->id, 'item_category' => 'Master Later',
                'density_id' => $masterDensity->id, 'density' => 'Master Density',
                'opening_qty' => 1, 'original_kyat' => 0, 'original_pe' => 1, 'original_ywe' => 0,
            ]),
            new GoldInventory([
                'id' => 'gold-earlier', 'item_category_id' => $masterEarlier->id, 'item_category' => 'Master Earlier',
                'density_id' => $masterDensity->id, 'density' => 'Master Density',
                'opening_qty' => 1, 'original_kyat' => 0, 'original_pe' => 1, 'original_ywe' => 0,
            ]),
            new GoldInventory([
                'id' => 'gold-legacy', 'item_category' => 'ဖိချူး', 'density' => 'Unknown Alloy',
                'density_prefix' => '14', 'opening_qty' => 1, 'original_kyat' => 0,
                'original_pe' => 1, 'original_ywe' => 0,
            ]),
            new GoldInventory([
                'id' => 'gold-legacy-density', 'item_category_id' => $masterEarlier->id,
                'item_category' => 'Master Earlier', 'density' => 'Unknown Alloy',
                'density_prefix' => '14', 'opening_qty' => 1, 'original_kyat' => 0,
                'original_pe' => 1, 'original_ywe' => 0,
            ]),
        ]);
        $gold = $this->invokePrivate(app(GoldReportController::class), 'buildBalance', [
            'rows' => $goldRows, 'movements' => collect(), 'date' => now()->toDateString(), 'org' => $this->orgA,
        ]);
        self::assertSame(['Master Earlier', 'Master Later'], array_column($gold['rows'], 'category'));
        $legacyDensityColumn = end($gold['density_columns']);
        self::assertTrue($legacyDensityColumn['unmapped']);
        self::assertSame(3.0, $gold['grand_total']['total']['qty']);
        self::assertSame(1.0, $gold['grand_total']['groups']['__legacy_unmapped_density__']['qty']);
    }

    public function test_fk_backed_reports_follow_master_renames_without_mutating_financial_snapshots(): void
    {
        if (! Schema::hasColumn('fa_sr_item_categories', 'sort_order')) {
            Schema::table('fa_sr_item_categories', function (Blueprint $table) {
                $table->unsignedInteger('sort_order')->default(0);
            });
        }
        $category = $this->insertCatalog('fa_sr_item_categories', 'Snapshot Category');
        $density = $this->insertCatalog('fa_sr_densities', 'Snapshot Density', '15');
        $smith = $this->insertCatalog('fa_sr_smith_names', 'Snapshot Smith');
        $date = now()->toDateString();

        $diamondRows = collect([
            new DiamondInventory([
                'id' => 'rename-diamond',
                'item_category_id' => $category->id,
                'item_category' => 'Snapshot Category',
                'smith_id' => $smith->id,
                'smith_name' => 'Snapshot Smith',
                'item_group' => 'Diamond',
                'opening_qty' => 1,
                'original_price' => 10,
            ]),
        ]);
        $platinumRows = collect([
            new PlatinumInventory([
                'id' => 'rename-platinum',
                'item_category_id' => $category->id,
                'item_category' => 'Snapshot Category',
                'opening_qty' => 1,
                'original_gram' => 2,
            ]),
        ]);
        $goldRows = collect([
            new GoldInventory([
                'id' => 'rename-gold',
                'item_category_id' => $category->id,
                'item_category' => 'Snapshot Category',
                'density_id' => $density->id,
                'density' => 'Snapshot Density',
                'density_prefix' => '15',
                'opening_qty' => 1,
                'original_kyat' => 0,
                'original_pe' => 1,
                'original_ywe' => 0,
            ]),
        ]);

        Schema::create('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->string('invoice_no', 60);
            $table->string('item_code', 120);
            $table->string('item_category', 120)->nullable();
            $table->string('density', 120)->nullable();
            $table->text('descriptions')->nullable();
        });
        Schema::table('fa_sr_ledger_entries', function (Blueprint $table) {
            $table->string('product_code_ref', 160)->nullable();
            $table->text('remark')->nullable();
        });
        $invoiceId = (string) \Illuminate\Support\Str::uuid();
        DB::table('fa_sr_sales_invoices')->insert([
            'id' => $invoiceId,
            'organization_id' => $this->orgA,
            'invoice_no' => 'SNAPSHOT-1',
            'item_code' => 'SNAPSHOT-ITEM',
            'item_category' => 'Snapshot Category',
            'density' => 'Snapshot Density',
            'descriptions' => 'Snapshot Smith',
        ]);
        $ledgerId = (string) \Illuminate\Support\Str::uuid();
        DB::table('fa_sr_ledger_entries')->insert([
            'id' => $ledgerId,
            'organization_id' => $this->orgA,
            'source_type' => 'sale_invoice',
            'source_id' => $invoiceId,
            'product_code_ref' => 'SNAPSHOT-ITEM',
            'remark' => 'Snapshot Category | Snapshot Density | Snapshot Smith',
        ]);

        DB::table('fa_sr_item_categories')->where('id', $category->id)->update(['name' => 'Renamed Category']);
        DB::table('fa_sr_densities')->where('id', $density->id)->update(['name' => 'Renamed Density']);
        DB::table('fa_sr_smith_names')->where('id', $smith->id)->update(['name' => 'Renamed Smith']);

        $diamond = $this->invokePrivate(app(DiamondReportController::class), 'buildBalance', [
            'rows' => $diamondRows, 'movements' => collect(), 'date' => $date,
        ]);
        self::assertSame(['Renamed Category'], array_column($diamond['rows'], 'category'));

        $platinum = $this->invokePrivate(app(PlatinumReportController::class), 'buildBalance', [
            'rows' => $platinumRows, 'movements' => collect(), 'date' => $date, 'gram_price' => 1,
        ]);
        self::assertSame(['Renamed Category'], array_column($platinum['rows'], 'category'));

        $gold = $this->invokePrivate(app(GoldReportController::class), 'buildBalance', [
            'rows' => $goldRows, 'movements' => collect(), 'date' => $date, 'org' => $this->orgA,
        ]);
        self::assertSame(['Renamed Category'], array_column($gold['rows'], 'category'));
        $densityColumn = collect($gold['density_columns'])->firstWhere('key', 'density:'.$density->id);
        self::assertSame('Renamed Density', $densityColumn['label']);

        $resolvedSmith = app(App\Modules\FaSr\Support\InventoryMasterData::class)->resolveActiveRow(
            $this->orgA,
            'diamond',
            'smith_name',
            $smith->id,
            'Snapshot Smith',
        );
        self::assertSame('Renamed Smith', $resolvedSmith?->name);

        self::assertSame('Snapshot Category', DB::table('fa_sr_sales_invoices')->where('id', $invoiceId)->value('item_category'));
        self::assertSame('Snapshot Density', DB::table('fa_sr_sales_invoices')->where('id', $invoiceId)->value('density'));
        self::assertSame(
            'Snapshot Category | Snapshot Density | Snapshot Smith',
            DB::table('fa_sr_ledger_entries')->where('id', $ledgerId)->value('remark'),
        );
        self::assertFalse(Schema::hasColumn('fa_sr_sales_invoices', 'item_category_id'));
        self::assertFalse(Schema::hasColumn('fa_sr_ledger_entries', 'item_category_id'));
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

    private function fileRequest(string $path, array $fields = []): Request
    {
        $request = Request::create('/', 'POST', $fields, [], [
            'file' => new UploadedFile($path, basename($path), null, null, true),
        ]);
        $request->setUserResolver(fn () => $this->actor);

        return $request;
    }

    private function insertCatalog(
        string $table,
        string $name,
        ?string $prefix = null,
        ?string $organizationId = null,
        ?int $sortOrder = null,
    ): object {
        $id = (string) \Illuminate\Support\Str::uuid();
        $now = now();
        $row = [
            'id' => $id,
            'organization_id' => $organizationId ?? $this->orgA,
            'name' => $name,
            'created_at' => $now,
            'updated_at' => $now,
        ];
        if ($prefix !== null && Schema::hasColumn($table, 'prefix')) {
            $row['prefix'] = $prefix;
        }
        if ($sortOrder !== null && Schema::hasColumn($table, 'sort_order')) {
            $row['sort_order'] = $sortOrder;
        }
        DB::table($table)->insert($row);

        return DB::table($table)->where('id', $id)->first();
    }

    private function diamondWorkbook(string $category, string $density): string
    {
        return $this->uploadedWorkbook([
            [
                'Register Date', 'Goldsmith Date', 'Item Code', 'Item Group', 'Item Type',
                'Item Category', 'Item Name', 'Density', 'Density Prefix', 'Production Type',
                'Smith Name', 'Every long string/ring', 'Diamond Qty', 'Gem Qty',
                'Diamond Carat', 'Gem Carat', 'Total Gram', 'Original Price', 'Adjustment',
                'Internal Purchase', 'Stock Branch', 'Opening Qty', 'Purchase Qty',
                'Out Of Date', 'Out Qty', 'Out Type',
            ],
            [
                '2026-12-01', '', 'D-IMPORT-CANON', 'Diamond', 'Jewellery', $category,
                'Item', $density, 'not-canonical', 'Internal - New', 'U Tun Tun Win', '',
                0, 0, 0, 0, 1.25, 100, null, 'Branch A', 'Branch A', 1, 0, '', 0, '',
            ],
        ]);
    }

    private function platinumWorkbook(string $category, string $density): string
    {
        return $this->uploadedWorkbook([
            [
                'Register Date', 'Goldsmith Date', 'Item Code', 'Item Group', 'Item Type',
                'Item Category', 'Item Name', 'Density', 'Density Prefix', 'Production Type',
                'Smith Name', 'Colour Type', 'Every long string/ring', 'Original Gram',
                'Adjustment Gram', '1 Gram Price', 'Purchase Amount', 'Internal Purchase',
                'Stock Branch', 'Opening Qty', 'Purchase Qty', 'Out Of Date', 'Out Qty',
                'Out Type', 'Closing Qty', 'Closing Gram',
            ],
            [
                '2026-12-01', '', 'P-IMPORT-CANON', 'Platinum', 'Jewellery', $category,
                'Platinum Item', $density, 'wrong', 'Internal - New', 'U Tun Tun Win',
                'All White', '', 5.5, 0, 3500, 0, 'Branch A', 'Branch A', 1, 0, '', 0, '', 1, 5.5,
            ],
        ]);
    }

    private function goldWorkbook(string $category, string $density): string
    {
        return $this->uploadedWorkbook([
            [
                'Register Date', 'Goldsmith Date', 'Item Code', 'Item Group', 'Item Type',
                'Item Category', 'Item Name', 'Density', 'Density Prefix', 'Production Type',
                'Smith Name', 'Colour Type', 'Every long string/ring', 'Original ကျပ်',
                'Original ပဲ', 'Original ရွေး', 'Adjustment Gram', 'Internal Purchase',
                'Stock Branch', 'Opening Qty', 'Purchase Qty', 'Out Of Date', 'Out Qty', 'Out Type',
            ],
            [
                '2026-12-01', '', 'G-IMPORT-CANON', 'Gold', 'Jewellery', $category,
                'Gold Item', $density, 'wrong', 'Internal - New', 'U Tun Tun Win',
                'All Gold', '', 0, 1, 0, 0, 'Branch A', 'Branch A', 1, 0, '', 0, '',
            ],
        ]);
    }

    private function invokePrivate(object $target, string $method, array $arguments): mixed
    {
        $reflection = new \ReflectionMethod($target, $method);
        $reflection->setAccessible(true);

        return $reflection->invokeArgs($target, [$arguments]);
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
