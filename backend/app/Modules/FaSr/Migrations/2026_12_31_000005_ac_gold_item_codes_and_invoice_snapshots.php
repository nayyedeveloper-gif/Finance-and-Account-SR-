<?php

use App\Modules\FaSr\Support\GoldAcItemCode;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('fa_sr_gold_ac_inventories')) {
            GoldAcItemCode::backfill();

            Schema::table('fa_sr_gold_ac_inventories', function (Blueprint $table) {
                $table->unique(['organization_id', 'item_code'], 'fa_sr_gold_ac_inventories_org_item_code_unique');
            });
        }

        if (Schema::hasTable('fa_sr_sales_invoices')) {
            Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
                if (! Schema::hasColumn('fa_sr_sales_invoices', 'display_label')) {
                    $table->string('display_label', 160)->nullable()->after('item_code');
                }
                if (! Schema::hasColumn('fa_sr_sales_invoices', 'density_prefix')) {
                    $table->string('density_prefix', 40)->nullable()->after('density');
                }
                if (! Schema::hasColumn('fa_sr_sales_invoices', 'gold_price')) {
                    $table->decimal('gold_price', 18, 2)->nullable()->after('gold_rate');
                }
            });
        }
    }

    public function down(): void
    {
        if (Schema::hasTable('fa_sr_gold_ac_inventories')) {
            Schema::table('fa_sr_gold_ac_inventories', function (Blueprint $table) {
                $table->dropUnique('fa_sr_gold_ac_inventories_org_item_code_unique');
            });
        }

        if (Schema::hasTable('fa_sr_sales_invoices')) {
            Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
                foreach (['display_label', 'density_prefix', 'gold_price'] as $column) {
                    if (Schema::hasColumn('fa_sr_sales_invoices', $column)) {
                        $table->dropColumn($column);
                    }
                }
            });
        }
    }
};
