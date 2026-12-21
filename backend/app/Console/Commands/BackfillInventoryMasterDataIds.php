<?php

namespace App\Console\Commands;

use App\Modules\FaSr\Support\InventoryMasterData;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

class BackfillInventoryMasterDataIds extends Command
{
    protected $signature = 'fa-sr:backfill-inventory-master-ids {--organization= : Limit the backfill to one organization UUID}';

    protected $description = 'Backfill inventory foreign keys from organization Master Data using canonical name matching.';

    public function handle(InventoryMasterData $masterData): int
    {
        $metals = array_keys((array) config('fa_sr_master_data.metals', []));
        $organizationOption = $this->option('organization');
        $organizations = $organizationOption
            ? collect([(string) $organizationOption])
            : collect($metals)
                ->flatMap(function (string $metal) {
                    $table = "fa_sr_{$metal}_inventories";

                    return Schema::hasTable($table)
                        ? DB::table($table)->distinct()->pluck('organization_id')
                        : collect();
                })
                ->filter()
                ->unique()
                ->values();

        if ($organizations->isEmpty()) {
            $this->info('No inventory organizations found.');

            return self::SUCCESS;
        }

        $totals = ['matched' => 0, 'unmatched' => 0, 'empty' => 0, 'updated' => 0];

        foreach ($organizations as $organizationId) {
            foreach ($metals as $metal) {
                $inventoryTable = "fa_sr_{$metal}_inventories";
                if (! Schema::hasTable($inventoryTable)) {
                    continue;
                }

                foreach ($masterData->fields($metal) as $field => $config) {
                    $foreignKey = $config['foreign_key'] ?? null;
                    if (! $foreignKey
                        || ! Schema::hasColumn($inventoryTable, $field)
                        || ! Schema::hasColumn($inventoryTable, $foreignKey)) {
                        continue;
                    }

                    $byId = [];
                    $byName = [];
                    foreach ($masterData->activeRows((string) $organizationId, $metal, $field) as $master) {
                        $id = (string) $master->id;
                        $byId[$id] = $id;
                        $name = $masterData->normalize((string) $master->name);
                        if ($name !== '') {
                            $byName[$name] ??= $id;
                        }
                    }

                    $counts = ['matched' => 0, 'unmatched' => 0, 'empty' => 0, 'updated' => 0];
                    DB::table($inventoryTable)
                        ->where('organization_id', $organizationId)
                        ->select(['id', $field, $foreignKey])
                        ->orderBy('id')
                        ->chunkById(500, function ($rows) use (
                            $organizationId,
                            $inventoryTable,
                            $field,
                            $foreignKey,
                            $masterData,
                            $byId,
                            $byName,
                            &$counts,
                        ): void {
                            foreach ($rows as $row) {
                                $currentId = $row->{$foreignKey} === null
                                    ? null
                                    : (string) $row->{$foreignKey};
                                if ($currentId !== null && isset($byId[$currentId])) {
                                    $counts['matched']++;

                                    continue;
                                }

                                $name = $masterData->normalize((string) ($row->{$field} ?? ''));
                                if ($name === '') {
                                    $counts['empty']++;
                                    if ($currentId !== null) {
                                        DB::table($inventoryTable)
                                            ->where('organization_id', $organizationId)
                                            ->where('id', $row->id)
                                            ->update([
                                                $foreignKey => null,
                                            ]);
                                        $counts['updated']++;
                                    }

                                    continue;
                                }

                                $matchedId = $byName[$name] ?? null;
                                if ($matchedId === null) {
                                    $counts['unmatched']++;
                                    if ($currentId !== null) {
                                        DB::table($inventoryTable)
                                            ->where('organization_id', $organizationId)
                                            ->where('id', $row->id)
                                            ->update([
                                                $foreignKey => null,
                                            ]);
                                        $counts['updated']++;
                                    }

                                    continue;
                                }

                                $counts['matched']++;
                                if ($currentId !== $matchedId) {
                                    DB::table($inventoryTable)
                                        ->where('organization_id', $organizationId)
                                        ->where('id', $row->id)
                                        ->update([
                                            $foreignKey => $matchedId,
                                        ]);
                                    $counts['updated']++;
                                }
                            }
                        });

                    foreach ($counts as $key => $count) {
                        $totals[$key] += $count;
                    }
                    $this->line(sprintf(
                        '%s %s (%s): matched=%d still-unmatched=%d empty=%d updated=%d',
                        ucfirst($metal),
                        $field,
                        $organizationId,
                        $counts['matched'],
                        $counts['unmatched'],
                        $counts['empty'],
                        $counts['updated'],
                    ));
                }
            }
        }

        $this->info(sprintf(
            'Totals: matched=%d still-unmatched=%d empty=%d updated=%d',
            $totals['matched'],
            $totals['unmatched'],
            $totals['empty'],
            $totals['updated'],
        ));

        return self::SUCCESS;
    }
}
