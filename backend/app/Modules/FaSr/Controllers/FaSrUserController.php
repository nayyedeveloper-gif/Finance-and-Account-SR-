<?php

namespace App\Modules\FaSr\Controllers;

use App\Modules\Core\Models\Branch;
use App\Modules\FaSr\Models\FaSrUser;
use App\Modules\FaSr\Support\StaffStockBranch;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class FaSrUserController extends Controller
{
    public function __construct(private OrganizationContext $context) {}

    public function index(Request $request)
    {
        $query = $this->orgQuery()->with(['branch:id,name,code,mtl_shop_no']);

        if ($request->filled('search')) {
            $search = trim((string) $request->query('search'));
            $query->where(function ($q) use ($search) {
                $q->where('name', 'like', "%{$search}%")
                    ->orWhere('email', 'like', "%{$search}%");
            });
        }

        if ($request->filled('role') && $request->query('role') !== 'all') {
            $query->where('role', $request->query('role'));
        }

        if ($request->filled('status') && $request->query('status') !== 'all') {
            $active = $request->query('status') === 'active';
            $query->where('is_active', $active);
        }

        $locked = StaffStockBranch::lockedId($request);
        $branchFilter = $locked ?: $request->query('branch_id');
        if (! $locked && $branchFilter === 'all_branches') {
            $query->whereNull('branch_id')->where('role', FaSrUser::ROLE_ADMINISTRATOR);
        } elseif ($branchFilter && $branchFilter !== 'all') {
            $query->where('branch_id', $branchFilter);
        }

        // Sort shop staff by their ဆိုင်အမှတ်(N) number — plain name order
        // would put ၁၀ before ၉.
        $rows = $query->get()
            ->sortBy(fn (FaSrUser $u) => [
                $u->role === FaSrUser::ROLE_ADMINISTRATOR ? 0 : 1,
                $this->shopNumber($u) ?? PHP_INT_MAX,
                $u->name,
            ])
            ->values()
            ->map(fn (FaSrUser $u) => $this->serialize($u));

        return response()->json([
            'success' => true,
            'data' => $rows,
        ]);
    }

    public function show(string $id)
    {
        $row = $this->orgQuery()->with(['branch:id,name,code,mtl_shop_no'])->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($row),
        ]);
    }

    public function store(Request $request)
    {
        $orgId = $this->context->organizationId();
        $payload = $this->validatePayload($request, $orgId, null, true);

        $row = FaSrUser::create([
            ...$payload,
            'organization_id' => $orgId,
        ]);

        $row->load(['branch:id,name,code,mtl_shop_no']);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($row),
            'message' => 'User created',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $orgId = $this->context->organizationId();
        $row = $this->orgQuery()->findOrFail($id);
        $payload = $this->validatePayload($request, $orgId, $row->id, false);

        if (! array_key_exists('password', $payload) || $payload['password'] === null || $payload['password'] === '') {
            unset($payload['password']);
        }

        $row->update($payload);
        $row->load(['branch:id,name,code,mtl_shop_no']);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($row->fresh(['branch:id,name,code,mtl_shop_no'])),
            'message' => 'User updated',
        ]);
    }

    public function destroy(string $id)
    {
        $row = $this->orgQuery()->findOrFail($id);

        if ($row->isAdministrator()) {
            return response()->json([
                'success' => false,
                'message' => 'Administrator accounts cannot be deleted',
            ], 422);
        }

        $row->delete();

        return response()->json([
            'success' => true,
            'message' => 'User deleted',
        ]);
    }

    private function orgQuery()
    {
        return FaSrUser::query()
            ->where('organization_id', $this->context->organizationId())
            ->orderByRaw("CASE WHEN role = 'administrator' THEN 0 ELSE 1 END")
            ->orderBy('name');
    }

    /** Shop number from the assigned branch's ဆိုင်အမှတ်(N) label. */
    private function shopNumber(FaSrUser $u): ?int
    {
        $label = (string) ($u->branch?->mtl_shop_no ?: $u->branch?->name ?: $u->name);
        if (! preg_match('/ဆိုင်အမှတ်[^၀-၉0-9]*([၀-၉0-9]+)/u', $label, $m)) {
            return null;
        }

        return (int) strtr($m[1], [
            '၀' => '0', '၁' => '1', '၂' => '2', '၃' => '3', '၄' => '4',
            '၅' => '5', '၆' => '6', '၇' => '7', '၈' => '8', '၉' => '9',
        ]);
    }

    private function validatePayload(Request $request, string $orgId, ?string $ignoreId, bool $requirePassword): array
    {
        $request->merge([
            'name' => trim((string) $request->input('name')),
            'email' => strtolower(trim((string) $request->input('email'))),
            'role' => strtolower(trim((string) $request->input('role'))),
        ]);

        $uniqueEmail = Rule::unique('fa_sr_users', 'email')
            ->where(fn ($q) => $q->where('organization_id', $orgId));
        if ($ignoreId) {
            $uniqueEmail = $uniqueEmail->ignore($ignoreId);
        }

        $passwordRules = $requirePassword
            ? ['required', 'string', 'min:6', 'max:120']
            : ['nullable', 'string', 'min:6', 'max:120'];

        $data = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'email' => ['required', 'email', 'max:190', $uniqueEmail],
            'password' => $passwordRules,
            'role' => ['required', Rule::in([FaSrUser::ROLE_ADMINISTRATOR, FaSrUser::ROLE_STAFF])],
            'branch_id' => ['nullable', 'uuid'],
            'is_active' => ['sometimes', 'boolean'],
        ]);

        if ($data['role'] === FaSrUser::ROLE_ADMINISTRATOR) {
            $data['branch_id'] = null;
        } else {
            if (empty($data['branch_id'])) {
                throw ValidationException::withMessages([
                    'branch_id' => ['Staff users must select a specific branch'],
                ]);
            }

            $exists = Branch::query()
                ->where('organization_id', $orgId)
                ->where('id', $data['branch_id'])
                ->exists();

            if (! $exists) {
                throw ValidationException::withMessages([
                    'branch_id' => ['Selected branch was not found'],
                ]);
            }
        }

        if (! array_key_exists('is_active', $data)) {
            $data['is_active'] = true;
        }

        return $data;
    }

    private function serialize(FaSrUser $user): array
    {
        $branchLabel = null;
        if ($user->isAdministrator() || ! $user->branch_id) {
            $branchLabel = 'အားလုံး';
        } elseif ($user->branch) {
            $branchLabel = trim((string) ($user->branch->mtl_shop_no ?: $user->branch->name)) ?: '—';
        }

        return [
            'id' => $user->id,
            'organization_id' => $user->organization_id,
            'name' => $user->name,
            'email' => $user->email,
            'role' => $user->role,
            'branch_id' => $user->branch_id,
            'branch_name' => $branchLabel,
            'is_active' => (bool) $user->is_active,
            'created_at' => $user->created_at?->toISOString(),
            'updated_at' => $user->updated_at?->toISOString(),
        ];
    }
}
