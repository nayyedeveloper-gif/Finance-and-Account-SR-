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

        foreach (['diamond', 'platinum', 'gold', 'gold_ac', 'gold_nk'] as $metal) {
            $inventoryTable = "fa_sr_{$metal}_inventories";
            if (! Schema::hasTable($inventoryTable)) {
                continue;
            }

            foreach ($masterData->fields($metal) as $field => $config) {
                if (! Schema::hasColumn($inventoryTable, $field)) {
                    continue;
                }
                $foreignKey = $config['foreign_key'] ?? null;
                $hasForeignKey = $foreignKey && Schema::hasColumn($inventoryTable, $foreignKey);

                $query = DB::table($inventoryTable)
                    ->select(['organization_id', $field]);
                if ($hasForeignKey) {
                    $query->addSelect($foreignKey);
                }
                $query
                    ->selectRaw('COUNT(*) as row_count')
                    ->whereNotNull($field)
                    ->where($field, '!=', '');
                if (Schema::hasColumn($inventoryTable, 'deleted_at')) {
                    $query->whereNull('deleted_at');
                }
                if ($organizationId) {
                    $query->where('organization_id', $organizationId);
                }

                $groupBy = ['organization_id', $field];
                if ($hasForeignKey) {
                    $groupBy[] = $foreignKey;
                }

                foreach ($query->groupBy($groupBy)->orderBy($field)->get() as $row) {
                    $value = trim((string) $row->{$field});
                    $linkedMasterIsActive = $hasForeignKey
                        && $row->{$foreignKey} !== null
                        && $masterData->resolveActiveRow(
                            (string) $row->organization_id,
                            $metal,
                            $field,
                            $row->{$foreignKey},
                            null,
                        ) !== null;
                    $canFallbackToString = ! $hasForeignKey || $row->{$foreignKey} === null;
                    if ($value === '' || $linkedMasterIsActive || $canFallbackToString && $masterData->isKnown(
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
