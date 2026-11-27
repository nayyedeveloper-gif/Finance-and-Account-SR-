<?php

namespace App\Modules\FaSr\Services;

use App\Modules\FaSr\Models\StockItem;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;
use PhpOffice\PhpSpreadsheet\Spreadsheet;
use PhpOffice\PhpSpreadsheet\Writer\Csv as CsvWriter;
use PhpOffice\PhpSpreadsheet\Writer\Xlsx as XlsxWriter;
use Symfony\Component\HttpFoundation\StreamedResponse;

class StockImportExportService
{
    /** @return list<array{key: string, label: string}> */
    public function columnsFor(string $stock): array
    {
        return match ($stock) {
            'platinum' => $this->platinumColumns(),
            'gold' => $this->goldColumns(),
            'gold_shan_shan' => $this->goldShanShanColumns(),
            'ac' => $this->acColumns(),
            default => $this->diamondColumns(),
        };
    }

    public function exportFilename(string $stock, string $format): string
    {
        $base = match ($stock) {
            'platinum' => 'Platinum Stock Inventory',
            'gold' => 'Gold Stock Inventory',
            'gold_shan_shan' => 'Gold (Shan Shan) Stock Inventory',
            'ac' => 'AC Stock Inventory',
            default => 'Diamond Stock Inventory',
        };

        return $base.'.'.($format === 'csv' ? 'csv' : 'xlsx');
    }

    public function export(string $stock, string $organizationId, string $format = 'xlsx'): StreamedResponse
    {
        $columns = $this->columnsFor($stock);
        $items = StockItem::query()
            ->where('organization_id', $organizationId)
            ->where('stock_type', $stock)
            ->orderByDesc('register_date')
            ->orderBy('item_code')
            ->get();

        $spreadsheet = new Spreadsheet;
        $sheet = $spreadsheet->getActiveSheet();

        foreach ($columns as $i => $col) {
            $sheet->setCellValue([$i + 1, 1], $col['label']);
        }

        $rowNum = 2;
        foreach ($items as $item) {
            foreach ($columns as $i => $col) {
                $value = $item->{$col['key']} ?? null;
                if ($value instanceof \DateTimeInterface) {
                    $value = $value->format('Y-m-d');
                }
                $sheet->setCellValue([$i + 1, $rowNum], $value);
            }
            $rowNum++;
        }

        $filename = $this->exportFilename($stock, $format);
        $writer = $format === 'csv' ? new CsvWriter($spreadsheet) : new XlsxWriter($spreadsheet);

        return response()->streamDownload(function () use ($writer) {
            $writer->save('php://output');
        }, $filename, [
            'Content-Type' => $format === 'csv'
                ? 'text/csv; charset=UTF-8'
                : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        ]);
    }

    /**
     * @return array{imported: int, mode: string}
     */
    public function import(string $stock, string $organizationId, string $path, bool $fresh = false): array
    {
        if ($fresh) {
            StockItem::query()
                ->where('organization_id', $organizationId)
                ->where('stock_type', $stock)
                ->forceDelete();
        }

        $sheet = IOFactory::load($path)->getActiveSheet();
        // AC workbook stores Gram as formulas — need calculated values.
        $rows = $sheet->toArray(null, true, $stock === 'ac', false);

        if ($this->looksLikeExportFormat($rows, $stock)) {
            $imported = $this->importExportFormat($stock, $organizationId, $rows);

            return ['imported' => $imported, 'mode' => 'export_template'];
        }

        $imported = match ($stock) {
            'platinum' => $this->importPlatinumOffice($organizationId, $rows),
            'gold' => $this->importGoldOffice($organizationId, $rows),
            'gold_shan_shan' => $this->importGoldShanShanOffice($organizationId, $rows),
            'ac' => $this->importAcOffice($organizationId, $rows),
            default => $this->importDiamondOffice($organizationId, $rows),
        };

        return ['imported' => $imported, 'mode' => 'office_workbook'];
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function looksLikeExportFormat(array $rows, string $stock): bool
    {
        $header = $rows[0] ?? [];
        $labels = array_map(fn ($c) => $this->normLabel((string) ($c ?? '')), $header);
        $expected = array_map(fn ($c) => $this->normLabel($c['label']), $this->columnsFor($stock));

        if ($labels === [] || $expected === []) {
            return false;
        }

        // First 5 expected labels must appear in header row.
        foreach (array_slice($expected, 0, 5) as $label) {
            if (! in_array($label, $labels, true)) {
                return false;
            }
        }

        return true;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function importExportFormat(string $stock, string $organizationId, array $rows): int
    {
        $columns = $this->columnsFor($stock);
        $header = $rows[0] ?? [];
        $indexByLabel = [];
        foreach ($header as $i => $label) {
            $norm = $this->normLabel((string) $label);
            if ($norm !== '') {
                $indexByLabel[$norm] = $i;
            }
        }

        $imported = 0;
        for ($r = 1; $r < count($rows); $r++) {
            $row = $rows[$r] ?? [];
            $attrs = [];
            foreach ($columns as $col) {
                $idx = $indexByLabel[$this->normLabel($col['label'])] ?? null;
                if ($idx === null) {
                    continue;
                }
                $raw = $row[$idx] ?? null;
                $attrs[$col['key']] = $this->castByKey($col['key'], $raw);
            }

            $itemCode = trim((string) ($attrs['item_code'] ?? ''));
            if ($itemCode === '') {
                continue;
            }

            unset($attrs['item_code']);
            if (! array_key_exists('gender_wear', $attrs) || $attrs['gender_wear'] === null) {
                $attrs['gender_wear'] = '-';
            }
            $attrs = $this->withCustomerGate($attrs);

            StockItem::updateOrCreate(
                [
                    'organization_id' => $organizationId,
                    'stock_type' => $stock,
                    'item_code' => $itemCode,
                ],
                $attrs
            );
            $imported++;
        }

        return $imported;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function importDiamondOffice(string $organizationId, array $rows): int
    {
        $headerIdx = $this->findHeaderRow($rows, 1, ['Item Code']);
        $imported = 0;

        for ($i = $headerIdx + 1; $i < count($rows); $i++) {
            $r = $rows[$i] ?? [];
            $itemCode = trim((string) ($r[1] ?? ''));
            if ($itemCode === '' || strcasecmp($itemCode, 'Item Code') === 0) {
                continue;
            }

            StockItem::updateOrCreate(
                [
                    'organization_id' => $organizationId,
                    'stock_type' => 'diamond',
                    'item_code' => $itemCode,
                ],
                $this->withCustomerGate([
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
                    'sale_date' => $this->toDate($r[23] ?? null),
                    'voucher_no' => $this->str($r[24] ?? null),
                    'customer_name' => $this->str($r[25] ?? null),
                    'nrc_no' => $this->str($r[26] ?? null),
                    'phone_number' => $this->str($r[27] ?? null),
                    'address' => $this->str($r[28] ?? null),
                    'transaction_type' => $this->str($r[29] ?? null),
                    'sale_prefix' => $this->str($r[30] ?? null),
                    'sale_name' => $this->str($r[31] ?? null),
                    'on_off' => $this->str($r[32] ?? null),
                    'change_percent' => $this->num($r[33] ?? null),
                    'return_percent' => $this->num($r[34] ?? null),
                    'ready_to_sale_amount' => $this->num($r[35] ?? null),
                    'amount_different' => $this->num($r[36] ?? null),
                    'discount' => $this->num($r[37] ?? null),
                    'sale_note' => $this->str($r[38] ?? null),
                    'old_new' => $this->str($r[39] ?? null),
                    'closing_qty' => $this->num($r[40] ?? null),
                    'closing_amount' => $this->num($r[41] ?? null),
                    'remark' => $this->str($r[42] ?? null),
                    'dial_box_fee' => $this->num($r[43] ?? null),
                    'gender_wear' => $this->str($r[44] ?? null) ?? '-',
                ])
            );
            $imported++;
        }

        return $imported;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function importGoldOffice(string $organizationId, array $rows): int
    {
        $headerIdx = $this->findHeaderRow($rows, 2, ['Original Code', 'Item Code']);
        $imported = 0;

        for ($i = $headerIdx + 1; $i < count($rows); $i++) {
            $r = $rows[$i] ?? [];
            $itemCode = trim((string) ($r[2] ?? ''));
            if ($itemCode === '' || strcasecmp($itemCode, 'Original Code') === 0 || strcasecmp($itemCode, 'Item Code') === 0) {
                continue;
            }

            StockItem::updateOrCreate(
                [
                    'organization_id' => $organizationId,
                    'stock_type' => 'gold',
                    'item_code' => $itemCode,
                ],
                $this->withCustomerGate([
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
                    'gs_k' => $this->num($r[17] ?? null),
                    'gs_p' => $this->num($r[18] ?? null),
                    'gs_y' => $this->num($r[19] ?? null),
                    'gs_gram' => $this->num($r[20] ?? null),
                    'ws_k' => $this->num($r[21] ?? null),
                    'ws_p' => $this->num($r[22] ?? null),
                    'ws_y' => $this->num($r[23] ?? null),
                    'ws_gram' => $this->num($r[24] ?? null),
                    'sa_k' => $this->num($r[25] ?? null),
                    'sa_p' => $this->num($r[26] ?? null),
                    'sa_y' => $this->num($r[27] ?? null),
                    'sa_gram' => $this->num($r[28] ?? null),
                    'sa2_k' => $this->num($r[29] ?? null),
                    'sa2_p' => $this->num($r[30] ?? null),
                    'sa2_y' => $this->num($r[31] ?? null),
                    'sa2_gram' => $this->num($r[32] ?? null),
                    'goldsmith_fee' => $this->num($r[33] ?? null),
                    'lakka_fee' => $this->num($r[34] ?? null),
                    'sales_fee' => $this->num($r[35] ?? null),
                    'purchase_gold_price' => $this->num($r[36] ?? null),
                    'purchase_amount' => $this->num($r[37] ?? null),
                    'branch' => $this->str($r[38] ?? null),
                    'branch_prefix' => $this->str($r[39] ?? null),
                    'opening' => $this->num($r[40] ?? null),
                    'purchase' => $this->num($r[41] ?? null),
                    'inventory_out' => $this->num($r[42] ?? null),
                    'sale_date' => $this->toDate($r[43] ?? null),
                    'voucher_no' => $this->str($r[44] ?? null),
                    'customer_name' => $this->str($r[45] ?? null),
                    'nrc_no' => $this->str($r[46] ?? null),
                    'phone_number' => $this->str($r[47] ?? null),
                    'address' => $this->str($r[48] ?? null),
                    'transaction_type' => $this->str($r[49] ?? null),
                    'sale_prefix' => $this->str($r[50] ?? null),
                    'sale_name' => $this->str($r[51] ?? null),
                    'on_off' => $this->str($r[52] ?? null),
                    'change_percent' => $this->num($r[53] ?? null),
                    'return_percent' => $this->num($r[54] ?? null),
                    'ready_to_sale_amount' => $this->num($r[55] ?? null),
                    'amount_different' => $this->num($r[56] ?? null),
                    'discount' => $this->num($r[57] ?? null),
                    'sale_note' => $this->str($r[58] ?? null),
                    'old_new' => $this->str($r[59] ?? null),
                    'closing_qty' => $this->num($r[60] ?? null),
                    'closing_gram' => $this->num($r[61] ?? null),
                    'purchase_supplier' => $this->str($r[62] ?? null),
                    'gs_date' => $this->toDate($r[63] ?? null),
                    'remark' => $this->str($r[64] ?? null),
                    'gender_wear' => $this->str($r[72] ?? null) ?? '-',
                ])
            );
            $imported++;
        }

        return $imported;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function importGoldShanShanOffice(string $organizationId, array $rows): int
    {
        $headerIdx = $this->findHeaderRow($rows, 2, ['Original Code', 'Item Code']);
        $imported = 0;

        for ($i = $headerIdx + 1; $i < count($rows); $i++) {
            $r = $rows[$i] ?? [];
            $itemCode = trim((string) ($r[2] ?? ''));
            if ($itemCode === '' || strcasecmp($itemCode, 'Original Code') === 0 || strcasecmp($itemCode, 'Item Code') === 0) {
                continue;
            }

            StockItem::updateOrCreate(
                [
                    'organization_id' => $organizationId,
                    'stock_type' => 'gold_shan_shan',
                    'item_code' => $itemCode,
                ],
                $this->withCustomerGate([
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
                    'rang' => $this->str($r[17] ?? null),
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
                    'sale_date' => $this->toDate($r[40] ?? null),
                    'voucher_no' => $this->str($r[41] ?? null),
                    'customer_name' => $this->str($r[42] ?? null),
                    'nrc_no' => $this->str($r[43] ?? null),
                    'phone_number' => $this->str($r[44] ?? null),
                    'address' => $this->str($r[45] ?? null),
                    'transaction_type' => $this->str($r[46] ?? null),
                    'sale_prefix' => $this->str($r[47] ?? null),
                    'sale_name' => $this->str($r[48] ?? null),
                    'on_off' => $this->str($r[49] ?? null),
                    'change_percent' => $this->num($r[50] ?? null),
                    'return_percent' => $this->num($r[51] ?? null),
                    'ready_to_sale_amount' => $this->num($r[52] ?? null),
                    'amount_different' => $this->num($r[53] ?? null),
                    'discount' => $this->num($r[54] ?? null),
                    'sale_note' => $this->str($r[55] ?? null),
                    'old_new' => $this->str($r[56] ?? null),
                    'closing_qty' => $this->num($r[57] ?? null),
                    'closing_gram' => $this->num($r[58] ?? null),
                    'purchase_supplier' => $this->str($r[59] ?? null),
                    'gs_date' => $this->toDate($r[60] ?? null),
                    'remark' => $this->str($r[61] ?? null),
                    'gender_wear' => $this->str($r[69] ?? null) ?? '-',
                ])
            );
            $imported++;
        }

        return $imported;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function importPlatinumOffice(string $organizationId, array $rows): int
    {
        $headerIdx = $this->findHeaderRow($rows, 3, ['Item Code']);
        $imported = 0;

        for ($i = $headerIdx + 1; $i < count($rows); $i++) {
            $r = $rows[$i] ?? [];
            $itemCode = trim((string) ($r[3] ?? ''));
            if ($itemCode === '' || strcasecmp($itemCode, 'Item Code') === 0) {
                continue;
            }

            $newReturn = $this->str($r[2] ?? null) ?? $this->str($r[41] ?? null);

            StockItem::updateOrCreate(
                [
                    'organization_id' => $organizationId,
                    'stock_type' => 'platinum',
                    'item_code' => $itemCode,
                ],
                $this->withCustomerGate([
                    'register_date' => $this->toDate($r[0] ?? null),
                    'goldsmith_date' => $this->toDate($r[1] ?? null),
                    'new_return' => $newReturn,
                    'item_category' => $this->str($r[4] ?? null),
                    'item_name' => $this->str($r[5] ?? null),
                    'item_type' => $this->str($r[6] ?? null),
                    'colour' => $this->str($r[7] ?? null),
                    'every_long_string_ring' => $this->str($r[8] ?? null),
                    'gram' => $this->num($r[9] ?? null),
                    'repair' => $this->num($r[10] ?? null),
                    'repair_finish_gram' => $this->num($r[11] ?? null),
                    'branch' => $this->str($r[12] ?? null),
                    'branch_prefix' => $this->str($r[13] ?? null),
                    'rang' => $this->str($r[14] ?? null),
                    'opening' => $this->num($r[15] ?? null),
                    'purchase' => $this->num($r[16] ?? null),
                    'inventory_out' => $this->num($r[17] ?? null),
                    'sale_date' => $this->toDate($r[18] ?? null),
                    'voucher_no' => $this->str($r[19] ?? null),
                    'customer_name' => $this->str($r[20] ?? null),
                    'nrc_no' => $this->str($r[21] ?? null),
                    'phone_number' => $this->str($r[22] ?? null),
                    'address' => $this->str($r[23] ?? null),
                    'transaction_type' => $this->str($r[24] ?? null),
                    'sale_prefix' => $this->str($r[25] ?? null),
                    'sale_name' => $this->str($r[26] ?? null),
                    'on_off' => $this->str($r[27] ?? null),
                    'change_percent' => $this->num($r[28] ?? null),
                    'return_percent' => $this->num($r[29] ?? null),
                    'ready_to_sale_amount' => $this->num($r[30] ?? null),
                    'amount_different' => $this->num($r[31] ?? null),
                    'discount' => $this->num($r[32] ?? null),
                    'sale_note' => $this->str($r[33] ?? null),
                    'old_new' => $this->str($r[34] ?? null),
                    'closing_qty' => $this->num($r[35] ?? null),
                    'closing_gram' => $this->num($r[36] ?? null),
                    'pt_amount' => $this->num($r[37] ?? null),
                    'density' => $this->str($r[38] ?? null),
                    'remark' => $this->str($r[39] ?? null),
                    'gs_date' => $this->toDate($r[40] ?? null),
                    'purchase_supplier' => $this->str($r[42] ?? null),
                    'gender_wear' => $this->str($r[43] ?? null) ?? '-',
                ])
            );
            $imported++;
        }

        return $imported;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     * @param  list<string>  $names
     */
    private function findHeaderRow(array $rows, int $col, array $names): int
    {
        foreach ($rows as $idx => $row) {
            $cell = trim((string) ($row[$col] ?? ''));
            foreach ($names as $name) {
                if (strcasecmp($cell, $name) === 0) {
                    return $idx;
                }
            }
        }

        return 0;
    }

    /**
     * Customer / sale fields:
     * - jewellery stocks: only when Inventory Out = 1
     * - AC ledger: only when Inventory Out Date (sale_date) is set
     *
     * @param  array<string, mixed>  $attrs
     * @return array<string, mixed>
     */
    private function withCustomerGate(array $attrs, bool $acMode = false): array
    {
        $sold = $acMode
            ? ! empty($attrs['sale_date'])
            : (float) ($attrs['inventory_out'] ?? 0) === 1.0;

        if ($sold) {
            if (! $acMode) {
                // Inventory Out = 1 → Closing Qty / Gram / Amount zero balance
                $attrs['closing_qty'] = 0;
                $attrs['closing_gram'] = 0;
                $attrs['closing_amount'] = 0;
            }

            return $attrs;
        }

        if (! $acMode) {
            $attrs['sale_date'] = null;
        }
        $attrs['voucher_no'] = $acMode ? ($attrs['voucher_no'] ?? '-') : '-';
        $attrs['customer_name'] = '-';
        $attrs['nrc_no'] = '-';
        $attrs['phone_number'] = '-';
        $attrs['address'] = '-';
        $attrs['transaction_type'] = '-';
        $attrs['sale_prefix'] = '-';
        $attrs['sale_name'] = '-';
        $attrs['on_off'] = '-';
        $attrs['change_percent'] = null;
        $attrs['return_percent'] = null;
        $attrs['ready_to_sale_amount'] = null;
        $attrs['amount_different'] = null;
        $attrs['discount'] = null;
        $attrs['sale_note'] = '-';
        $attrs['old_new'] = '-';

        return $attrs;
    }

    private function castByKey(string $key, mixed $raw): mixed
    {
        $dateKeys = ['register_date', 'goldsmith_date', 'gs_date', 'sale_date'];
        if (in_array($key, $dateKeys, true)) {
            return $this->toDate($raw);
        }

        $numericKeys = [
            'dia_qty', 'gems_qty', 'diamond_carat', 'gems_carat', 'gram',
            'original_price', 'gia_price', 'ready_to_sale_price', 'opening', 'purchase',
            'inventory_out', 'closing_qty', 'closing_amount', 'closing_gram', 'dial_box_fee',
            'repair', 'repair_finish_gram', 'pt_amount', 'gem_pieces', 'gem_value',
            'w_k', 'w_p', 'w_y', 'w_gram', 'gs_k', 'gs_p', 'gs_y', 'gs_gram',
            'ws_k', 'ws_p', 'ws_y', 'ws_gram', 'sa_k', 'sa_p', 'sa_y', 'sa_gram',
            'sa2_k', 'sa2_p', 'sa2_y', 'sa2_gram', 'goldsmith_fee', 'lakka_fee', 'sales_fee',
            'purchase_gold_price', 'purchase_amount',
            'change_percent', 'return_percent', 'ready_to_sale_amount', 'amount_different', 'discount',
        ];
        if (in_array($key, $numericKeys, true)) {
            return $this->num($raw);
        }

        return $this->str($raw);
    }

    private function normLabel(string $label): string
    {
        $label = preg_replace('/\s+/u', ' ', trim($label)) ?? '';

        return mb_strtolower($label);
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
        if (is_string($value)) {
            $trimmed = trim($value);
            if ($trimmed === '-' || $trimmed === '—' || $trimmed === '') {
                return null;
            }
            $value = str_replace([',', ' '], '', $trimmed);
        }
        if (! is_numeric($value)) {
            return null;
        }

        return (float) $value;
    }

    /**
     * @param  array<int, array<int, mixed>>  $rows
     */
    private function importAcOffice(string $organizationId, array $rows): int
    {
        $headerIdx = null;
        foreach ($rows as $idx => $row) {
            $cell = trim((string) ($row[1] ?? $row[0] ?? ''));
            if (strcasecmp($cell, 'Purchase Date') === 0) {
                $headerIdx = $idx;
                break;
            }
        }
        if ($headerIdx === null) {
            return 0;
        }

        $imported = 0;
        for ($i = $headerIdx + 1; $i < count($rows); $i++) {
            $r = $rows[$i] ?? [];
            // Office sheet uses column B as first data col (index 1).
            $purchaseVr = $this->str($r[2] ?? null);
            $saleInvoice = $this->str($r[14] ?? null);
            $purchaseDate = $this->toDate($r[1] ?? null);
            if ($purchaseVr === null && $saleInvoice === null && $purchaseDate === null) {
                continue;
            }

            $itemCode = $saleInvoice
                ?? ('AC-'.$purchaseDate.'-'.$purchaseVr.'-'.$i);

            // Export/example template (no blank col A): indices match acColumns().
            // Legacy office sheet uses col B as first data col — keep older NRC-only layout if Address header missing.
            $hasAddressHeader = false;
            $headerRow = $rows[$headerIdx] ?? [];
            foreach ($headerRow as $cell) {
                if (strcasecmp(trim((string) $cell), 'Address') === 0) {
                    $hasAddressHeader = true;
                    break;
                }
            }

            $attrs = $this->withCustomerGate([
                'register_date' => $purchaseDate,
                'purchase_vr' => $purchaseVr,
                'item_name' => $this->str($r[3] ?? null),
                'purchase_supplier' => $this->str($r[4] ?? null),
                'w_k' => $this->num($r[5] ?? null),
                'w_p' => $this->num($r[6] ?? null),
                'w_y' => $this->num($r[7] ?? null),
                'w_gram' => $this->num($r[8] ?? null),
                'gs_k' => $this->num($r[9] ?? null),
                'gs_p' => $this->num($r[10] ?? null),
                'gs_y' => $this->num($r[11] ?? null),
                'gs_gram' => $this->num($r[12] ?? null),
                'sale_date' => $this->toDate($r[13] ?? null),
                'voucher_no' => $saleInvoice,
                'customer_name' => $this->str($r[15] ?? null),
                'phone_number' => $this->str($r[16] ?? null),
                'nrc_no' => $this->str($r[17] ?? null),
                'address' => $hasAddressHeader ? $this->str($r[18] ?? null) : null,
                'transaction_type' => $hasAddressHeader ? $this->str($r[19] ?? null) : null,
                'sale_prefix' => $hasAddressHeader ? $this->str($r[20] ?? null) : null,
                'sale_name' => $hasAddressHeader ? $this->str($r[21] ?? null) : null,
                'on_off' => $hasAddressHeader ? $this->str($r[22] ?? null) : null,
                'change_percent' => $hasAddressHeader ? $this->num($r[23] ?? null) : null,
                'return_percent' => $hasAddressHeader ? $this->num($r[24] ?? null) : null,
                'ready_to_sale_amount' => $hasAddressHeader ? $this->num($r[25] ?? null) : null,
                'amount_different' => $hasAddressHeader ? $this->num($r[26] ?? null) : null,
                'discount' => $hasAddressHeader ? $this->num($r[27] ?? null) : null,
                'sale_note' => $hasAddressHeader ? $this->str($r[28] ?? null) : null,
                'old_new' => $hasAddressHeader ? $this->str($r[29] ?? null) : null,
                'new_return' => 'AC',
                'gender_wear' => '-',
            ], acMode: true);

            StockItem::updateOrCreate(
                [
                    'organization_id' => $organizationId,
                    'stock_type' => 'ac',
                    'item_code' => $itemCode,
                ],
                $attrs
            );
            $imported++;
        }

        return $imported;
    }

    /** @return list<array{key: string, label: string}> */
    private function saleExtraColumns(): array
    {
        return [
            ['key' => 'transaction_type', 'label' => 'Transcaction Type'],
            ['key' => 'sale_prefix', 'label' => 'Prefix'],
            ['key' => 'sale_name', 'label' => 'Sale Name'],
            ['key' => 'on_off', 'label' => 'On/Off'],
            ['key' => 'change_percent', 'label' => 'Change (%)'],
            ['key' => 'return_percent', 'label' => 'Return (%)'],
            ['key' => 'ready_to_sale_amount', 'label' => 'Ready To Sale Amount'],
            ['key' => 'amount_different', 'label' => 'Amount Different'],
            ['key' => 'discount', 'label' => 'Disscount'],
            ['key' => 'sale_note', 'label' => 'မှတ်ချက်'],
            ['key' => 'old_new', 'label' => 'Old/New'],
        ];
    }

    /** @return list<array{key: string, label: string}> */
    private function diamondColumns(): array
    {
        return [
            ['key' => 'register_date', 'label' => 'Register Date'],
            ['key' => 'item_code', 'label' => 'Item Code'],
            ['key' => 'goldsmith_date', 'label' => 'Goldsmith Date'],
            ['key' => 'item_category', 'label' => 'Item Category'],
            ['key' => 'item_name', 'label' => 'Item Name'],
            ['key' => 'diamond_gem', 'label' => 'Diamond/Gem'],
            ['key' => 'new_return', 'label' => 'New/Return'],
            ['key' => 'smith_name', 'label' => 'Smith Name'],
            ['key' => 'item_type', 'label' => 'Item Type'],
            ['key' => 'every_long_string_ring', 'label' => 'String / Ring Spec'],
            ['key' => 'dia_qty', 'label' => 'Dia Qty'],
            ['key' => 'gems_qty', 'label' => 'Gems Qty'],
            ['key' => 'diamond_carat', 'label' => 'Diamond Carat'],
            ['key' => 'gems_carat', 'label' => 'Gems Carat'],
            ['key' => 'gram', 'label' => 'Gram'],
            ['key' => 'original_price', 'label' => 'Original Price'],
            ['key' => 'gia_price', 'label' => 'GIA Price'],
            ['key' => 'ready_to_sale_price', 'label' => 'Ready to Sale Price'],
            ['key' => 'branch', 'label' => 'Branch'],
            ['key' => 'branch_prefix', 'label' => 'Branch Prefix'],
            ['key' => 'opening', 'label' => 'Opening'],
            ['key' => 'purchase', 'label' => 'Purchase'],
            ['key' => 'inventory_out', 'label' => 'Inventory Out'],
            ['key' => 'sale_date', 'label' => 'Sale Date'],
            ['key' => 'voucher_no', 'label' => 'Voucher No.'],
            ['key' => 'customer_name', 'label' => 'Customer Name'],
            ['key' => 'nrc_no', 'label' => 'NRC No.'],
            ['key' => 'phone_number', 'label' => 'Phone Number'],
            ['key' => 'address', 'label' => 'Address'],
            ...$this->saleExtraColumns(),
            ['key' => 'closing_qty', 'label' => 'Closing Qty'],
            ['key' => 'closing_amount', 'label' => 'Closing Amount'],
            ['key' => 'remark', 'label' => 'Remark'],
            ['key' => 'dial_box_fee', 'label' => 'ဒိုင်ခွက်ဖိုး'],
            ['key' => 'gender_wear', 'label' => 'ကျားဝတ်/မဝတ်'],
        ];
    }

    /** @return list<array{key: string, label: string}> */
    private function goldColumns(): array
    {
        return [
            ['key' => 'register_date', 'label' => 'Register Date'],
            ['key' => 'goldsmith_date', 'label' => 'Goldsmith Date'],
            ['key' => 'item_code', 'label' => 'Original Code'],
            ['key' => 'item_category', 'label' => 'Item Category'],
            ['key' => 'item_name', 'label' => 'Item Name'],
            ['key' => 'new_return', 'label' => 'New/Return'],
            ['key' => 'smith_name', 'label' => 'Smith Name'],
            ['key' => 'original_density', 'label' => 'Original Density'],
            ['key' => 'density', 'label' => 'Density'],
            ['key' => 'gem_pieces', 'label' => 'ကျောက်ပွင့်ရေ'],
            ['key' => 'gem_value', 'label' => 'ကျောတ်တန်ဖိုး'],
            ['key' => 'dial_box_fee', 'label' => 'နာရီ ဒိုင်ခွက်ဖိုး'],
            ['key' => 'every_long_string_ring', 'label' => 'Every long string/ring'],
            ['key' => 'w_k', 'label' => 'W-K'],
            ['key' => 'w_p', 'label' => 'W-P'],
            ['key' => 'w_y', 'label' => 'W-Y'],
            ['key' => 'w_gram', 'label' => 'W-Gram'],
            ['key' => 'gs_k', 'label' => 'GS-K'],
            ['key' => 'gs_p', 'label' => 'GS-P'],
            ['key' => 'gs_y', 'label' => 'GS-Y'],
            ['key' => 'gs_gram', 'label' => 'GS-Gram'],
            ['key' => 'ws_k', 'label' => 'WS-K'],
            ['key' => 'ws_p', 'label' => 'WS-P'],
            ['key' => 'ws_y', 'label' => 'WS-Y'],
            ['key' => 'ws_gram', 'label' => 'WS-Gram'],
            ['key' => 'sa_k', 'label' => 'SA-K'],
            ['key' => 'sa_p', 'label' => 'SA-P'],
            ['key' => 'sa_y', 'label' => 'SA-Y'],
            ['key' => 'sa_gram', 'label' => 'SA-Gram'],
            ['key' => 'sa2_k', 'label' => 'SA2-K'],
            ['key' => 'sa2_p', 'label' => 'SA2-P'],
            ['key' => 'sa2_y', 'label' => 'SA2-Y'],
            ['key' => 'sa2_gram', 'label' => 'SA2-Gram'],
            ['key' => 'goldsmith_fee', 'label' => 'ပန်းတိမ်လက်ခ'],
            ['key' => 'lakka_fee', 'label' => 'လက္ကားလက်ခ'],
            ['key' => 'sales_fee', 'label' => 'အရောင်းလက်ခ'],
            ['key' => 'purchase_gold_price', 'label' => 'Purchase Gold Price'],
            ['key' => 'purchase_amount', 'label' => 'Purchase Amount'],
            ['key' => 'branch', 'label' => 'Branch'],
            ['key' => 'branch_prefix', 'label' => 'Branch Prefix'],
            ['key' => 'opening', 'label' => 'Opening'],
            ['key' => 'purchase', 'label' => 'Purchase'],
            ['key' => 'inventory_out', 'label' => 'Inventory Out'],
            ['key' => 'sale_date', 'label' => 'Sale Date'],
            ['key' => 'voucher_no', 'label' => 'Voucher No.'],
            ['key' => 'customer_name', 'label' => 'Customer Name'],
            ['key' => 'nrc_no', 'label' => 'NRC No.'],
            ['key' => 'phone_number', 'label' => 'Phone Number'],
            ['key' => 'address', 'label' => 'Address'],
            ...$this->saleExtraColumns(),
            ['key' => 'closing_qty', 'label' => 'Closing Qty'],
            ['key' => 'closing_gram', 'label' => 'Closing Gram'],
            ['key' => 'purchase_supplier', 'label' => 'Purchase Supplier/Internal Goldsmith'],
            ['key' => 'gs_date', 'label' => 'GS Date'],
            ['key' => 'remark', 'label' => 'Remark'],
            ['key' => 'gender_wear', 'label' => 'ကျားဝတ်/မဝတ်ခွဲရန်'],
        ];
    }

    /** @return list<array{key: string, label: string}> */
    private function goldShanShanColumns(): array
    {
        $cols = array_values(array_filter(
            $this->goldColumns(),
            fn ($c) => ! in_array($c['key'], ['sa2_k', 'sa2_p', 'sa2_y', 'sa2_gram'], true)
        ));
        // Insert Range after W-Gram
        $out = [];
        foreach ($cols as $c) {
            $out[] = $c;
            if ($c['key'] === 'w_gram') {
                $out[] = ['key' => 'rang', 'label' => 'Range'];
            }
        }

        return $out;
    }

    /** @return list<array{key: string, label: string}> */
    private function platinumColumns(): array
    {
        return [
            ['key' => 'register_date', 'label' => 'Register Date'],
            ['key' => 'goldsmith_date', 'label' => 'Goldsmith Date'],
            ['key' => 'new_return', 'label' => 'N/R'],
            ['key' => 'item_code', 'label' => 'Item Code'],
            ['key' => 'item_category', 'label' => 'Items Category'],
            ['key' => 'item_name', 'label' => 'Item Name'],
            ['key' => 'item_type', 'label' => 'Item Type'],
            ['key' => 'colour', 'label' => 'Colour'],
            ['key' => 'every_long_string_ring', 'label' => 'Every long string/ring'],
            ['key' => 'gram', 'label' => 'Original Gram'],
            ['key' => 'repair', 'label' => 'Repair'],
            ['key' => 'repair_finish_gram', 'label' => 'Repair Finish Gram'],
            ['key' => 'branch', 'label' => 'Branch'],
            ['key' => 'branch_prefix', 'label' => 'Branch Prefix'],
            ['key' => 'rang', 'label' => 'Rang'],
            ['key' => 'opening', 'label' => 'Opening'],
            ['key' => 'purchase', 'label' => 'Purchase'],
            ['key' => 'inventory_out', 'label' => 'Inventory Out'],
            ['key' => 'sale_date', 'label' => 'Sale Date'],
            ['key' => 'voucher_no', 'label' => 'Voucher No.'],
            ['key' => 'customer_name', 'label' => 'Customer Name'],
            ['key' => 'nrc_no', 'label' => 'NRC No.'],
            ['key' => 'phone_number', 'label' => 'Phone Number'],
            ['key' => 'address', 'label' => 'Address'],
            ...$this->saleExtraColumns(),
            ['key' => 'closing_qty', 'label' => 'Closing Qty'],
            ['key' => 'closing_gram', 'label' => 'Closing Gram'],
            ['key' => 'pt_amount', 'label' => 'PT Amount'],
            ['key' => 'density', 'label' => 'Density'],
            ['key' => 'remark', 'label' => 'Remark'],
            ['key' => 'gs_date', 'label' => 'GS Date'],
            ['key' => 'purchase_supplier', 'label' => 'Purchase Supplier/Internal Goldsmith'],
            ['key' => 'gender_wear', 'label' => 'ကျားဝတ်/မဝတ် ခွဲရန်'],
        ];
    }

    /** @return list<array{key: string, label: string}> */
    private function acColumns(): array
    {
        return [
            ['key' => 'register_date', 'label' => 'Purchase Date'],
            ['key' => 'purchase_vr', 'label' => 'Purchase VR'],
            ['key' => 'item_name', 'label' => 'Descriptions'],
            ['key' => 'purchase_supplier', 'label' => 'Supplier Name'],
            ['key' => 'w_k', 'label' => 'Opening K'],
            ['key' => 'w_p', 'label' => 'Opening P'],
            ['key' => 'w_y', 'label' => 'Opening Y'],
            ['key' => 'w_gram', 'label' => 'Opening Gram'],
            ['key' => 'gs_k', 'label' => 'Purchase K'],
            ['key' => 'gs_p', 'label' => 'Purchase P'],
            ['key' => 'gs_y', 'label' => 'Purchase Y'],
            ['key' => 'gs_gram', 'label' => 'Purchase Gram'],
            ['key' => 'sale_date', 'label' => 'Inventory Out Date'],
            ['key' => 'voucher_no', 'label' => 'Sale Invoice No'],
            ['key' => 'item_code', 'label' => 'Item Code'],
            ['key' => 'customer_name', 'label' => 'Customer Name'],
            ['key' => 'phone_number', 'label' => 'Contact No'],
            ['key' => 'nrc_no', 'label' => 'NRC'],
            ['key' => 'address', 'label' => 'Address'],
            ...$this->saleExtraColumns(),
        ];
    }
}
