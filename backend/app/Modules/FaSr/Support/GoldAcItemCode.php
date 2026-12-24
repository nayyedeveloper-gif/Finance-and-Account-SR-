<?php

namespace App\Modules\FaSr\Support;

use App\Modules\FaSr\Models\GoldAcInventory;
use Carbon\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Hidden AC Gold item codes: ACG-{YYMMDD}-{SEQ}, unique per organization.
 * No branch segment.
 */
final class GoldAcItemCode
{
    public const PREFIX = 'ACG';

    public static function next(string $organizationId, mixed $date = null): string
    {
        $ymd = self::ymd($date);
        $prefix = self::PREFIX.'-'.$ymd.'-';

        $codes = GoldAcInventory::withTrashed()
            ->where('organization_id', $organizationId)
            ->where('item_code', 'like', $prefix.'%')
            ->lockForUpdate()
            ->pluck('item_code');

        $max = 0;
        foreach ($codes as $code) {
            $seq = (int) substr((string) $code, strlen($prefix));
            if ($seq > $max) {
                $max = $seq;
            }
        }

        return $prefix.str_pad((string) ($max + 1), 4, '0', STR_PAD_LEFT);
    }

    public static function assignIfBlank(GoldAcInventory $row): void
    {
        if (trim((string) ($row->item_code ?? '')) !== '') {
            return;
        }
        $orgId = (string) $row->organization_id;
        if ($orgId === '') {
            return;
        }
        $row->item_code = self::next($orgId, $row->register_date);
    }

    /** Assign ACG codes to rows that are blank or duplicated in the org. */
    public static function backfill(): void
    {
        $orgIds = DB::table('fa_sr_gold_ac_inventories')
            ->select('organization_id')
            ->distinct()
            ->pluck('organization_id');

        foreach ($orgIds as $orgId) {
            $rows = DB::table('fa_sr_gold_ac_inventories')
                ->where('organization_id', $orgId)
                ->orderBy('created_at')
                ->orderBy('id')
                ->get(['id', 'item_code', 'register_date', 'created_at']);

            $seen = [];
            foreach ($rows as $row) {
                $code = trim((string) ($row->item_code ?? ''));
                $duplicate = $code !== '' && isset($seen[$code]);
                if ($code !== '' && ! $duplicate) {
                    $seen[$code] = true;
                    continue;
                }
                $next = self::next((string) $orgId, $row->register_date ?: $row->created_at);
                DB::table('fa_sr_gold_ac_inventories')->where('id', $row->id)->update([
                    'item_code' => $next,
                    'updated_at' => now(),
                ]);
                $seen[$next] = true;
            }
        }
    }

    private static function ymd(mixed $date): string
    {
        if ($date instanceof \DateTimeInterface) {
            return Carbon::instance(\DateTimeImmutable::createFromInterface($date))
                ->timezone('Asia/Yangon')
                ->format('ymd');
        }
        $raw = trim((string) ($date ?? ''));
        if ($raw !== '') {
            try {
                return Carbon::parse($raw, 'Asia/Yangon')->format('ymd');
            } catch (\Throwable) {
                // fall through to today
            }
        }

        return now('Asia/Yangon')->format('ymd');
    }
}
