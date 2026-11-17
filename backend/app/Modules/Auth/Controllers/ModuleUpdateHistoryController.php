<?php

namespace App\Modules\Auth\Controllers;

use App\Modules\Audit\Services\AuditService;
use App\Modules\Auth\Models\Module;
use App\Modules\Auth\Models\ModuleUpdateHistory;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

class ModuleUpdateHistoryController extends Controller
{
    public function __construct(
        private AuditService $auditService
    ) {}

    /**
     * List update histories (all logged-in users).
     * Optional ?module_id=xxx to filter by module.
     */
    public function index(Request $request)
    {
        $query = ModuleUpdateHistory::with(['module', 'updater'])
            ->where('organization_id', $request->user()->organization_id)
            ->orderBy('created_at', 'desc');

        if ($moduleId = $request->query('module_id')) {
            $query->where('module_id', $moduleId);
        }

        $histories = $query->get();

        return response()->json([
            'success' => true,
            'data' => $histories,
        ]);
    }

    /**
     * Store a new update history record (admin only).
     */
    public function store(Request $request)
    {
        $validated = $request->validate([
            'module_id' => ['required', 'uuid', 'exists:modules,id'],
            'version' => ['required', 'string', 'max:50'],
            'title' => ['required', 'string', 'max:255'],
            'update_notes' => ['nullable', 'string'],
        ]);

        // Ensure the module belongs to the user's organization
        $module = Module::where('organization_id', $request->user()->organization_id)
            ->findOrFail($validated['module_id']);

        $history = ModuleUpdateHistory::create([
            'organization_id' => $request->user()->organization_id,
            'module_id' => $validated['module_id'],
            'version' => $validated['version'],
            'title' => $validated['title'],
            'update_notes' => $validated['update_notes'] ?? null,
            'updated_by' => $request->user()->id,
        ]);

        $history->load(['module', 'updater']);

        $this->auditService->log('module_update_history.create', 'auth', $history);

        return response()->json([
            'success' => true,
            'data' => $history,
            'message' => 'Update history record created successfully',
        ], 201);
    }

    /**
     * Update an existing update history record (admin only).
     */
    public function update(Request $request, string $id)
    {
        $history = ModuleUpdateHistory::where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        $validated = $request->validate([
            'module_id' => ['sometimes', 'uuid', 'exists:modules,id'],
            'version' => ['sometimes', 'string', 'max:50'],
            'title' => ['sometimes', 'string', 'max:255'],
            'update_notes' => ['nullable', 'string'],
        ]);

        $oldValues = $history->toArray();

        $history->update([
            'module_id' => $validated['module_id'] ?? $history->module_id,
            'version' => $validated['version'] ?? $history->version,
            'title' => $validated['title'] ?? $history->title,
            'update_notes' => array_key_exists('update_notes', $validated) ? $validated['update_notes'] : $history->update_notes,
            'updated_by' => $request->user()->id,
        ]);

        $history->load(['module', 'updater']);

        $this->auditService->log(
            'module_update_history.update',
            'auth',
            $history,
            $oldValues,
            $history->toArray()
        );

        return response()->json([
            'success' => true,
            'data' => $history,
            'message' => 'Update history record updated successfully',
        ]);
    }

    /**
     * Delete an update history record (admin only).
     */
    public function destroy(Request $request, string $id)
    {
        $history = ModuleUpdateHistory::where('organization_id', $request->user()->organization_id)
            ->findOrFail($id);

        $oldValues = $history->toArray();

        $history->delete();

        $this->auditService->log(
            'module_update_history.delete',
            'auth',
            null,
            $oldValues
        );

        return response()->json([
            'success' => true,
            'message' => 'Update history record deleted successfully',
        ]);
    }
}
