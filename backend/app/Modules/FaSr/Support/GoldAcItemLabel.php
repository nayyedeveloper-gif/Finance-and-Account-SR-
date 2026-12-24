<?php

namespace App\Modules\FaSr\Support;

/**
 * Customer-facing AC Gold piece label from kyat/pe/ywe.
 * Omits zero units, trims trailing zeros, falls back to AC အပိုင်း.
 */
final class GoldAcItemLabel
{
    public const FALLBACK = 'AC အပိုင်း';

    public static function of(object|array|null $row): string
    {
        if ($row === null) {
            return self::FALLBACK;
        }
        $k = self::num(is_array($row) ? ($row['original_k'] ?? $row['item_kyat'] ?? null) : ($row->original_k ?? $row->item_kyat ?? null));
        $p = self::num(is_array($row) ? ($row['original_p'] ?? $row['item_pe'] ?? null) : ($row->original_p ?? $row->item_pe ?? null));
        $y = self::num(is_array($row) ? ($row['original_y'] ?? $row['item_ywe'] ?? null) : ($row->original_y ?? $row->item_ywe ?? null));

        return self::fromWeights($k, $p, $y);
    }

    public static function fromWeights(?float $kyat, ?float $pe, ?float $ywe): string
    {
        $parts = [];
        if (self::nonzero($kyat)) {
            $parts[] = self::format($kyat).' ကျပ်';
        }
        if (self::nonzero($pe)) {
            $parts[] = self::format($pe).' ပဲ';
        }
        if (self::nonzero($ywe)) {
            $parts[] = self::format($ywe).' ရွေး';
        }
        if ($parts === []) {
            return self::FALLBACK;
        }

        return 'AC ('.implode(' ', $parts).')';
    }

    private static function num(mixed $value): ?float
    {
        if ($value === null || $value === '') {
            return null;
        }

        return is_numeric($value) ? (float) $value : null;
    }

    private static function nonzero(?float $value): bool
    {
        return $value !== null && abs($value) > 1e-9;
    }

    private static function format(float $value): string
    {
        $trimmed = rtrim(rtrim(number_format($value, 4, '.', ''), '0'), '.');

        return $trimmed === '-0' ? '0' : $trimmed;
    }
}
