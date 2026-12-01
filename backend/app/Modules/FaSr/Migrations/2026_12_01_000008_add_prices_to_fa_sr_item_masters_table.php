<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_item_masters', function (Blueprint $table) {
            // Excel Diamond Inventory "Original Price" → GIA Detail ဘေးစိန်ဖိုး
            $table->decimal('original_price', 18, 2)->nullable()->after('total_gram');
            // Used by Diamond Adjustment Original Amount until inventory wiring
            $table->decimal('ready_to_sale_price', 18, 2)->nullable()->after('original_price');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_item_masters', function (Blueprint $table) {
            $table->dropColumn(['original_price', 'ready_to_sale_price']);
        });
    }
};
