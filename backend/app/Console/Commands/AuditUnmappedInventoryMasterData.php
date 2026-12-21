<?php

namespace App\Console\Commands;

use App\Modules\FaSr\Support\InventoryMasterData;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class AuditUnmappedInventoryMasterData extends Command
{
    protected $signature = 'fa-sr:audit-unmapped-master-data {--organization= : Limit the audit to one organization UUID}';

    protected $description = 'List inventory catalog strings that are not mapped to organization Master Data (read-only).';

    public function handle(InventoryMasterData $masterData): int
    {
        $organizationId = $this->option('organization');
        $results = [];

        foreach (['diamond', 'platinum', 'gold'] as $metal) {
            $inventoryTable = "fa_sr_{$metal}_inventories";
            if (! Schema::hasTable($inventoryTable)) {
                continue;
            }

            foreach ($masterData->fields($metal) as $field => $_config) {
                if (! Schema::hasColumn($inventoryTable, $field)) {
                    continue;
                }

                $query = DB::table($inventoryTable)
                    ->select('organization_id', $field)
                    ->selectRaw('COUNT(*) as row_count')
                    ->whereNotNull($field)
                    ->where($field, '!=', '');
                if (Schema::hasColumn($inventoryTable, 'deleted_at')) {
                    $query->whereNull('deleted_at');
                }
                if ($organizationId) {
                    $query->where('organization_id', $organizationId);
                }

                foreach ($query->groupBy('organization_id', $field)->orderBy($field)->get() as $row) {
                    $value = trim((string) $row->{$field});
                    if ($value === '' || $masterData->isKnown(
                        (string) $row->organization_id,
                        $metal,
                        $field,
                        $value,
                    )) {
                        continue;
                    }

                    $results[] = [
                        ucfirst($metal),
                        (string) $row->organization_id,
                        $field,
                        $value,
                        (int) $row->row_count,
                    ];
                }
            }
        }

        if ($results === []) {
            $this->info('No unmapped inventory Master Data values found.');

            return self::SUCCESS;
        }

        $this->table(['Metal', 'Organization', 'Field', 'Stored value', 'Rows'], $results);

        return self::SUCCESS;
    }
}
