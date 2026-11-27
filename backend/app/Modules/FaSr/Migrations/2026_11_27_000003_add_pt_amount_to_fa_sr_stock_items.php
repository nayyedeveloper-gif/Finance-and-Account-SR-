<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->decimal('pt_amount', 18, 2)->nullable()->after('closing_gram');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_stock_items', function (Blueprint $table) {
            $table->dropColumn('pt_amount');
        });
    }
};
