<?php

use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Role;
use App\Modules\Auth\Models\User;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;

/**
 * Create real login accounts (core `users`) for the ဆိုင်အမှတ်(N) shop
 * staff previously seeded into fa_sr_users. Each account is bound to its
 * shop branch so the branch lock applies automatically on login, and gets
 * the "Finance HO & Bank" role carrying every fa_sr.* permission except
 * user management. Idempotent: existing emails/usernames are reused.
 */
return new class extends Migration
{
    public function up(): void
    {
        $password = Hash::make('password123');
        $now = now();

        foreach (DB::table('organizations')->pluck('id') as $orgId) {
            $role = Role::firstOrCreate(
                ['organization_id' => $orgId, 'name' => 'Finance HO & Bank'],
                [
                    'display_name' => 'Finance ( HO & Bank )',
                    'is_system' => true,
                    'sort_order' => 6,
                ]
            );

            // All fa_sr permissions except user management.
            $permIds = Permission::where('name', 'like', 'fa_sr.%')
                ->where('name', 'not like', 'fa_sr.users.%')
                ->pluck('id');
            $role->permissions()->syncWithoutDetaching($permIds);

            $assignedBy = User::where('organization_id', $orgId)
                ->where('is_super_admin', true)
                ->value('id');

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
                $label = trim((string) ($branch->mtl_shop_no ?: $branch->name))
                    ?: 'ဆိုင်အမှတ်-'.$this->myanmarDigit($num);

                $user = User::where('organization_id', $orgId)
                    ->where('email', "staff{$num}@goldshop.com")
                    ->first()
                    ?? User::where('organization_id', $orgId)
                        ->where('username', "staff{$num}")
                        ->first();

                if (! $user) {
                    $user = new User();
                    $user->id = (string) Str::uuid();
                    $user->organization_id = $orgId;
                    $user->username = "staff{$num}";
                    $user->email = "staff{$num}@goldshop.com";
                    $user->password = $password;
                    $user->status = 'active';
                    $user->is_super_admin = false;
                }

                $user->name = "{$label} Staff";
                $user->branch_id = $branch->id;
                $user->save();

                DB::table('user_roles')->insertOrIgnore([
                    'user_id' => $user->id,
                    'role_id' => $role->id,
                    'branch_id' => $branch->id,
                    'assigned_by' => $assignedBy ?? $user->id,
                    'assigned_at' => $now,
                ]);
            }
        }
    }

    public function down(): void
    {
        User::where('is_super_admin', false)
            ->where(function ($q) {
                $q->where('username', 'like', 'staff%')
                    ->orWhere('email', 'like', 'staff%@goldshop.com');
            })
            ->delete();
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
