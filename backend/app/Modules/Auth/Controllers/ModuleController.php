<?php

namespace App\Modules\Auth\Controllers;

use App\Modules\Audit\Services\AuditService;
use App\Modules\Auth\Models\Module;
use App\Modules\Auth\Models\Permission;
use App\Modules\Auth\Models\Section;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

class ModuleController extends Controller
{
    public function __construct(
        private AuditService $auditService
    ) {}

    public function index(Request $request)
    {
        $modules = Module::where('organization_id', $request->user()->organization_id)
            ->orderBy('sort_order')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $modules,
        ]);
    }

    public function toggle(Request $request, string $id)
    {
        $module = Module::where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        if ($module->is_system) {
            return response()->json([
                'success' => false,
                'message' => 'Cannot toggle system module',
            ], 422);
        }

        $oldValues = $module->toArray();
        $module->update(['is_enabled' => ! $module->is_enabled]);

        $this->auditService->log(
            'module.toggle',
            'auth',
            $module,
            $oldValues,
            ['is_enabled' => $module->is_enabled]
        );

        return response()->json([
            'success' => true,
            'data' => $module,
            'message' => 'Module ' . ($module->is_enabled ? 'enabled' : 'disabled'),
        ]);
    }

    public function permissions(Request $request)
    {
        $modules = Module::where('organization_id', $request->user()->organization_id)
            ->orderBy('sort_order')
            ->get();

        $sections = Section::with(['permissions' => function ($q) {
            $q->orderBy('action');
        }])
            ->whereIn('module_id', $modules->pluck('id'))
            ->orderBy('sort_order')
            ->get();

        $tree = $modules->map(function ($module) use ($sections) {
            $moduleSections = $sections->where('module_id', $module->id)->values();

            return [
                'id' => $module->id,
                'name' => $module->name,
                'display_name' => $module->display_name,
                'is_enabled' => $module->is_enabled,
                'is_system' => $module->is_system,
                'sections' => $moduleSections->map(function ($section) {
                    return [
                        'id' => $section->id,
                        'name' => $section->name,
                        'display_name' => $section->display_name,
                        'description' => $section->description,
                        'is_assignable' => $section->is_assignable,
                        'permissions' => $section->permissions->map(function ($perm) {
                            return [
                                'id' => $perm->id,
                                'name' => $perm->name,
                                'action' => $perm->action,
                                'display_name' => $perm->display_name,
                            ];
                        }),
                    ];
                }),
            ];
        });

        return response()->json([
            'success' => true,
            'data' => $tree,
        ]);
    }

    public function branches(Request $request)
    {
        $branches = \App\Modules\Core\Models\Branch::where('organization_id', $request->user()->organization_id)
            ->orderBy('name')
            ->get();

        return response()->json([
            'success' => true,
            'data' => $branches,
        ]);
    }
}
