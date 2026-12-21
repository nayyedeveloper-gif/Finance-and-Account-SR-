<?php

namespace App\Modules\Auth\Controllers;

use App\Modules\Audit\Services\AuditService;
use App\Modules\Auth\Models\Role;
use App\Modules\Auth\Models\User;
use App\Modules\Auth\Services\PermissionService;
use App\Modules\Auth\Support\AssignableCatalogRules;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

class RoleController extends Controller
{
    public function __construct(
        private AuditService $auditService,
        private PermissionService $permissionService
    ) {}

    public function index(Request $request)
    {
        $roles = Role::with(['permissions', 'branch'])
            ->where('organization_id', $request->user()->organization_id)
            ->orderBy('sort_order')
            ->paginate(20);

        return response()->json([
            'success' => true,
            'data' => $roles,
        ]);
    }

    public function store(Request $request)
    {
        $orgId = (string) $request->user()->organization_id;
        $validated = $request->validate([
            'branch_id' => ['nullable', 'uuid', AssignableCatalogRules::branch($orgId)],
            'name' => ['required', 'string', 'max:100'],
            'display_name' => ['nullable', 'string', 'max:255'],
            'description' => ['nullable', 'string'],
            'sort_order' => ['integer'],
            'permission_ids' => ['array'],
            'permission_ids.*' => ['uuid', 'distinct:strict', AssignableCatalogRules::permission($orgId)],
        ]);

        $role = Role::create([
            'organization_id' => $orgId,
            'branch_id' => $validated['branch_id'] ?? null,
            'name' => $validated['name'],
            'display_name' => $validated['display_name'] ?? null,
            'description' => $validated['description'] ?? null,
            'sort_order' => $validated['sort_order'] ?? 0,
        ]);

        if (! empty($validated['permission_ids'])) {
            $role->permissions()->attach($validated['permission_ids']);
        }

        $this->auditService->log('role.create', 'auth', $role);

        return response()->json([
            'success' => true,
            'data' => $role->load('permissions'),
            'message' => 'Role created successfully',
        ], 201);
    }

    public function show(Request $request, string $id)
    {
        $role = Role::with(['permissions', 'branch', 'users'])
            ->where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        return response()->json([
            'success' => true,
            'data' => $role,
        ]);
    }

    public function update(Request $request, string $id)
    {
        $orgId = (string) $request->user()->organization_id;
        $role = Role::where('organization_id', $orgId)
            ->findOrFail($id);

        $validated = $request->validate([
            'branch_id' => ['sometimes', 'nullable', 'uuid', AssignableCatalogRules::branch($orgId)],
            'name' => ['sometimes', 'string', 'max:100'],
            'display_name' => ['sometimes', 'nullable', 'string', 'max:255'],
            'description' => ['sometimes', 'nullable', 'string'],
            'sort_order' => ['sometimes', 'integer'],
        ]);

        $oldValues = $role->toArray();
        $role->update($validated);

        $this->auditService->log('role.update', 'auth', $role, $oldValues, $validated);

        return response()->json([
            'success' => true,
            'data' => $role->fresh('permissions'),
            'message' => 'Role updated successfully',
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $role = Role::where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        if ($role->is_system) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot delete system role',
            ], 422);
        }

        $this->auditService->logWarning('role.delete', 'auth', $role);
        $role->permissions()->detach();
        $role->users()->detach();
        $role->delete();

        return response()->json([
            'success' => true,
            'message' => 'Role deleted successfully',
        ]);
    }

    public function assignPermissions(Request $request, string $id)
    {
        $orgId = (string) $request->user()->organization_id;
        $role = Role::where('organization_id', $orgId)
            ->findOrFail($id);

        $validated = $request->validate([
            'permission_ids' => ['required', 'array'],
            'permission_ids.*' => ['uuid', 'distinct:strict', AssignableCatalogRules::permission($orgId)],
        ]);

        $role->permissions()->sync($validated['permission_ids']);

        $role->users()->each(fn (User $user) => $this->permissionService->clearUserCache($user));

        $this->auditService->log('role.assign_permissions', 'auth', $role);

        return response()->json([
            'success' => true,
            'data' => $role->load('permissions'),
            'message' => 'Permissions assigned successfully',
        ]);
    }
}
