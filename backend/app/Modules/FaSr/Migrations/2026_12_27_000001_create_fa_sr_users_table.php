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
                ->orderBy('created_at')
                ->orderBy('name')
                ->get(['id', 'name', 'mtl_shop_no']);

            // Prefer shops matching ဆိုင်အမှတ်(N) / ဆိုင်အမှတ် (N)
            $shopBranches = [];
            foreach ([1, 2, 3, 4] as $n) {
                $mm = $this->myanmarDigit($n);
                $patterns = [
                    "ဆိုင်အမှတ်({$mm})",
                    "ဆိုင်အမှတ် ({$mm})",
                    "ဆိုင်အမှတ်-{$mm}",
                    "ဆိုင်အမှတ် {$mm}",
                ];
                $match = $branches->first(function ($b) use ($patterns) {
                    $label = trim((string) ($b->mtl_shop_no ?: $b->name));

                    return in_array($label, $patterns, true);
                });
                if ($match) {
                    $shopBranches[] = $match;
                }
            }

            if (count($shopBranches) < 4) {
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

            foreach ($shopBranches as $i => $branch) {
                $n = $i + 1;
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

    private function myanmarDigit(int $n): string
    {
        $map = ['၀', '၁', '၂', '၃', '၄', '၅', '၆', '၇', '၈', '၉'];

        return collect(str_split((string) $n))
            ->map(fn ($d) => $map[(int) $d] ?? $d)
            ->implode('');
    }
};
