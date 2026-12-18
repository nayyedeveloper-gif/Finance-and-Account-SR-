<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Soft-deleted sales invoices must not block reuse of invoice_no.
 * Replace the full unique constraint with a partial unique index that
 * only applies while deleted_at IS NULL.
 */
return new class extends Migration
{
    private const INDEX = 'fa_sr_sales_invoices_organization_id_invoice_no_unique';

    public function up(): void
    {
        // Drop constraint and/or index — Postgres may expose either form.
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            try {
                $table->dropUnique(['organization_id', 'invoice_no']);
            } catch (\Throwable) {
                // Fall through to raw drops below.
            }
        });

        DB::statement('ALTER TABLE fa_sr_sales_invoices DROP CONSTRAINT IF EXISTS '.self::INDEX);
        DB::statement('DROP INDEX IF EXISTS '.self::INDEX);

        DB::statement(
            'CREATE UNIQUE INDEX '.self::INDEX
            .' ON fa_sr_sales_invoices (organization_id, invoice_no)'
            .' WHERE deleted_at IS NULL'
        );
    }

    public function down(): void
    {
        DB::statement('DROP INDEX IF EXISTS '.self::INDEX);

        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->unique(['organization_id', 'invoice_no'], self::INDEX);
        });
    }
};
