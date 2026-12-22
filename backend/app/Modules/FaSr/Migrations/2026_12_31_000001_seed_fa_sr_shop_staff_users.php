<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Seed a staff login for every ဆိုင်အမှတ်(N) shop branch — the original
 * users migration only created staff for the first four shops. Idempotent:
 * a shop number is skipped when its staff email or its branch already has
 * a staff user.
 */
return new class extends Migration
{
    public function up(): void
    {
        $password = Hash::make('password123');
        $now = now();

        foreach (DB::table('organizations')->pluck('id') as $orgId) {
            $branches = DB::table('branches')
                ->where('organization_id', $orgId)
                ->whereNull('deleted_at')
                ->orderBy('created_at')
                ->orderBy('name')
                ->get(['id', 'name', 'mtl_shop_no']);

            // First branch claiming each shop number wins.
            $shopOf = [];
            foreach ($branches as $branch) {
                $num = $this->shopNumber(
                    trim((string) ($branch->mtl_shop_no ?: $branch->name))
                );
                if ($num !== null) {
                    $shopOf[$num] ??= $branch;
                }
            }
            ksort($shopOf);

            foreach ($shopOf as $num => $branch) {
                $already = DB::table('fa_sr_users')
                    ->where('organization_id', $orgId)
                    ->where(function ($q) use ($num, $branch) {
                        $q->where('email', "staff{$num}@goldshop.com")
                            ->orWhere('branch_id', $branch->id);
                    })
                    ->exists();
                if ($already) {
                    continue;
                }

                $label = trim((string) ($branch->mtl_shop_no ?: $branch->name))
                    ?: 'ဆိုင်အမှတ်-'.$this->myanmarDigit($num);

                DB::table('fa_sr_users')->insert([
                    'id' => (string) Str::uuid(),
                    'organization_id' => $orgId,
                    'name' => "{$label} Staff",
                    'email' => "staff{$num}@goldshop.com",
                    'password' => $password,
                    'role' => 'staff',
                    'branch_id' => $branch->id,
                    'is_active' => true,
                    'created_at' => $now->copy()->addSeconds($num),
                    'updated_at' => $now->copy()->addSeconds($num),
                ]);
            }
        }
    }

    public function down(): void
    {
        DB::table('fa_sr_users')->where('role', 'staff')->delete();
    }

    /** Extract the shop number from a ဆိုင်အမှတ်(N) / ဆိုင်အမှတ်-N label. */
    private function shopNumber(string $label): ?int
    {
        if (! preg_match('/ဆိုင်အမှတ်[^၀-၉0-9]*([၀-၉0-9]+)/u', $label, $m)) {
            return null;
        }

        return (int) strtr($m[1], [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
    }

    private function myanmarDigit(int $n): string
    {
        $map = ['၀', '၁', '၂', '၃', '၄', '၅', '၆', '၇', '၈', '၉'];

        return collect(str_split((string) $n))
            ->map(fn ($d) => $map[(int) $d] ?? $d)
            ->implode('');
    }
};
