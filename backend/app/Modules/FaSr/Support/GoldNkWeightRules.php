<?php

namespace App\Modules\FaSr\Support;

/**
 * Validation rules for Shan Shan NK Gold inventory numeric columns.
 * P < 16, Y < 8, non-negative weights / quantities / prices.
 */
final class GoldNkWeightRules
{
    public const MAX_18_4 = '99999999999999';

    public const MAX_18_2 = '9000000000000000.00';

    /** @return array<string, array<int, string>> */
    public static function inventory(): array
    {
        return [
            'original_k' => ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_4],
            'original_p' => ['nullable', 'numeric', 'min:0', 'lt:16', 'max:15.9999'],
            'original_y' => ['nullable', 'numeric', 'min:0', 'lt:8', 'max:7.9999'],
            'gold_price' => ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_2],
            'pan_theim_fee' => ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_2],
            'let_khar_fee' => ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_2],
            'let_lee_fee' => ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_2],
            'purchase_amount' => ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_2],
            'opening_qty' => ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_4],
            'purchase_qty' => ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_4],
            'out_qty' => ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_4],
        ];
    }
}
