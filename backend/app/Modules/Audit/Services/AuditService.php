<?php

namespace App\Modules\Audit\Services;

use App\Modules\Audit\Models\AuditLog;
use App\Support\OrganizationContext;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Str;

class AuditService
{
    public function __construct(
        private OrganizationContext $context
    ) {}

    public function log(
        string $action,
        string $module,
        ?Model $entity = null,
        ?array $oldValues = null,
        ?array $newValues = null,
        string $severity = 'info',
        ?string $transactionId = null,
        ?array $metadata = null
    ): AuditLog {
        $request = request();

        return AuditLog::create([
            'organization_id' => $this->context->organizationId(),
            'branch_id' => $this->context->branchId(),
            'user_id' => Auth::id(),
            'transaction_id' => $transactionId ?? Str::uuid()->toString(),
            'action' => $action,
            'module' => $module,
            'entity_type' => $entity ? get_class($entity) : null,
            'entity_id' => $entity?->getKey(),
            'severity' => $severity,
            'old_values' => $oldValues,
            'new_values' => $newValues,
            'metadata' => $metadata,
            'ip_address' => $request?->ip(),
            'user_agent' => $request?->userAgent(),
            'session_id' => $this->getSessionId($request),
            'request_method' => $request?->method(),
            'request_url' => $request?->fullUrl(),
        ]);
    }

    public function logCritical(
        string $action,
        string $module,
        ?Model $entity = null,
        ?array $oldValues = null,
        ?array $newValues = null,
        ?string $transactionId = null
    ): AuditLog {
        return $this->log($action, $module, $entity, $oldValues, $newValues, 'critical', $transactionId);
    }

    public function logWarning(
        string $action,
        string $module,
        ?Model $entity = null,
        ?array $oldValues = null,
        ?array $newValues = null,
        ?string $transactionId = null
    ): AuditLog {
        return $this->log($action, $module, $entity, $oldValues, $newValues, 'warning', $transactionId);
    }

    // Workbench trim: employee-activity audit helpers (logEmployeeActivity,
    // logEmployeeAuthFailure) live in the main project's copy of this file —
    // they depend on the Hr module's HrEmployee model which isn't included here.

    private function getSessionId($request): ?string
    {
        if (! $request || ! $request->hasSession()) {
            return null;
        }

        try {
            return $request->session()->getId();
        } catch (\Throwable) {
            return null;
        }
    }
}
