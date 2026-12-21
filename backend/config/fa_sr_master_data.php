<?php

return [
    'metals' => [
        'diamond' => [
            'fields' => [
                'item_category' => ['table' => 'fa_sr_item_categories'],
                'smith_name' => ['table' => 'fa_sr_smith_names'],
                'density' => ['table' => 'fa_sr_densities', 'prefix' => 'prefix'],
                'item_type' => ['table' => 'fa_sr_item_types'],
                'production_type' => ['table' => 'fa_sr_production_types'],
            ],
        ],
        'platinum' => [
            'fields' => [
                'item_category' => ['table' => 'fa_sr_item_categories'],
                'smith_name' => ['table' => 'fa_sr_smith_names'],
                'density' => ['table' => 'fa_sr_densities', 'prefix' => 'prefix'],
                'item_type' => ['table' => 'fa_sr_item_types'],
                'production_type' => ['table' => 'fa_sr_production_types'],
                'colour_type' => ['table' => 'fa_sr_color_types'],
            ],
        ],
        'gold' => [
            'fields' => [
                'item_category' => ['table' => 'fa_sr_item_categories'],
                'smith_name' => ['table' => 'fa_sr_smith_names'],
                'density' => ['table' => 'fa_sr_densities', 'prefix' => 'prefix'],
                'item_type' => ['table' => 'fa_sr_item_types'],
                'production_type' => ['table' => 'fa_sr_production_types'],
                'colour_type' => ['table' => 'fa_sr_color_types'],
            ],
        ],
    ],
];
