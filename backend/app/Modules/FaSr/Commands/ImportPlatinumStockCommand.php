<?php

namespace App\Modules\FaSr\Commands;

use App\Modules\Core\Models\Organization;
use App\Modules\FaSr\Models\StockItem;
use Illuminate\Console\Command;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;

class ImportPlatinumStockCommand extends Command
{
    protected $signature = 'fa-sr:import-platinum {--fresh : Delete existing platinum rows before import}';

    protected $description = 'Import Platinum Stock Inventory.xlsx into fa_sr_stock_items';

    public function handle(): int
    {
        $path = storage_path('app/fa_sr/Platinum Stock Inventory.xlsx');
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
                ->where('stock_type', 'platinum')
                ->forceDelete();
            $this->warn('Cleared existing platinum stock rows.');
        }

        $sheet = IOFactory::load($path)->getActiveSheet();
        // Keep raw numeric cells (avoid Excel display rounding).
        $rows = $sheet->toArray(null, true, false, false);

        $headerIdx = $this->findHeaderRow($rows);
        if ($headerIdx === null) {
            $this->error('Could not find platinum header row (Item Code).');

            return self::FAILURE;
        }

        $imported = 0;

        for ($i = $headerIdx + 1; $i < count($rows); $i++) {
            $r = $rows[$i] ?? [];
            $itemCode = trim((string) ($r[3] ?? ''));
            if ($itemCode === '' || strcasecmp($itemCode, 'Item Code') === 0) {
                continue;
            }

            $newReturn = $this->str($r[2] ?? null) ?? $this->str($r[29] ?? null);

            StockItem::updateOrCreate(
                [
                    'organization_id' => $org->id,
                    'stock_type' => 'platinum',
                    'item_code' => $itemCode,
                ],
                [
                    'register_date' => $this->toDate($r[0] ?? null),
                    'goldsmith_date' => $this->toDate($r[1] ?? null),
                    'new_return' => $newReturn,
                    'item_category' => $this->str($r[4] ?? null),
                    'item_name' => $this->str($r[5] ?? null),
                    'item_type' => $this->str($r[6] ?? null),
                    'colour' => $this->str($r[7] ?? null),
                    'every_long_string_ring' => $this->str($r[8] ?? null),
                    'gram' => $this->num($r[9] ?? null), // Original Gram
                    'repair' => $this->num($r[10] ?? null),
                    'repair_finish_gram' => $this->num($r[11] ?? null),
                    'branch' => $this->str($r[12] ?? null),
                    'branch_prefix' => $this->str($r[13] ?? null),
                    'rang' => $this->str($r[14] ?? null),
                    'opening' => $this->num($r[15] ?? null),
                    'purchase' => $this->num($r[16] ?? null),
                    'inventory_out' => $this->num($r[17] ?? null),
                    'voucher_no' => $this->str($r[18] ?? null),
                    'customer_name' => $this->str($r[19] ?? null),
                    'nrc_no' => $this->str($r[20] ?? null),
                    'phone_number' => $this->str($r[21] ?? null),
                    'address' => $this->str($r[22] ?? null),
                    'closing_qty' => $this->num($r[23] ?? null),
                    'closing_gram' => $this->num($r[24] ?? null),
                    'pt_amount' => $this->num($r[25] ?? null),
                    'density' => $this->str($r[26] ?? null),
                    'remark' => $this->str($r[27] ?? null),
                    'gs_date' => $this->toDate($r[28] ?? null),
                    'purchase_supplier' => $this->str($r[30] ?? null),
                    'gender_wear' => $this->str($r[31] ?? null) ?? '-',
                ]
            );
            $imported++;
        }

        $this->info("Imported {$imported} platinum stock item(s).");

        return self::SUCCESS;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function findHeaderRow(array $rows): ?int
    {
        foreach ($rows as $idx => $row) {
            $cell = trim((string) ($row[3] ?? ''));
            if (strcasecmp($cell, 'Item Code') === 0) {
                return $idx;
            }
        }

        return null;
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
