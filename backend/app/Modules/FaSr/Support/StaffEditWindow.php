<?php

namespace App\Modules\FaSr\Support;

use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Staff edit/delete time window (disabled — access is governed by permissions only).
 */
final class StaffEditWindow
{
    /** Last calendar day (Y-m-d) the record remains editable for staff. */
    public static function lastEditableDate(Carbon|string|null $createdAt): ?string
    {
        if ($createdAt === null || $createdAt === '') {
            return null;
        }
        $tz = (string) config('app.timezone', 'UTC');

        return Carbon::parse($createdAt)
            ->timezone($tz)
            ->startOfDay()
            ->addDay()
            ->toDateString();
    }

    public static function isEditable(Request $request, Carbon|string|null $createdAt): bool
    {
        return (bool) $request->user();
    }

    /** Abort with a validation error when the staff edit window has closed. */
    public static function assertEditable(Request $request, Carbon|string|null $createdAt): void
    {
        if (self::isEditable($request, $createdAt)) {
            return;
        }
        $until = self::lastEditableDate($createdAt);
        throw ValidationException::withMessages([
            'edit_window' => [
                $until
                    ? "Staff can no longer edit this record. Editing was available until {$until}."
                    : 'Staff can no longer edit this record.',
            ],
        ]);
    }
}
