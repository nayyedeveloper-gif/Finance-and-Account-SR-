<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Soft-deleted sale-advance vouchers must not block voucher_no reuse.
 */
return new class extends Migration
{
    private const INDEX = 'fa_sr_sale_advance_vouchers_organization_id_voucher_no_unique';

    public function up(): void
    {
        if (! Schema::hasTable('fa_sr_sale_advance_vouchers')) {
            return;
        }

        Schema::table('fa_sr_sale_advance_vouchers', function (Blueprint $table) {
            try {
                $table->dropUnique(['organization_id', 'voucher_no']);
            } catch (\Throwable) {
                // Fall through to raw drops below.
            }
        });

        DB::statement('ALTER TABLE fa_sr_sale_advance_vouchers DROP CONSTRAINT IF EXISTS '.self::INDEX);
        DB::statement('DROP INDEX IF EXISTS '.self::INDEX);

        DB::statement(
            'CREATE UNIQUE INDEX '.self::INDEX
            .' ON fa_sr_sale_advance_vouchers (organization_id, voucher_no)'
            .' WHERE deleted_at IS NULL'
        );
    }

    public function down(): void
    {
        if (! Schema::hasTable('fa_sr_sale_advance_vouchers')) {
            return;
        }

        DB::statement('DROP INDEX IF EXISTS '.self::INDEX);

        Schema::table('fa_sr_sale_advance_vouchers', function (Blueprint $table) {
            $table->unique(['organization_id', 'voucher_no'], self::INDEX);
        });
    }
};
