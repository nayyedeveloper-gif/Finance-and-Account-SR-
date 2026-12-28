<?php

namespace App\Modules\FaSr\Support;

/**
 * Myanmar traditional gold weight conversion, matching the Gold Stock workbook.
 * 1 kyat = 16.329 gram, 1 kyat = 16 pe, 1 pe = 8 ywe.
 */
final class GoldWeight
{
    private const GRAM_PER_KYAT = 16.329;

    /**
     * Gram from kyat/pe/ywe parts: ((((ywe/8)+pe)/16)+kyat)*16.329.
     * Null when all parts are null (blank row), else missing parts count as 0.
     */
    public static function gramOf(?float $kyat, ?float $pe, ?float $ywe): ?float
    {
        if ($kyat === null && $pe === null && $ywe === null) {
            return null;
        }

        return (((($ywe ?? 0) / 8) + ($pe ?? 0)) / 16 + ($kyat ?? 0)) * self::GRAM_PER_KYAT;
    }

    /** Kyat total (decimal) from kyat/pe/ywe parts. Null when all null. */
    public static function kyatTotalOf(?float $kyat, ?float $pe, ?float $ywe): ?float
    {
        if ($kyat === null && $pe === null && $ywe === null) {
            return null;
        }

        return (((($ywe ?? 0) / 8) + ($pe ?? 0)) / 16 + ($kyat ?? 0));
    }

    /**
     * Replace a gram that is only the 3- or 4-decimal rounding of the
     * kyat/pe/ywe conversion. A manually entered gram stays unchanged.
     */
    public static function restoreRoundedGram(?float $stored, ?float $exact): ?float
    {
        if ($exact === null) {
            return $stored;
        }
        if ($stored === null) {
            return $exact;
        }
        if (abs($stored - round($exact, 3)) < 0.000001 || abs($stored - round($exact, 4)) < 0.000001) {
            return $exact;
        }

        return $stored;
    }

    /** Total weight expressed in pe (gram → kyat → ×16). Null-safe. */
    public static function peTotalOf(?float $gram): ?float
    {
        if ($gram === null) {
            return null;
        }

        return $gram / self::GRAM_PER_KYAT * 16;
    }

    /**
     * Split gram into [kyat, pe, ywe] with Excel TRUNC semantics
     * (truncation toward zero — works for negative adjustment weights too).
     *
     * @return array{kyat: int, pe: int, ywe: float}|null
     */
    public static function decompose(?float $gram): ?array
    {
        if ($gram === null) {
            return null;
        }

        $kyatTotal = $gram / self::GRAM_PER_KYAT;
        $kyat = (int) $kyatTotal;
        $peTotal = ($kyatTotal - $kyat) * 16;
        $pe = (int) $peTotal;
        $ywe = ($peTotal - $pe) * 8;

        return ['kyat' => $kyat, 'pe' => $pe, 'ywe' => $ywe];
    }
}
