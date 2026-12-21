<?php

namespace App\Modules\FaSr\Support;

use Closure;

/**
 * Normalizes and classifies phone numbers, mirroring
 * frontend/src/modules/fa-sr/phone.ts.
 *
 * Accepted standard shapes after normalization:
 *   - Myanmar local:   0xxxxxxx… (09… mobiles and 0-prefixed landlines)
 *   - International:   +[1-9] followed by 6–14 digits (E.164)
 * Unusual-length digit strings stay storable — the UI asks the clerk to
 * confirm them explicitly — while non-numeric junk is rejected.
 */
class PhoneNumber
{
    /** Myanmar local: 0 + 6–10 digits. */
    private const LOCAL_RE = '/^0\d{6,10}$/';
    /** E.164: + + [1-9] + 6–14 digits. */
    private const E164_RE = '/^\+[1-9]\d{6,14}$/';
    /** Unusual but plausible: digits (optionally one leading +), 4–20 long. */
    private const DIGITS_RE = '/^\+?\d{4,20}$/';

    /**
     * Myanmar digits → ASCII, drop separators, collapse interior `+`,
     * `00…` international prefix → `+…`, bare Myanmar international
     * `95…` → `+95…`. Null for blank input.
     */
    public static function normalize(mixed $raw): ?string
    {
        $v = strtr(trim((string) ($raw ?? '')), [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
        $v = preg_replace('/[^\d+]/', '', $v) ?? '';
        $v = str_starts_with($v, '+')
            ? '+'.str_replace('+', '', substr($v, 1))
            : str_replace('+', '', $v);
        if (str_starts_with($v, '00') && strlen($v) > 2) {
            $v = '+'.substr($v, 2);
        }
        if (preg_match('/^95\d{8,10}$/', $v)) {
            $v = '+'.$v;
        }
        if ($v === '' || $v === '+') {
            return null;
        }

        return mb_substr($v, 0, 40);
    }

    /** Standard shapes only: Myanmar local or E.164. */
    public static function isStandard(?string $normalized): bool
    {
        return $normalized !== null
            && (preg_match(self::LOCAL_RE, $normalized) === 1
                || preg_match(self::E164_RE, $normalized) === 1);
    }

    /** Anything worth storing: standard shapes or unusual digit strings. */
    public static function isAcceptable(?string $normalized): bool
    {
        return $normalized !== null
            && preg_match(self::DIGITS_RE, $normalized) === 1;
    }

    /**
     * Laravel closure rule: reject values that normalize to something that
     * is not even a digit string (letters, stray symbols, etc).
     */
    public static function rule(): Closure
    {
        return function (string $attribute, mixed $value, Closure $fail): void {
            if ($value === null || $value === '') {
                return;
            }
            if (! self::isAcceptable((string) $value)) {
                $fail('The :attribute must be a valid phone number (e.g. 09xxxxxxxxx or +959xxxxxxxxx).');
            }
        };
    }
}
