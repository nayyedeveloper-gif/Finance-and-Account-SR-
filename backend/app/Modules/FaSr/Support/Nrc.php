<?php

namespace App\Modules\FaSr\Support;

/**
 * Normalizes NRC input into the stored Burmese form, mirroring
 * frontend/src/modules/fa-sr/nrc-data.ts → normalizeBurmeseNrc.
 *
 * "12/TAMANA(N)123456" → "၁၂/တမန(နိုင်)၁၂၃၄၅၆"
 */
class Nrc
{
    private const CITIZEN_EN_TO_MM = [
        'n' => 'နိုင်',
        'e' => 'ဧည့်',
        'p' => 'ပြု',
        't' => 'သာသနာ',
        'y' => 'ယာယီ',
        's' => 'စ',
    ];

    private const EN_DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
    private const MM_DIGITS = ['၀', '၁', '၂', '၃', '၄', '၅', '၆', '၇', '၈', '၉'];

    private static ?array $townships = null;

    public static function normalizeBurmese(?string $raw): ?string
    {
        $v = trim((string) ($raw ?? ''));
        if ($v === '') {
            return null;
        }

        $v = preg_replace_callback(
            '/[(（]\s*([nNeEpPtTyYsS])\s*[)）]/u',
            fn (array $m) => '('.self::CITIZEN_EN_TO_MM[mb_strtolower($m[1])].')',
            $v
        );

        self::$townships ??= require dirname(__DIR__).'/Data/nrc-township-map.php';
        $v = preg_replace_callback(
            '/[A-Za-z]+/u',
            fn (array $m) => self::$townships[mb_strtolower($m[0])] ?? $m[0],
            $v
        );

        return str_replace(self::EN_DIGITS, self::MM_DIGITS, $v);
    }
}
