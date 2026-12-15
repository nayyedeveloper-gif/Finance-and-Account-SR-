<?php

namespace App\Modules\Auth\Controllers;

use App\Modules\Auth\Services\AuthService;
use App\Modules\Auth\Services\PermissionService;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

class AuthController extends Controller
{
    public function __construct(
        private AuthService $authService,
        private PermissionService $permissionService
    ) {}

    public function login(Request $request)
    {
        $result = $this->authService->login($request);

        return response()->json([
            'success' => true,
            'data' => [
                'user' => [
                    'id' => $result['user']->id,
                    'name' => $result['user']->name,
                    'email' => $result['user']->email,
                    'username' => $result['user']->username,
                    'is_super_admin' => $result['user']->is_super_admin,
                    'organization_id' => $result['user']->organization_id,
                    'branch_id' => $result['user']->branch_id,
                    'branch_scope' => $result['user']->branch_scope ?? 'ALL',
                ],
                'token' => $result['token'],
            ],
            'message' => 'Login successful',
        ]);
    }

    public function logout(Request $request)
    {
        $this->authService->logout($request->user());

        return response()->json([
            'success' => true,
            'message' => 'Logout successful',
        ]);
    }

    public function me(Request $request)
    {
        $user = $request->user();
        $user->load(['directModules', 'directSections']);
        $permissions = $this->permissionService->userPermissions($user);

        // Modules: derived from permissions + directly granted modules.
        $permModules = $permissions->map(fn ($p) => explode('.', $p)[0])->unique()->values();
        $directModuleNames = $user->directModules
            ->where('pivot.granted', true)
            ->pluck('name')
            ->values();
        $moduleNames = $permModules->merge($directModuleNames)->unique()->values();

        // Sections: derived from permissions + directly granted sections.
        $permSections = $permissions
            ->map(fn ($p) => explode('.', $p)[1] ?? null)
            ->filter()
            ->unique()
            ->values();
        $directSectionNames = $user->directSections
            ->where('pivot.granted', true)
            ->pluck('name')
            ->values();
        $sectionNames = $permSections->merge($directSectionNames)->unique()->values();

        return response()->json([
            'success' => true,
            'data' => [
                'id' => $user->id,
                'name' => $user->name,
                'email' => $user->email,
                'username' => $user->username,
                'phone' => $user->phone,
                'avatar' => $user->avatar,
                'is_super_admin' => $user->is_super_admin,
                'organization_id' => $user->organization_id,
                'branch_id' => $user->branch_id,
                'branch_scope' => $user->branch_scope ?? 'ALL',
                'branch_scope_name' => $user->branch_scope && $user->branch_scope !== 'ALL'
                    ? \App\Modules\Core\Models\Branch::query()->where('id', $user->branch_scope)->value('name')
                    : null,
                'roles' => $user->roles()->pluck('name')->values(),
                'employee_id' => $user->employee_id,
                'status' => $user->status,
                'permissions' => $permissions,
                'modules' => $moduleNames,
                'sections' => $sectionNames,
            ],
        ]);
    }
}
