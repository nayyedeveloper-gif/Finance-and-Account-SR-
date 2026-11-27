<?php

namespace App\Modules\FaSr\Commands;

use App\Modules\Core\Models\Organization;
use App\Modules\FaSr\Models\StockItem;
use Illuminate\Console\Command;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;

class ImportGoldShanShanStockCommand extends Command
{
    protected $signature = 'fa-sr:import-gold-shan-shan {--fresh : Delete existing gold_shan_shan rows before import}';

    protected $description = 'Import Gold (Shan Shan) Stock Inventory.xlsx into fa_sr_stock_items';

    public function handle(): int
    {
        $path = storage_path('app/fa_sr/Gold (Shan Shan) Stock Inventory.xlsx');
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
                ->where('stock_type', 'gold_shan_shan')
                ->forceDelete();
            $this->warn('Cleared existing gold (Shan Shan) stock rows.');
        }

        $sheet = IOFactory::load($path)->getActiveSheet();
        $rows = $sheet->toArray(null, true, false, false);

        $headerIdx = $this->findHeaderRow($rows);
        if ($headerIdx === null) {
            $this->error('Could not find Shan Shan header row (Original Code).');

            return self::FAILURE;
        }

        $imported = 0;

        for ($i = $headerIdx + 1; $i < count($rows); $i++) {
            $r = $rows[$i] ?? [];
            $itemCode = trim((string) ($r[2] ?? ''));
            if ($itemCode === '' || strcasecmp($itemCode, 'Original Code') === 0 || strcasecmp($itemCode, 'Item Code') === 0) {
                continue;
            }

            StockItem::updateOrCreate(
                [
                    'organization_id' => $org->id,
                    'stock_type' => 'gold_shan_shan',
                    'item_code' => $itemCode,
                ],
                [
                    'register_date' => $this->toDate($r[0] ?? null),
                    'goldsmith_date' => $this->toDate($r[1] ?? null),
                    'item_category' => $this->str($r[3] ?? null),
                    'item_name' => $this->str($r[4] ?? null),
                    'new_return' => $this->str($r[5] ?? null),
                    'smith_name' => $this->str($r[6] ?? null),
                    'original_density' => $this->str($r[7] ?? null),
                    'density' => $this->str($r[8] ?? null),
                    'gem_pieces' => $this->num($r[9] ?? null),
                    'gem_value' => $this->num($r[10] ?? null),
                    'dial_box_fee' => $this->num($r[11] ?? null),
                    'every_long_string_ring' => $this->str($r[12] ?? null),
                    'w_k' => $this->num($r[13] ?? null),
                    'w_p' => $this->num($r[14] ?? null),
                    'w_y' => $this->num($r[15] ?? null),
                    'w_gram' => $this->num($r[16] ?? null),
                    'rang' => $this->str($r[17] ?? null), // Range
                    'gs_k' => $this->num($r[18] ?? null),
                    'gs_p' => $this->num($r[19] ?? null),
                    'gs_y' => $this->num($r[20] ?? null),
                    'gs_gram' => $this->num($r[21] ?? null),
                    'ws_k' => $this->num($r[22] ?? null),
                    'ws_p' => $this->num($r[23] ?? null),
                    'ws_y' => $this->num($r[24] ?? null),
                    'ws_gram' => $this->num($r[25] ?? null),
                    'sa_k' => $this->num($r[26] ?? null),
                    'sa_p' => $this->num($r[27] ?? null),
                    'sa_y' => $this->num($r[28] ?? null),
                    'sa_gram' => $this->num($r[29] ?? null),
                    'goldsmith_fee' => $this->num($r[30] ?? null),
                    'lakka_fee' => $this->num($r[31] ?? null),
                    'sales_fee' => $this->num($r[32] ?? null),
                    'purchase_gold_price' => $this->num($r[33] ?? null),
                    'purchase_amount' => $this->num($r[34] ?? null),
                    'branch' => $this->str($r[35] ?? null),
                    'branch_prefix' => $this->str($r[36] ?? null),
                    'opening' => $this->num($r[37] ?? null),
                    'purchase' => $this->num($r[38] ?? null),
                    'inventory_out' => $this->num($r[39] ?? null),
                    'voucher_no' => $this->str($r[40] ?? null),
                    'customer_name' => $this->str($r[41] ?? null),
                    'nrc_no' => $this->str($r[42] ?? null),
                    'phone_number' => $this->str($r[43] ?? null),
                    'address' => $this->str($r[44] ?? null),
                    'closing_qty' => $this->num($r[45] ?? null),
                    'closing_gram' => $this->num($r[46] ?? null),
                    'purchase_supplier' => $this->str($r[47] ?? null),
                    'gs_date' => $this->toDate($r[48] ?? null),
                    'remark' => $this->str($r[49] ?? null),
                    'gender_wear' => $this->str($r[57] ?? null) ?? '-',
                ]
            );
            $imported++;
        }

        $this->info("Imported {$imported} gold (Shan Shan) stock item(s).");

        return self::SUCCESS;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function findHeaderRow(array $rows): ?int
    {
        foreach ($rows as $idx => $row) {
            $cell = trim((string) ($row[2] ?? ''));
            if (strcasecmp($cell, 'Original Code') === 0) {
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
