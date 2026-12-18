<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Same soft-delete reuse fix for Advance Payment VR numbers.
 */
return new class extends Migration
{
    private const INDEX = 'fa_sr_advance_payments_organization_id_advance_vr_unique';

    public function up(): void
    {
        Schema::table('fa_sr_advance_payments', function (Blueprint $table) {
            try {
                $table->dropUnique(['organization_id', 'advance_vr']);
            } catch (\Throwable) {
                // Fall through to raw drops below.
            }
        });

        DB::statement('ALTER TABLE fa_sr_advance_payments DROP CONSTRAINT IF EXISTS '.self::INDEX);
        DB::statement('DROP INDEX IF EXISTS '.self::INDEX);

        DB::statement(
            'CREATE UNIQUE INDEX '.self::INDEX
            .' ON fa_sr_advance_payments (organization_id, advance_vr)'
            .' WHERE deleted_at IS NULL'
        );
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS '.self::INDEX);

        Schema::table('fa_sr_advance_payments', function (Blueprint $table) {
            $table->unique(['organization_id', 'advance_vr'], self::INDEX);
        });
    }
};
