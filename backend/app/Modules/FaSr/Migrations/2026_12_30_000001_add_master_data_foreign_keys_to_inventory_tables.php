<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    private const LINKS = [
        'fa_sr_diamond_inventories' => [
            'item_category_id' => 'fa_sr_item_categories',
            'smith_id' => 'fa_sr_smith_names',
            'density_id' => 'fa_sr_densities',
            'item_type_id' => 'fa_sr_item_types',
            'production_type_id' => 'fa_sr_production_types',
        ],
        'fa_sr_platinum_inventories' => [
            'item_category_id' => 'fa_sr_item_categories',
            'smith_id' => 'fa_sr_smith_names',
            'density_id' => 'fa_sr_densities',
            'item_type_id' => 'fa_sr_item_types',
            'production_type_id' => 'fa_sr_production_types',
            'colour_type_id' => 'fa_sr_color_types',
        ],
        'fa_sr_gold_inventories' => [
            'item_category_id' => 'fa_sr_item_categories',
            'smith_id' => 'fa_sr_smith_names',
            'density_id' => 'fa_sr_densities',
            'item_type_id' => 'fa_sr_item_types',
            'production_type_id' => 'fa_sr_production_types',
            'colour_type_id' => 'fa_sr_color_types',
        ],
    ];

    public function up(): void
    {
        foreach (self::LINKS as $inventoryTable => $links) {
            Schema::table($inventoryTable, function (Blueprint $table) use ($links): void {
                foreach ($links as $column => $masterTable) {
                    $table->uuid($column)->nullable()->index();
                    $table->foreign($column)
                        ->references('id')
                        ->on($masterTable)
                        ->nullOnDelete();
                }
            });
        }
    }

    public function down(): void
    {
        foreach (self::LINKS as $inventoryTable => $links) {
            Schema::table($inventoryTable, function (Blueprint $table) use ($links): void {
                foreach (array_keys($links) as $column) {
                    $table->dropForeign([$column]);
                    $table->dropIndex([$column]);
                    $table->dropColumn($column);
                }
            });
        }
    }
};
