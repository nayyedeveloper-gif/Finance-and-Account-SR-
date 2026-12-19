<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Journals stay on the Journal sheet. They are not Cash Book or
 * Director Office Book entries, and Book Type is no longer stored.
 */
return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('fa_sr_ledger_entries')) {
            DB::table('fa_sr_ledger_entries')->where('source_type', 'journal')->delete();
        }

        if (Schema::hasTable('fa_sr_journals') && Schema::hasColumn('fa_sr_journals', 'book_target')) {
            Schema::table('fa_sr_journals', function (Blueprint $table) {
                $table->dropColumn('book_target');
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('fa_sr_journals') && ! Schema::hasColumn('fa_sr_journals', 'book_target')) {
            Schema::table('fa_sr_journals', function (Blueprint $table) {
                $table->string('book_target', 30)->default('cash_book')->index();
            });
        }
    }
};
