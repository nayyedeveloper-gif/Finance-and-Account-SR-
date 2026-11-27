<?php

namespace App\Modules\FaSr\Commands;

use App\Modules\Core\Models\Organization;
use App\Modules\FaSr\Models\StockItem;
use Illuminate\Console\Command;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;

class ImportDiamondStockCommand extends Command
{
    protected $signature = 'fa-sr:import-diamond {--fresh : Delete existing diamond rows before import}';

    protected $description = 'Import Diamond Stock Inventory.xlsx into fa_sr_stock_items';

    public function handle(): int
    {
        $path = storage_path('app/fa_sr/Diamond Stock Inventory.xlsx');
        if (! is_file($path)) {
            $this->error("File not found: {$path}");

            return self::FAILURE;
        }

        $org = Organization::query()->first();
        if (! $org) {
            $this->error('No organization found. Run migrate --seed first.');

            return self::FAILURE;
        }

        if ($this->option('fresh')) {
            StockItem::query()
                ->where('organization_id', $org->id)
                ->where('stock_type', 'diamond')
                ->forceDelete();
            $this->warn('Cleared existing diamond stock rows.');
        }

        $sheet = IOFactory::load($path)->getActiveSheet();
        // formatData=false keeps numeric cells as numbers (not "4,319,000" strings).
        $rows = $sheet->toArray(null, true, false, false);

        // Header is row index 1 (0-based) in the workbook.
        $headerIdx = 1;
        $imported = 0;

        for ($i = $headerIdx + 1; $i < count($rows); $i++) {
            $r = $rows[$i] ?? [];
            $itemCode = trim((string) ($r[1] ?? ''));
            if ($itemCode === '' || strcasecmp($itemCode, 'Item Code') === 0) {
                continue;
            }

            StockItem::updateOrCreate(
                [
                    'organization_id' => $org->id,
                    'stock_type' => 'diamond',
                    'item_code' => $itemCode,
                ],
                [
                    'register_date' => $this->toDate($r[0] ?? null),
                    'goldsmith_date' => $this->toDate($r[2] ?? null),
                    'item_category' => $this->str($r[3] ?? null),
                    'item_name' => $this->str($r[4] ?? null),
                    'diamond_gem' => $this->str($r[5] ?? null),
                    'new_return' => $this->str($r[6] ?? null),
                    'smith_name' => $this->str($r[7] ?? null),
                    'item_type' => $this->str($r[8] ?? null),
                    'every_long_string_ring' => $this->str($r[9] ?? null),
                    'dia_qty' => $this->num($r[10] ?? null),
                    'gems_qty' => $this->num($r[11] ?? null),
                    'diamond_carat' => $this->num($r[12] ?? null),
                    'gems_carat' => $this->num($r[13] ?? null),
                    'gram' => $this->num($r[14] ?? null),
                    'original_price' => $this->num($r[15] ?? null),
                    'gia_price' => $this->num($r[16] ?? null),
                    'ready_to_sale_price' => $this->num($r[17] ?? null),
                    'branch' => $this->str($r[18] ?? null),
                    'branch_prefix' => $this->str($r[19] ?? null),
                    'opening' => $this->num($r[20] ?? null),
                    'purchase' => $this->num($r[21] ?? null),
                    'inventory_out' => $this->num($r[22] ?? null),
                    'voucher_no' => $this->str($r[23] ?? null),
                    'customer_name' => $this->str($r[24] ?? null),
                    'nrc_no' => $this->str($r[25] ?? null),
                    'phone_number' => $this->str($r[26] ?? null),
                    'address' => $this->str($r[27] ?? null),
                    'closing_qty' => $this->num($r[28] ?? null),
                    'closing_amount' => $this->num($r[29] ?? null),
                    'remark' => $this->str($r[30] ?? null),
                    'dial_box_fee' => $this->num($r[31] ?? null),
                    'gender_wear' => $this->str($r[32] ?? null),
                ]
            );
            $imported++;
        }

        $this->info("Imported {$imported} diamond stock item(s).");

        return self::SUCCESS;
    }

    private function toDate(mixed $value): ?string
    {
        if ($value === null || $value === '') {
            return null;
        }

        if (is_numeric($value)) {
            try {
                return ExcelDate::excelToDateTimeObject((float) $value)->format('Y-m-d');
            } catch (\Throwable) {
                return null;
            }
        }

        $ts = strtotime((string) $value);

        return $ts ? date('Y-m-d', $ts) : null;
    }

    private function str(mixed $value): ?string
    {
        if ($value === null) {
            return null;
        }
        $s = trim((string) $value);

        return $s === '' ? null : $s;
    }

    private function num(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (! is_numeric($value)) {
            return null;
        }

        return (float) $value;
    }
}
