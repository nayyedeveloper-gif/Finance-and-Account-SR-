<?php

namespace App\Modules\Audit\Controllers;

use App\Modules\Audit\Models\AuditLog;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Carbon;

class AuditController extends Controller
{
    public function index(Request $request)
    {
        $validated = $request->validate([
            'module' => ['nullable', 'string', 'max:100'],
            'action' => ['nullable', 'string', 'max:100'],
            'severity' => ['nullable', 'string', 'in:info,warning,critical'],
            'employee_id' => ['nullable', 'uuid'],
            'search' => ['nullable', 'string', 'max:100'],
            'source' => ['nullable', 'string', 'in:mobile,web'],
            'from' => ['nullable', 'date'],
            'to' => ['nullable', 'date'],
            'per_page' => ['nullable', 'integer', 'min:10', 'max:100'],
        ]);

        $orgId = $request->user()->organization_id;

        $query = AuditLog::query()
            ->where('organization_id', $orgId)
            ->with('user:id,name,username,email')
            ->orderByDesc('created_at');

        if (! empty($validated['module'])) {
            $query->where('module', $validated['module']);
        }

        if (! empty($validated['action'])) {
            $query->where('action', 'like', '%'.$validated['action'].'%');
        }

        if (! empty($validated['severity'])) {
            $query->where('severity', $validated['severity']);
        }

        if (! empty($validated['employee_id'])) {
            $employeeId = $validated['employee_id'];
            $query->where(function ($q) use ($employeeId) {
                $q->where('metadata->employee_id', $employeeId)
                    ->orWhere('entity_id', $employeeId);
            });
        }

        if (! empty($validated['search'])) {
            $term = $validated['search'];
            $query->where(function ($q) use ($term) {
                $q->where('metadata->employee_code', 'ilike', "%{$term}%")
                    ->orWhere('metadata->employee_name', 'ilike', "%{$term}%")
                    ->orWhere('action', 'ilike', "%{$term}%");
            });
        }

        if (($validated['source'] ?? null) === 'mobile') {
            $query->where('module', 'mobile');
        } elseif (($validated['source'] ?? null) === 'web') {
            $query->where('module', '!=', 'mobile');
        }

        if (! empty($validated['from'])) {
            $query->where('created_at', '>=', Carbon::parse($validated['from'])->startOfDay());
        }

        if (! empty($validated['to'])) {
            $query->where('created_at', '<=', Carbon::parse($validated['to'])->endOfDay());
        }

        $perPage = $validated['per_page'] ?? 50;
        $logs = $query->paginate($perPage);

        $logs->getCollection()->transform(function (AuditLog $log) {
            $meta = $log->metadata ?? [];

            return [
                'id' => $log->id,
                'action' => $log->action,
                'module' => $log->module,
                'severity' => $log->severity,
                'created_at' => $log->created_at?->toIso8601String(),
                'ip_address' => $log->ip_address,
                'user_agent' => $log->user_agent,
                'request_method' => $log->request_method,
                'request_url' => $log->request_url,
                'metadata' => $meta,
                'user' => $log->user ? [
                    'id' => $log->user->id,
                    'name' => $log->user->name,
                    'username' => $log->user->username,
                ] : null,
                'employee' => ! empty($meta['employee_id']) ? [
                    'id' => $meta['employee_id'],
                    'code' => $meta['employee_code'] ?? null,
                    'name' => $meta['employee_name'] ?? null,
                ] : null,
                'actor_label' => $this->actorLabel($log, $meta),
                'action_label' => $this->actionLabel($log->action),
            ];
        });

        return response()->json([
            'success' => true,
            'data' => $logs,
        ]);
    }

    public function modules(Request $request)
    {
        $orgId = $request->user()->organization_id;

        $modules = AuditLog::query()
            ->where('organization_id', $orgId)
            ->distinct()
            ->orderBy('module')
            ->pluck('module');

        $actions = AuditLog::query()
            ->where('organization_id', $orgId)
            ->where('module', 'mobile')
            ->distinct()
            ->orderBy('action')
            ->pluck('action');

        return response()->json([
            'success' => true,
            'data' => [
                'modules' => $modules,
                'mobile_actions' => $actions,
            ],
        ]);
    }

    /**
     * Log a single desktop app activity (page view, CRUD, login/logout, error).
     * The desktop app sends the action, module, severity, and optional metadata.
     */
    public function logDesktopActivity(Request $request)
    {
        $validated = $request->validate([
            'action' => ['required', 'string', 'max:150'],
            'module' => ['required', 'string', 'max:100'],
            'severity' => ['nullable', 'string', 'in:info,warning,error,critical'],
            'entity_type' => ['nullable', 'string', 'max:255'],
            'entity_id' => ['nullable', 'string', 'max:100'],
            'metadata' => ['nullable', 'array'],
        ]);

        $user = $request->user();
        $meta = array_merge(
            ['source' => 'desktop'],
            $validated['metadata'] ?? []
        );

        $log = AuditLog::create([
            'organization_id' => $user->organization_id,
            'branch_id' => $user->branch_id ?? $request->header('X-Branch-Id'),
            'user_id' => $user->id,
            'transaction_id' => \Illuminate\Support\Str::uuid()->toString(),
            'action' => $validated['action'],
            'module' => $validated['module'],
            'entity_type' => $validated['entity_type'] ?? null,
            'entity_id' => $validated['entity_id'] ?? null,
            'severity' => $validated['severity'] ?? 'info',
            'old_values' => null,
            'new_values' => null,
            'metadata' => $meta,
            'ip_address' => $request->ip(),
            'user_agent' => $request->userAgent(),
            'session_id' => $this->getSessionId($request),
            'request_method' => $request->method(),
            'request_url' => $request->fullUrl(),
        ]);

        return response()->json([
            'success' => true,
            'data' => ['id' => $log->id],
        ], 201);
    }

    /**
     * Log a batch of desktop app activities in a single request.
     * Useful for offline buffering — the desktop app queues logs and flushes them together.
     */
    public function logDesktopActivityBatch(Request $request)
    {
        $validated = $request->validate([
            'logs' => ['required', 'array', 'max:100'],
            'logs.*.action' => ['required', 'string', 'max:150'],
            'logs.*.module' => ['required', 'string', 'max:100'],
            'logs.*.severity' => ['nullable', 'string', 'in:info,warning,error,critical'],
            'logs.*.entity_type' => ['nullable', 'string', 'max:255'],
            'logs.*.entity_id' => ['nullable', 'string', 'max:100'],
            'logs.*.metadata' => ['nullable', 'array'],
        ]);

        $user = $request->user();
        $ip = $request->ip();
        $userAgent = $request->userAgent();
        $sessionId = $this->getSessionId($request);
        $requestUrl = $request->fullUrl();
        $now = now();

        $rows = [];
        foreach ($validated['logs'] as $entry) {
            $rows[] = [
                'id' => \Illuminate\Support\Str::uuid()->toString(),
                'organization_id' => $user->organization_id,
                'branch_id' => $user->branch_id ?? $request->header('X-Branch-Id'),
                'user_id' => $user->id,
                'transaction_id' => \Illuminate\Support\Str::uuid()->toString(),
                'action' => $entry['action'],
                'module' => $entry['module'],
                'entity_type' => $entry['entity_type'] ?? null,
                'entity_id' => $entry['entity_id'] ?? null,
                'severity' => $entry['severity'] ?? 'info',
                'old_values' => null,
                'new_values' => null,
                'metadata' => array_merge(['source' => 'desktop'], $entry['metadata'] ?? []),
                'ip_address' => $ip,
                'user_agent' => $userAgent,
                'session_id' => $sessionId,
                'request_method' => 'POST',
                'request_url' => $requestUrl,
                'created_at' => $now,
            ];
        }

        AuditLog::insert($rows);

        return response()->json([
            'success' => true,
            'data' => ['count' => count($rows)],
        ], 201);
    }

    private function getSessionId(?Request $request): ?string
    {
        return $request?->session()?->getId();
    }

    private function actorLabel(AuditLog $log, array $meta): string
    {
        if (! empty($meta['employee_name'])) {
            $code = $meta['employee_code'] ?? '';

            return trim($meta['employee_name'].($code ? " ({$code})" : ''));
        }

        if ($log->user) {
            return $log->user->name ?? $log->user->username ?? 'Web User';
        }

        return 'System';
    }

    private function actionLabel(string $action): string
    {
        $labels = [
            'employee.login' => 'Mobile Login',
            'employee.logout' => 'Mobile Logout',
            'employee.failed_login' => 'Failed Login',
            'employee.device_conflict' => 'Device Conflict',
            'employee.change_password' => 'Password Changed',
            'employee.profile_update' => 'Profile Updated',
            'attendance.punch' => 'Attendance Punch',
            'attendance.check_in' => 'Check In',
            'attendance.check_out' => 'Check Out',
            'screen.view' => 'Screen View',
            'app.open' => 'App Opened',
            'app.background' => 'App Background',
            'login' => 'Web Login',
            'logout' => 'Web Logout',
            'failed_login' => 'Failed Web Login',
            'desktop.login' => 'Desktop Login',
            'desktop.logout' => 'Desktop Logout',
            'desktop.failed_login' => 'Desktop Failed Login',
            'desktop.screen_view' => 'Desktop Screen View',
            'desktop.create' => 'Desktop Create',
            'desktop.update' => 'Desktop Update',
            'desktop.delete' => 'Desktop Delete',
            'desktop.error' => 'Desktop Error',
        ];

        return $labels[$action] ?? str_replace(['.', '_'], [' › ', ' '], $action);
    }
}
