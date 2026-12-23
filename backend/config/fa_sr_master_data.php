<?php

return [
    'metals' => [
        'diamond' => [
            'fields' => [
                'item_category' => ['table' => 'fa_sr_item_categories', 'foreign_key' => 'item_category_id'],
                'smith_name' => ['table' => 'fa_sr_smith_names', 'foreign_key' => 'smith_id'],
                'density' => ['table' => 'fa_sr_densities', 'prefix' => 'prefix', 'foreign_key' => 'density_id'],
                'item_type' => ['table' => 'fa_sr_item_types', 'foreign_key' => 'item_type_id'],
                'production_type' => ['table' => 'fa_sr_production_types', 'foreign_key' => 'production_type_id'],
            ],
        ],
        'platinum' => [
            'fields' => [
                'item_category' => ['table' => 'fa_sr_item_categories', 'foreign_key' => 'item_category_id'],
                'smith_name' => ['table' => 'fa_sr_smith_names', 'foreign_key' => 'smith_id'],
                'density' => ['table' => 'fa_sr_densities', 'prefix' => 'prefix', 'foreign_key' => 'density_id'],
                'item_type' => ['table' => 'fa_sr_item_types', 'foreign_key' => 'item_type_id'],
                'production_type' => ['table' => 'fa_sr_production_types', 'foreign_key' => 'production_type_id'],
                'colour_type' => ['table' => 'fa_sr_color_types', 'foreign_key' => 'colour_type_id'],
            ],
        ],
        'gold' => [
            'fields' => [
                'item_category' => ['table' => 'fa_sr_item_categories', 'foreign_key' => 'item_category_id'],
                'smith_name' => ['table' => 'fa_sr_smith_names', 'foreign_key' => 'smith_id'],
                'density' => ['table' => 'fa_sr_densities', 'prefix' => 'prefix', 'foreign_key' => 'density_id'],
                'item_type' => ['table' => 'fa_sr_item_types', 'foreign_key' => 'item_type_id'],
                'production_type' => ['table' => 'fa_sr_production_types', 'foreign_key' => 'production_type_id'],
                'colour_type' => ['table' => 'fa_sr_color_types', 'foreign_key' => 'colour_type_id'],
            ],
        ],
        'gold_ac' => [
            'fields' => [
                'item_group' => ['table' => 'fa_sr_item_groups', 'foreign_key' => 'item_group_id'],
                'item_type' => ['table' => 'fa_sr_item_types', 'foreign_key' => 'item_type_id'],
                'item_category' => ['table' => 'fa_sr_item_categories', 'foreign_key' => 'item_category_id'],
                'density' => ['table' => 'fa_sr_densities', 'prefix' => 'prefix', 'foreign_key' => 'density_id'],
            ],
        ],
        'gold_nk' => [
            'fields' => [
                'item_group' => ['table' => 'fa_sr_item_groups', 'foreign_key' => 'item_group_id'],
                'item_type' => ['table' => 'fa_sr_item_types', 'foreign_key' => 'item_type_id'],
                'item_category' => ['table' => 'fa_sr_item_categories', 'foreign_key' => 'item_category_id'],
                'density' => ['table' => 'fa_sr_densities', 'prefix' => 'prefix', 'foreign_key' => 'density_id'],
                'smith_name' => ['table' => 'fa_sr_smith_names', 'foreign_key' => 'smith_id'],
                'production_type' => ['table' => 'fa_sr_production_types', 'foreign_key' => 'production_type_id'],
            ],
        ],
    ],
];
