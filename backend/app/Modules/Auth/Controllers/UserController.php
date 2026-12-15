<?php

namespace App\Modules\Auth\Controllers;

use App\Modules\Audit\Services\AuditService;
use App\Modules\Auth\Models\Module;
use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Section;
use App\Modules\Auth\Models\User;
use App\Modules\Auth\Services\PermissionService;
use App\Modules\Core\Models\Branch;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\Rule;

class UserController extends Controller
{
    public function __construct(
        private AuditService $auditService,
        private PermissionService $permissionService
    ) {}

    public function index(Request $request)
    {
        $users = User::with(['organization', 'branch', 'roles', 'directPermissions', 'directModules', 'directSections'])
            ->where('organization_id', $request->user()->organization_id)
            ->orderBy('created_at', 'desc')
            ->paginate(20);

        $users->getCollection()->transform(fn (User $u) => $this->serialize($u));

        return response()->json([
            'success' => true,
            'data' => $users,
        ]);
    }

    private function serialize(User $user): User
    {
        $scope = $user->branch_scope ?: 'ALL';
        $user->setAttribute('branch_scope', $scope);
        $user->setAttribute(
            'branch_scope_name',
            $scope === 'ALL'
                ? 'All Branches (Distribution / HQ)'
                : Branch::query()->where('id', $scope)->value('name')
        );

        return $user;
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'branch_id' => ['nullable', 'uuid', 'exists:branches,id'],
            'branch_scope' => ['nullable', 'string', 'max:40', Rule::in(array_merge(['ALL'], Branch::query()->pluck('id')->all()))],
            'name' => ['required', 'string', 'max:255'],
            'username' => ['nullable', 'string', 'max:100'],
            'email' => ['nullable', 'email', 'max:255'],
            'phone' => ['nullable', 'string', 'max:50'],
            'password' => ['required', 'string', 'min:8'],
            'is_super_admin' => ['boolean'],
            'status' => ['string', 'in:active,inactive,suspended'],
            'role_ids' => ['array'],
            'role_ids.*' => ['uuid', 'exists:roles,id'],
            'permission_ids' => ['array'],
            'permission_ids.*' => ['uuid', 'exists:permissions,id'],
            'module_ids' => ['array'],
            'module_ids.*' => ['uuid', 'exists:modules,id'],
            'section_ids' => ['array'],
            'section_ids.*' => ['uuid', 'exists:sections,id'],
        ]);

        $scope = $validated['branch_scope'] ?? 'ALL';
        $branchId = $scope !== 'ALL' ? $scope : ($validated['branch_id'] ?? null);

        $user = User::create([
            'organization_id' => $request->user()->organization_id,
            'branch_id' => $branchId,
            'branch_scope' => $scope,
            'name' => $validated['name'],
            'username' => $validated['username'] ?? null,
            'email' => $validated['email'] ?? null,
            'phone' => $validated['phone'] ?? null,
            'password' => $validated['password'],
            'is_super_admin' => $validated['is_super_admin'] ?? false,
            'status' => $validated['status'] ?? 'active',
        ]);

        if (! empty($validated['role_ids'])) {
            foreach ($validated['role_ids'] as $roleId) {
                $user->roles()->attach($roleId, [
                    'branch_id' => $validated['branch_id'],
                    'assigned_by' => $request->user()->id,
                    'assigned_at' => now(),
                ]);
            }
        }

        if (! empty($validated['permission_ids'])) {
            foreach ($validated['permission_ids'] as $permId) {
                $user->directPermissions()->attach($permId, [
                    'granted' => true,
                    'assigned_by' => $request->user()->id,
                    'assigned_at' => now(),
                ]);
            }
        }

        if (! empty($validated['module_ids'])) {
            foreach ($validated['module_ids'] as $modId) {
                $user->directModules()->attach($modId, [
                    'granted' => true,
                    'assigned_by' => $request->user()->id,
                    'assigned_at' => now(),
                ]);
            }
        }

        if (! empty($validated['section_ids'])) {
            foreach ($validated['section_ids'] as $secId) {
                $user->directSections()->attach($secId, [
                    'granted' => true,
                    'assigned_by' => $request->user()->id,
                    'assigned_at' => now(),
                ]);
            }
        }

        $this->permissionService->clearUserCache($user);
        $this->auditService->log('user.create', 'auth', $user);

        return response()->json([
            'success' => true,
            'data' => $user->load(['branch', 'roles', 'directPermissions', 'directModules', 'directSections']),
            'message' => 'User created successfully',
        ], 201);
    }

    public function show(Request $request, string $id)
    {
        $user = User::with(['organization', 'branch', 'roles.permissions', 'directModules', 'directSections', 'directPermissions'])
            ->where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $user,
        ]);
    }

    public function update(Request $request, string $id)
    {
        $user = User::where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        $validated = $request->validate([
            'branch_id' => ['sometimes', 'nullable', 'uuid', 'exists:branches,id'],
            'branch_scope' => ['sometimes', 'string', 'max:40', Rule::in(array_merge(['ALL'], Branch::query()->pluck('id')->all()))],
            'name' => ['sometimes', 'string', 'max:255'],
            'username' => ['sometimes', 'nullable', 'string', 'max:100'],
            'email' => ['sometimes', 'nullable', 'email', 'max:255'],
            'phone' => ['sometimes', 'nullable', 'string', 'max:50'],
            'password' => ['sometimes', 'string', 'min:8'],
            'is_super_admin' => ['sometimes', 'boolean'],
            'status' => ['sometimes', 'string', 'in:active,inactive,suspended'],
            'role_ids' => ['sometimes', 'array'],
            'role_ids.*' => ['uuid', 'exists:roles,id'],
            'permission_ids' => ['sometimes', 'array'],
            'permission_ids.*' => ['uuid', 'exists:permissions,id'],
            'module_ids' => ['sometimes', 'array'],
            'module_ids.*' => ['uuid', 'exists:modules,id'],
            'section_ids' => ['sometimes', 'array'],
            'section_ids.*' => ['uuid', 'exists:sections,id'],
        ]);

        $oldValues = $user->toArray();

        // Note: User model casts 'password' => 'hashed', so we pass the
        // plain password and let Eloquent hash it. Do NOT Hash::make() here
        // or it will be double-hashed.
        // Keep branch_id aligned with the assigned branch scope.
        if (isset($validated['branch_scope']) && $validated['branch_scope'] !== 'ALL') {
            $validated['branch_id'] = $validated['branch_scope'];
        }

        $user->update($validated);

        // Sync roles if provided
        if (isset($validated['role_ids'])) {
            $user->roles()->detach();
            foreach ($validated['role_ids'] as $roleId) {
                $user->roles()->attach($roleId, [
                    'branch_id' => $validated['branch_id'] ?? $user->branch_id,
                    'assigned_by' => $request->user()->id,
                    'assigned_at' => now(),
                ]);
            }
        }

        // Sync direct permissions if provided
        if (isset($validated['permission_ids'])) {
            $user->directPermissions()->detach();
            foreach ($validated['permission_ids'] as $permId) {
                $user->directPermissions()->attach($permId, [
                    'granted' => true,
                    'assigned_by' => $request->user()->id,
                    'assigned_at' => now(),
                ]);
            }
        }

        // Sync direct modules if provided
        if (isset($validated['module_ids'])) {
            $user->directModules()->detach();
            foreach ($validated['module_ids'] as $modId) {
                $user->directModules()->attach($modId, [
                    'granted' => true,
                    'assigned_by' => $request->user()->id,
                    'assigned_at' => now(),
                ]);
            }
        }

        // Sync direct sections if provided
        if (isset($validated['section_ids'])) {
            $user->directSections()->detach();
            foreach ($validated['section_ids'] as $secId) {
                $user->directSections()->attach($secId, [
                    'granted' => true,
                    'assigned_by' => $request->user()->id,
                    'assigned_at' => now(),
                ]);
            }
        }

        $this->permissionService->clearUserCache($user);
        $this->auditService->log('user.update', 'auth', $user, $oldValues, $validated);

        return response()->json([
            'success' => true,
            'data' => $user->fresh(['branch', 'roles', 'directPermissions', 'directModules', 'directSections']),
            'message' => 'User updated successfully',
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        if ($id === $request->user()->id) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete yourself',
            ], 422);
        }

        $user = User::where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        $this->auditService->logWarning('user.delete', 'auth', $user);
        $user->delete();

        return response()->json([
            'success' => true,
            'message' => 'User deleted successfully',
        ]);
    }

    public function assignRoles(Request $request, string $id)
    {
        $user = User::where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        $validated = $request->validate([
            'role_ids' => ['required', 'array'],
            'role_ids.*' => ['uuid', 'exists:roles,id'],
            'branch_id' => ['nullable', 'uuid', 'exists:branches,id'],
        ]);

        $user->roles()->detach();

        foreach ($validated['role_ids'] as $roleId) {
            $user->roles()->attach($roleId, [
                'branch_id' => $validated['branch_id'] ?? $user->branch_id,
                'assigned_by' => $request->user()->id,
                'assigned_at' => now(),
            ]);
        }

        $this->auditService->log('user.assign_roles', 'auth', $user);

        return response()->json([
            'success' => true,
            'data' => $user->load('roles'),
            'message' => 'Roles assigned successfully',
        ]);
    }

    public function resetPassword(Request $request, string $id)
    {
        $user = User::where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        $temporary = 'Tmp@'.strtoupper(bin2hex(random_bytes(4)));
        $user->update(['password' => $temporary]);
        $user->tokens()->delete();

        $this->auditService->log('user.reset_password', 'auth', $user);

        return response()->json([
            'success' => true,
            'data' => ['temporary_password' => $temporary],
            'message' => 'Password reset — share the temporary password with the user',
        ]);
    }

    public function toggleStatus(Request $request, string $id)
    {
        if ($id === $request->user()->id) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot suspend yourself',
            ], 422);
        }

        $user = User::where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        $user->status = $user->status === 'active' ? 'suspended' : 'active';
        $user->save();

        // Suspended users lose all live sessions immediately.
        if ($user->status === 'suspended') {
            $user->tokens()->delete();
        }

        $this->auditService->log('user.toggle_status', 'auth', $user, null, ['status' => $user->status]);

        return response()->json([
            'success' => true,
            'data' => $this->serialize($user->fresh(['branch', 'roles'])),
            'message' => "User {$user->status}",
        ]);
    }

    public function permissions(Request $request, string $id)
    {
        $user = User::with('roles.permissions', 'directPermissions')
            ->where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        $effectivePermissions = $this->permissionService->userPermissions($user);

        $directPermIds = $user->directPermissions->pluck('id')->values();

        return response()->json([
            'success' => true,
            'data' => [
                'user_id' => $user->id,
                'is_super_admin' => $user->is_super_admin,
                'effective_permissions' => $effectivePermissions,
                'direct_permission_ids' => $directPermIds,
            ],
        ]);
    }
}
