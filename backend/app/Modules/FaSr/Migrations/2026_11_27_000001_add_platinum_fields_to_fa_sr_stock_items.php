<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->string('colour', 80)->nullable()->after('item_type');
            $table->decimal('repair', 14, 6)->nullable()->after('gram');
            $table->decimal('repair_finish_gram', 14, 6)->nullable()->after('repair');
            $table->string('rang', 80)->nullable()->after('branch_prefix');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->dropColumn(['colour', 'repair', 'repair_finish_gram', 'rang']);
        });
    }
};
