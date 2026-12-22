<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_users', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('name', 160);
            $table->string('email', 190);
            $table->string('password');
            $table->string('role', 32); // administrator | staff
            $table->uuid('branch_id')->nullable()->index();
            $table->boolean('is_active')->default(true);
            $table->timestamps();

            $table->unique(['organization_id', 'email']);
        });

        $password = Hash::make('password123');
        $now = now();

        foreach (DB::table('organizations')->pluck('id') as $orgId) {
            $branches = DB::table('branches')
                ->where('organization_id', $orgId)
                ->whereNull('deleted_at')
                ->orderBy('created_at')
                ->orderBy('name')
                ->get(['id', 'name', 'mtl_shop_no']);

            // First branch claiming each ဆိုင်အမှတ်(N) shop number —
            // shops are numbered by their label, not by list position.
            $shopBranches = [];
            foreach ($branches as $branch) {
                $num = $this->shopNumber(
                    trim((string) ($branch->mtl_shop_no ?: $branch->name))
                );
                if ($num !== null) {
                    $shopBranches[$num] ??= $branch;
                }
            }
            ksort($shopBranches);

            if (count($shopBranches) === 0) {
                $shopBranches = $branches->take(4)->values()->all();
            }

            DB::table('fa_sr_users')->insert([
                'id' => (string) Str::uuid(),
                'organization_id' => $orgId,
                'name' => 'Administrator',
                'email' => 'admin@goldshop.com',
                'password' => $password,
                'role' => 'administrator',
                'branch_id' => null,
                'is_active' => true,
                'created_at' => $now,
                'updated_at' => $now,
            ]);

            $pos = 0;
            foreach ($shopBranches as $num => $branch) {
                $pos++;
                // Shops parsed from labels keep their real number
                // (staff5@… = ဆိုင်အမှတ်-၅); unlabelled fallbacks count up.
                $n = is_int($num) ? $num : $pos;
                $mm = $this->myanmarDigit($n);
                $label = trim((string) ($branch->mtl_shop_no ?: $branch->name))
                    ?: "ဆိုင်အမှတ်({$mm})";

                DB::table('fa_sr_users')->insert([
                    'id' => (string) Str::uuid(),
                    'organization_id' => $orgId,
                    'name' => "{$label} Staff",
                    'email' => "staff{$n}@goldshop.com",
                    'password' => $password,
                    'role' => 'staff',
                    'branch_id' => $branch->id,
                    'is_active' => true,
                    'created_at' => $now->copy()->addSeconds($n),
                    'updated_at' => $now->copy()->addSeconds($n),
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_users');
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
