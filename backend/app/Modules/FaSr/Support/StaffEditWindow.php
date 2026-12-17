<?php

namespace App\Modules\FaSr\Support;

use Carbon\Carbon;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Staff may edit a record through the calendar day after it was created
 * (created on the 17th → editable all of the 18th; locked from the 19th).
 * Super-admins are unrestricted.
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
        $user = $request->user();
        if (! $user || $user->is_super_admin) {
            return true;
        }
        if ($createdAt === null || $createdAt === '') {
            return true;
        }
        $tz = (string) config('app.timezone', 'UTC');
        $last = Carbon::parse(self::lastEditableDate($createdAt))->timezone($tz)->startOfDay();
        $today = Carbon::now($tz)->startOfDay();

        return $today->lte($last);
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
