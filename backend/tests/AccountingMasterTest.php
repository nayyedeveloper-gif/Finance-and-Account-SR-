<?php

use App\Modules\FaSr\Controllers\AccountingMasterController;
use App\Modules\FaSr\Models\BankAccount;
use App\Modules\FaSr\Models\ChartOfAccount;
use App\Support\OrganizationContext;
use Illuminate\Contracts\Console\Kernel;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Http\Request;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Validation\ValidationException;
use PhpOffice\PhpSpreadsheet\Cell\DataType;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

final class AccountingMasterTest extends TestCase
{
    private AccountingMasterController $controller;

    private array $files = [];

    protected function setUp(): void
    {
        require_once __DIR__.'/../vendor/autoload.php';
        $app = require __DIR__.'/../bootstrap/app.php';
        $app->make(Kernel::class)->bootstrap();
        config(['database.default' => 'sqlite', 'database.connections.sqlite.database' => ':memory:']);
        DB::purge('sqlite');
        Schema::create('organizations', function (Blueprint $table) {
            $table->string('id')->primary();
        });
        DB::table('organizations')->insert([['id' => 'org-a'], ['id' => 'org-b']]);
        (require __DIR__.'/../app/Modules/FaSr/Migrations/2026_12_01_000010_create_fa_sr_accounting_masters_tables.php')->up();
        $context = new OrganizationContext;
        $context->setOrganizationId('org-a');
        $this->controller = new AccountingMasterController($context);
    }

    protected function tearDown(): void
    {
        foreach ($this->files as $file) {
            if (is_file($file)) {
                unlink($file);
            }
        }
        DB::disconnect('sqlite');
        restore_error_handler();
        restore_exception_handler();
        parent::tearDown();
    }

    public function test_workbook_records_are_seeded_in_order_for_each_organization(): void
    {
        $source = json_decode(file_get_contents(__DIR__.'/../app/Modules/FaSr/Data/accounting-masters.json'), true);
        foreach (['org-a', 'org-b'] as $org) {
            self::assertSame(399, ChartOfAccount::where('organization_id', $org)->count());
            self::assertSame(354, BankAccount::where('organization_id', $org)->count());
            foreach (['chart-of-accounts' => ChartOfAccount::class, 'bank-accounts' => BankAccount::class] as $kind => $model) {
                $fields = array_keys($source[$kind][0]);
                self::assertSame($source[$kind], $model::where('organization_id', $org)->orderBy('sort_order')->get($fields)->toArray());
            }
        }
    }

    public function test_chart_of_accounts_supports_crud_search_and_unique_account_ids(): void
    {
        $payload = ['dr_cr' => 'Debit', 'statement' => 'Balance Sheet', 'account_type' => 'Cash',
            'account_id' => 'TEST-01', 'account_name' => 'Test Account', 'cash_flow' => null, 'remark' => 'Test'];
        $created = $this->controller->store(Request::create('/', 'POST', $payload), 'chart-of-accounts');
        self::assertSame(201, $created->getStatusCode());
        $id = $created->getData(true)['data']['id'];
        $updated = $this->controller->update(Request::create('/', 'PUT', [...$payload, 'account_name' => 'Updated Account']), 'chart-of-accounts', $id);
        self::assertSame('Updated Account', $updated->getData(true)['data']['account_name']);
        $found = $this->controller->index(Request::create('/', 'GET', ['search' => 'Updated Account']), 'chart-of-accounts')->getData(true)['data'];
        self::assertCount(1, $found);
        $byDrCr = $this->controller->index(Request::create('/', 'GET', ['dr_cr' => 'Debit', 'search' => 'Updated Account']), 'chart-of-accounts')->getData(true)['data'];
        self::assertCount(1, $byDrCr);
        $byStatement = $this->controller->index(Request::create('/', 'GET', ['statement' => 'Balance Sheet', 'account_type' => 'Cash', 'search' => 'Updated Account']), 'chart-of-accounts')->getData(true)['data'];
        self::assertCount(1, $byStatement);
        $missed = $this->controller->index(Request::create('/', 'GET', ['dr_cr' => 'Credit', 'search' => 'Updated Account']), 'chart-of-accounts')->getData(true)['data'];
        self::assertCount(0, $missed);
        try {
            $this->controller->store(Request::create('/', 'POST', $payload), 'chart-of-accounts');
            self::fail('Duplicate account ID accepted');
        } catch (ValidationException $exception) {
            self::assertArrayHasKey('account_id', $exception->errors());
        }
        $this->controller->destroy('chart-of-accounts', $id);
        self::assertNull(ChartOfAccount::find($id));
    }

    public function test_bank_account_numbers_remain_text_and_other_organizations_are_inaccessible(): void
    {
        $payload = ['bank_code' => 'TEST-01', 'bank_name' => 'Test Bank', 'holder_name' => 'Test Holder', 'account_no' => '001234567890123456789'];
        $response = $this->controller->store(Request::create('/', 'POST', $payload), 'bank-accounts');
        $row = $response->getData(true)['data'];
        self::assertSame($payload['account_no'], $row['account_no']);
        $updated = $this->controller->update(Request::create('/', 'PUT', [...$payload, 'account_no' => '000123']), 'bank-accounts', $row['id']);
        self::assertSame('000123', $updated->getData(true)['data']['account_no']);
        $foreign = BankAccount::where('organization_id', 'org-b')->firstOrFail();
        try {
            $this->controller->destroy('bank-accounts', $foreign->id);
            self::fail('Foreign organization record was deleted');
        } catch (ModelNotFoundException $exception) {
            self::assertTrue($foreign->fresh()->exists);
        }
        $this->controller->destroy('bank-accounts', $row['id']);
        self::assertNull(BankAccount::find($row['id']));
        self::assertCount(354, $this->controller->index(Request::create('/'), 'bank-accounts')->getData(true)['data']);
        $sampleName = BankAccount::where('organization_id', 'org-a')->value('bank_name');
        self::assertNotEmpty($sampleName);
        $filtered = $this->controller->index(Request::create('/', 'GET', ['bank_name' => $sampleName]), 'bank-accounts')->getData(true)['data'];
        self::assertNotEmpty($filtered);
        self::assertTrue(collect($filtered)->every(fn ($row) => $row['bank_name'] === $sampleName));
    }

    public function test_import_accepts_original_workbook_layout_and_preserves_leading_zeros(): void
    {
        $book = new Spreadsheet;
        $book->getActiveSheet()->setTitle('COA');
        $sheet = $book->createSheet()->setTitle('Bank');
        $sheet->fromArray([
            ['', 'Company'], ['', 'Bank Chart of Accounts'],
            ['', 'Bank Code', 'Bank Name', 'Holder Name', 'Account No', 'Remark'],
            ['', 'TEST-IMPORT', 'Import Bank', 'Import Holder', '001234567890123456789', 'Imported'],
        ]);
        $sheet->setCellValueExplicit('E4', '001234567890123456789', DataType::TYPE_STRING);
        $request = $this->fileRequest($book);
        $response = $this->controller->import($request, 'bank-accounts');
        self::assertSame(1, $response->getData(true)['data']['imported']);
        self::assertSame('001234567890123456789', BankAccount::where('organization_id', 'org-a')->where('bank_code', 'TEST-IMPORT')->firstOrFail()->account_no);
        self::assertSame(0, $this->controller->import($request, 'bank-accounts')->getData(true)['data']['imported']);
    }

    public function test_invalid_import_rolls_back_all_rows(): void
    {
        $book = new Spreadsheet;
        $book->getActiveSheet()->fromArray([
            ['DR/CR', 'P&L/BS', 'Account Type', 'Account ID', 'Account Name', 'For Cash Flow', 'Remark'],
            ['Debit', 'Balance Sheet', 'Cash', 'TEST-IMPORT', 'Valid', '', ''],
            ['Invalid', 'Balance Sheet', 'Cash', 'TEST-INVALID', 'Invalid', '', ''],
        ]);
        try {
            $this->controller->import($this->fileRequest($book), 'chart-of-accounts');
            self::fail('Invalid import accepted');
        } catch (ValidationException $exception) {
            self::assertArrayHasKey('file', $exception->errors());
            self::assertSame(399, ChartOfAccount::where('organization_id', 'org-a')->count());
        }
    }

    public function test_template_and_export_keep_identifiers_as_strings(): void
    {
        $response = $this->controller->template('bank-accounts');
        ob_start();
        $response->sendContent();
        $bytes = ob_get_clean();
        $path = tempnam(sys_get_temp_dir(), 'account-export-');
        $this->files[] = $path;
        file_put_contents($path, $bytes);
        $book = IOFactory::load($path);
        self::assertSame('00123456789', $book->getActiveSheet()->getCell('D2')->getValue());
        self::assertSame(DataType::TYPE_STRING, $book->getActiveSheet()->getCell('D2')->getDataType());
        $book->disconnectWorksheets();
        $export = $this->controller->export(Request::create('/', 'GET', ['format' => 'csv', 'search' => 'Cash In Hand - MMK']), 'chart-of-accounts');
        ob_start();
        $export->sendContent();
        $csv = ob_get_clean();
        self::assertStringContainsString('Cash In Hand - MMK', $csv);
        self::assertCount(2, explode("\n", trim($csv)));
    }

    public function test_unknown_master_type_is_rejected(): void
    {
        $this->expectException(NotFoundHttpException::class);
        $this->controller->index(Request::create('/'), 'unknown');
    }

    private function fileRequest(Spreadsheet $book): Request
    {
        $path = tempnam(sys_get_temp_dir(), 'account-import-');
        $this->files[] = $path;
        (new Xlsx($book))->save($path);
        $book->disconnectWorksheets();
        $request = Request::create('/', 'POST');
        $request->files->set('file', new UploadedFile($path, 'accounts.xlsx', null, null, true));

        return $request;
    }
}
