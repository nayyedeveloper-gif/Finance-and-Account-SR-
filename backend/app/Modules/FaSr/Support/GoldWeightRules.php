<?php

namespace App\Modules\FaSr\Support;

/**
 * Validation rules for existing Gold inventory numeric columns. Caps stay
 * within DECIMAL(18,4) / DECIMAL(18,2) and below PHP's imprecise float edge.
 */
final class GoldWeightRules
{
    public const MAX_18_4 = '99999999999999';

    public const MAX_18_2 = '9000000000000000.00';

    /** @return array<string, array<int, string>> */
    public static function inventory(): array
    {
        $weight = ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_4];
        $pe = ['nullable', 'numeric', 'min:0', 'lt:16', 'max:15.9999'];
        $ywe = ['nullable', 'numeric', 'min:0', 'lt:8', 'max:7.9999'];
        $amount = ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_2];
        $quantity = ['nullable', 'numeric', 'min:0', 'max:'.self::MAX_18_4];
        $rules = [];

        foreach (['original_kyat', 'pan_theim_kyat', 'let_khar_kyat', 'let_lee_kyat'] as $field) {
            $rules[$field] = $weight;
        }
        foreach (['original_pe', 'pan_theim_pe', 'let_khar_pe', 'let_lee_pe'] as $field) {
            $rules[$field] = $pe;
        }
        foreach (['original_ywe', 'pan_theim_ywe', 'let_khar_ywe', 'let_lee_ywe'] as $field) {
            $rules[$field] = $ywe;
        }

        // Adjustment gram is intentionally signed; negative adjustments are
        // used to reduce physical weight and must remain valid.
        $rules['adjustment_gram'] = [
            'nullable', 'numeric', 'min:-'.self::MAX_18_4, 'max:'.self::MAX_18_4,
        ];

        foreach (['gem_opening'] as $field) {
            $rules[$field] = $weight;
        }
        foreach (['pan_theim_fee', 'let_khar_fee', 'let_lee_fee', 'gem_amount', 'plate_fee', 'gold_price'] as $field) {
            $rules[$field] = $amount;
        }
        foreach (['opening_qty', 'purchase_qty', 'transfer_in_qty', 'transfer_out_qty', 'out_qty'] as $field) {
            $rules[$field] = $quantity;
        }

        return $rules;
    }
}
