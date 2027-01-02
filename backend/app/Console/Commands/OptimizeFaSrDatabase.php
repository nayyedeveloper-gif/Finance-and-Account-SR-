<?php

namespace App\Console\Commands;

use Illuminate\Console\Command;
use Illuminate\Support\Facades\DB;

class OptimizeFaSrDatabase extends Command
{
    protected $signature = 'fa-sr:optimize-db';

    protected $description = 'Run VACUUM ANALYZE on FA/SR inventory tables (PostgreSQL local dev after a large restore)';

    public function handle(): int
    {
        if (DB::connection()->getDriverName() !== 'pgsql') {
            $this->warn('This command only applies to PostgreSQL.');

            return self::SUCCESS;
        }

        $tables = [
            'fa_sr_diamond_inventories',
            'fa_sr_gold_inventories',
            'fa_sr_platinum_inventories',
            'fa_sr_gold_ac_inventories',
            'fa_sr_gold_nk_inventories',
            'fa_sr_stock_movements',
            'fa_sr_gia_prices',
        ];

        foreach ($tables as $table) {
            $this->info("Analyzing {$table}…");
            DB::statement("VACUUM ANALYZE {$table}");
        }

        $this->info('Done.');

        return self::SUCCESS;
    }
}