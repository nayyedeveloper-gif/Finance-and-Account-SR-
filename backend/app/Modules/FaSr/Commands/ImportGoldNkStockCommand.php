<?php

namespace App\Modules\FaSr\Commands;

use App\Modules\Core\Models\Branch;
use App\Modules\Core\Models\Organization;
use App\Modules\FaSr\Models\GoldNkInventory;
use App\Modules\FaSr\Models\GoldNkTransfer;
use App\Modules\FaSr\Support\InventoryMasterData;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use PhpOffice\PhpSpreadsheet\IOFactory;
use PhpOffice\PhpSpreadsheet\Shared\Date as ExcelDate;

class ImportGoldNkStockCommand extends Command
{
    protected $signature = 'fa-sr:import-gold-nk {--fresh : Delete existing Shan Shan NK Gold rows before import}';

    protected $description = 'Import Shan Shan NK Gold Inventory.xlsx into fa_sr_gold_nk_inventories';

    /** @var array<string, array{0: string, 1: string}> */
    private const FIELD_MAP = [
        'Register Date' => ['register_date', 'date'],
        'Goldsmith Date' => ['goldsmith_date', 'date'],
        'Item Code' => ['item_code', 'str'],
        'Item Group' => ['item_group', 'str'],
        'Item Type' => ['item_type', 'str'],
        'Item Category' => ['item_category', 'str'],
        'Item Name' => ['item_name', 'str'],
        'Density' => ['density', 'str'],
        'Density Prefix' => ['density_prefix', 'str'],
        'Production Type' => ['production_type', 'str'],
        'Smith Name' => ['smith_name', 'str'],
        'Every long string/ring' => ['every_long_string_ring', 'str'],
        'ကျပ်' => ['original_k', 'num'],
        'ပဲ' => ['original_p', 'num'],
        'ရွေး' => ['original_y', 'num'],
        'K' => ['original_k', 'num'],
        'P' => ['original_p', 'num'],
        'Y' => ['original_y', 'num'],
        'ပန်းတိမ်လက်ခ' => ['pan_theim_fee', 'num'],
        'လက္ကား လက်ခ' => ['let_khar_fee', 'num'],
        'လက်လီ လက်ခ' => ['let_lee_fee', 'num'],
        'Gold Price' => ['gold_price', 'num'],
        'Purchase Amount' => ['purchase_amount', 'num'],
        'Internal Purchase' => ['internal_purchase', 'str'],
        'Internal Branch' => ['internal_purchase', 'str'],
        'Stock Branch' => ['branch_name', 'str'],
        'Branch' => ['branch_name', 'str'],
        'Opening Qty' => ['opening_qty', 'num'],
        'Purchase Qty' => ['purchase_qty', 'num'],
        'Out Of Date' => ['out_of_date', 'date'],
        'Out Qty' => ['out_qty', 'num'],
        'Out Type' => ['out_type', 'str'],
    ];

    public function handle(): int
    {
        $path = storage_path('app/fa_sr/Shan Shan NK Gold Stock.xlsx');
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
            GoldNkTransfer::query()
                ->where('organization_id', $org->id)
                ->forceDelete();
            GoldNkInventory::query()
                ->where('organization_id', $org->id)
                ->forceDelete();
            $this->warn('Cleared existing Shan Shan NK Gold inventory and transfer rows.');
        }

        $sheet = $this->inventorySheet($path);
        $rows = $sheet->toArray(null, true, true, false);
        $headerIndex = $this->findHeaderRow($rows);
        if ($headerIndex === null) {
            $this->error('Could not find the Shan Shan NK Gold inventory header row.');

            return self::FAILURE;
        }

        $headerMap = [];
        foreach (($rows[$headerIndex] ?? []) as $i => $rawHeader) {
            $name = $this->normalizeHeader($rawHeader);
            if (isset(self::FIELD_MAP[$name])) {
                $headerMap[$i] = self::FIELD_MAP[$name];
            }
        }

        $catalog = app(InventoryMasterData::class);
        $imported = 0;
        $sort = (int) GoldNkInventory::query()->where('organization_id', $org->id)->max('sort_order');

        DB::transaction(function () use ($rows, $headerIndex, $headerMap, $org, $catalog, &$imported, &$sort) {
            foreach ($rows as $i => $row) {
                if ($i <= $headerIndex) {
                    continue;
                }

                $attrs = [];
                foreach ($headerMap as $col => [$attr, $type]) {
                    $raw = $row[$col] ?? null;
                    $attrs[$attr] = match ($type) {
                        'date' => $this->toDate($raw),
                        'num' => $this->num($raw),
                        default => $this->str($raw, $attr === 'item_name' ? 255 : 120),
                    };
                }

                if ($this->rowIsEmpty($attrs)) {
                    continue;
                }

                $this->ensureMasterData($org->id, $attrs);
                $attrs = $catalog->canonicalize($org->id, 'gold_nk', $attrs);
                $attrs = $this->sameBranch($org->id, $attrs);

                $sort += 10;
                GoldNkInventory::create([
                    ...$attrs,
                    'organization_id' => $org->id,
                    'sort_order' => $sort,
                ]);
                $imported++;
            }
        });

        $this->info("Imported {$imported} Shan Shan NK Gold inventory row(s).");

        return self::SUCCESS;
    }

    private function inventorySheet(string $path)
    {
        $workbook = IOFactory::load($path);
        foreach ($workbook->getWorksheetIterator() as $sheet) {
            if (stripos($sheet->getTitle(), 'Inventory') !== false) {
                return $sheet;
            }
        }

        return $workbook->getActiveSheet();
    }

    /** @param  list<list<mixed>>  $rows */
    private function findHeaderRow(array $rows): ?int
    {
        foreach ($rows as $i => $row) {
            $names = array_map(fn ($v) => $this->normalizeHeader($v), $row);
            if (in_array('Item Group', $names, true) && (in_array('Register Date', $names, true) || in_array('Item Type', $names, true))) {
                return $i;
            }
        }

        return null;
    }

    private function normalizeHeader(mixed $value): string
    {
        return trim((string) preg_replace('/\s+/u', ' ', (string) $value));
    }

    /** @param  array<string, mixed>  $attrs */
    private function rowIsEmpty(array $attrs): bool
    {
        foreach (['item_group', 'item_type', 'item_category', 'item_name', 'density', 'original_k', 'original_p', 'original_y', 'opening_qty', 'purchase_qty', 'internal_purchase', 'branch_name'] as $key) {
            if (($attrs[$key] ?? null) !== null && $attrs[$key] !== '') {
                return false;
            }
        }

        return true;
    }

    /** @param  array<string, mixed>  $attrs */
    private function ensureMasterData(string $orgId, array $attrs): void
    {
        $this->ensureNamedRow('fa_sr_item_groups', $orgId, $attrs['item_group'] ?? null);
        $this->ensureNamedRow('fa_sr_item_types', $orgId, $attrs['item_type'] ?? null);
        $this->ensureNamedRow('fa_sr_item_categories', $orgId, $attrs['item_category'] ?? null);
        $this->ensureNamedRow('fa_sr_production_types', $orgId, $attrs['production_type'] ?? null);
        $this->ensureNamedRow('fa_sr_smith_names', $orgId, $attrs['smith_name'] ?? null);
    }

    private function ensureNamedRow(string $table, string $orgId, mixed $name): void
    {
        $name = $this->str($name, 120);
        if ($name === null) {
            return;
        }

        $exists = DB::table($table)
            ->where('organization_id', $orgId)
            ->where('name', $name)
            ->exists();
        if ($exists) {
            return;
        }

        DB::table($table)->insert([
            'id' => (string) Str::uuid(),
            'organization_id' => $orgId,
            'name' => $name,
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    /**
     * Workbook stock has not been transferred or sold, so Internal Purchase
     * and Stock Branch stay on the same branch.
     *
     * @param  array<string, mixed>  $attrs
     * @return array<string, mixed>
     */
    private function sameBranch(string $orgId, array $attrs): array
    {
        $name = trim((string) ($attrs['internal_purchase'] ?? $attrs['branch_name'] ?? ''));
        if ($name === '') {
            return $attrs;
        }

        $branch = Branch::query()
            ->where('organization_id', $orgId)
            ->where('name', $name)
            ->first();

        $attrs['internal_purchase'] = $branch?->name ?? $name;
        $attrs['branch_name'] = $branch?->name ?? $name;
        $attrs['branch_id'] = $branch?->id;

        return $attrs;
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

        $ts = strtotime(trim((string) $value));

        return $ts === false ? null : date('Y-m-d', $ts);
    }

    private function str(mixed $value, int $max = 120): ?string
    {
        if ($value === null) {
            return null;
        }
        $s = trim((string) $value);

        return $s === '' ? null : mb_substr($s, 0, $max);
    }

    private function num(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }
        if (is_string($value)) {
            $value = str_replace([',', ' '], '', trim($value));
            if ($value === '' || $value === '-') {
                return null;
            }
        }
        if (! is_numeric($value)) {
            return null;
        }

        return (float) $value;
    }
}
