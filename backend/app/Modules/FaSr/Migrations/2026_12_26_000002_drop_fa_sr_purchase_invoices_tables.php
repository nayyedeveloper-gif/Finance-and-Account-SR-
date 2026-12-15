<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\Schema;

/**
 * The legacy Purchase Invoices module is superseded by Purchase Vouchers
 * (customer Return / Return Old / Repurchase). Drop its tables and any
 * ledger rows it posted.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('fa_sr_purchase_invoice_payments');
        Schema::dropIfExists('fa_sr_purchase_invoices');

        if (Schema::hasTable('fa_sr_ledger_entries')) {
            \Illuminate\Support\Facades\DB::table('fa_sr_ledger_entries')
                ->where('source_type', 'purchase_invoice')
                ->delete();
        }
    }

    public function down(): void
    {
        // Old module was dropped intentionally — no rollback.
    }
};
