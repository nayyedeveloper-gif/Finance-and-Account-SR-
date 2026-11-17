<?php

namespace App\Modules\Tasks\Controllers;

use App\Modules\Tasks\Models\Task;
use App\Support\OrganizationContext;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;

class TaskController extends Controller
{
    public function __construct(
        private OrganizationContext $context
    ) {}

    public function index(Request $request)
    {
        $query = Task::where('organization_id', $this->context->organizationId())
            ->orderBy('created_at', 'desc');

        if ($request->filled('status')) {
            $query->where('status', $request->query('status'));
        }

        return response()->json(['success' => true, 'data' => $query->paginate(20)]);
    }

    public function show(Request $request, string $id)
    {
        $task = Task::with('branch')
            ->where('organization_id', $this->context->organizationId())
            ->findOrFail($id);

        return response()->json(['success' => true, 'data' => $task]);
    }

    public function store(Request $request)
    {
        $validated = $request->validate([
            'title' => ['required', 'string', 'max:200'],
            'description' => ['nullable', 'string'],
            'priority' => ['nullable', 'in:low,normal,high,urgent'],
            'due_date' => ['nullable', 'date'],
        ]);

        $task = Task::create([
            ...$validated,
            'organization_id' => $this->context->organizationId(),
            'branch_id' => $request->user()->branch_id ?? null,
            'created_by' => $request->user()->id,
        ]);

        return response()->json([
            'success' => true,
            'data' => $task,
            'message' => 'Task created successfully',
        ], 201);
    }

    public function update(Request $request, string $id)
    {
        $task = Task::where('organization_id', $this->context->organizationId())
            ->findOrFail($id);

        $validated = $request->validate([
            'title' => ['sometimes', 'string', 'max:200'],
            'description' => ['nullable', 'string'],
            'status' => ['sometimes', 'in:pending,in_progress,done,cancelled'],
            'priority' => ['sometimes', 'in:low,normal,high,urgent'],
            'due_date' => ['nullable', 'date'],
        ]);

        $task->update($validated);

        return response()->json([
            'success' => true,
            'data' => $task->fresh(),
            'message' => 'Task updated successfully',
        ]);
    }

    public function destroy(Request $request, string $id)
    {
        $task = Task::where('organization_id', $this->context->organizationId())
            ->findOrFail($id);

        $task->delete();

        return response()->json([
            'success' => true,
            'message' => 'Task deleted successfully',
        ]);
    }
}
