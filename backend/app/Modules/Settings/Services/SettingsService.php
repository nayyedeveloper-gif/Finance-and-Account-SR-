<?php

namespace App\Modules\Settings\Services;

use App\Modules\Settings\Models\SystemSetting;
use App\Support\OrganizationContext;
use Illuminate\Support\Facades\Cache;

class SettingsService
{
    public function __construct(
        private OrganizationContext $context
    ) {}

    public function get(string $module, string $key, mixed $default = null): mixed
    {
        $orgId = $this->context->organizationId();
        $branchId = $this->context->branchId();

        $cacheKey = "setting:{$orgId}:{$branchId}:{$module}:{$key}";

        return Cache::remember($cacheKey, now()->addMinutes(10), function () use ($orgId, $branchId, $module, $key, $default) {
            // 1) Try exact branch match OR global (branch_id IS NULL).
            //    orderByRaw puts the exact branch match first.
            $setting = SystemSetting::where('organization_id', $orgId)
                ->where('module', $module)
                ->where('key', $key)
                ->where(function ($q) use ($branchId) {
                    $q->where('branch_id', $branchId)->orWhereNull('branch_id');
                })
                ->orderByRaw('branch_id IS NULL')
                ->first();

            // 2) Fallback: if no match (e.g. setting was saved with a
            //    different branch_id and no global row exists), pick any
            //    row for this org/module/key regardless of branch.
            if (! $setting) {
                $setting = SystemSetting::where('organization_id', $orgId)
                    ->where('module', $module)
                    ->where('key', $key)
                    ->orderByRaw('branch_id IS NULL')
                    ->first();
            }

            if (! $setting) {
                return $default;
            }

            return $this->castValue($setting->value, $setting->data_type);
        });
    }

    public function set(string $module, string $key, mixed $value, string $dataType = 'string'): void
    {
        // Match on (organization_id, module, key) only — the DB unique
        // constraint is system_settings_organization_id_module_key_unique
        // which does NOT include branch_id.  Including branch_id in the
        // match attributes breaks updateOrCreate when branch_id is null
        // (PostgreSQL: `branch_id = NULL` never matches) and also causes
        // a duplicate-key violation when a global (branch_id = null) row
        // already exists.
        SystemSetting::updateOrCreate(
            [
                'organization_id' => $this->context->organizationId(),
                'module' => $module,
                'key' => $key,
            ],
            [
                'branch_id' => $this->context->branchId(),
                'value' => is_array($value) ? json_encode($value) : (string) $value,
                'data_type' => $dataType,
            ]
        );

        $this->clearCache($module, $key);
    }

    public function getModuleSettings(string $module): array
    {
        $orgId = $this->context->organizationId();
        $branchId = $this->context->branchId();

        // First try branch-specific + global rows.
        $settings = SystemSetting::where('organization_id', $orgId)
            ->where('module', $module)
            ->where(function ($q) use ($branchId) {
                $q->where('branch_id', $branchId)->orWhereNull('branch_id');
            })
            ->get();

        // Fallback: if a key is missing, pull it from any branch.
        $missingKeys = SystemSetting::where('organization_id', $orgId)
            ->where('module', $module)
            ->whereNotIn('key', $settings->pluck('key'))
            ->orderByRaw('branch_id IS NULL')
            ->get()
            ->unique('key');

        return $settings->merge($missingKeys)
            ->mapWithKeys(fn ($s) => [$s->key => $this->castValue($s->value, $s->data_type)])
            ->toArray();
    }

    public function clearCache(string $module, string $key): void
    {
        $orgId = $this->context->organizationId();
        $branchId = $this->context->branchId();
        Cache::forget("setting:{$orgId}:{$branchId}:{$module}:{$key}");
    }

    private function castValue(?string $value, string $type): mixed
    {
        return match ($type) {
            'boolean' => filter_var($value, FILTER_VALIDATE_BOOLEAN),
            'integer' => (int) $value,
            'float' => (float) $value,
            'json' => json_decode($value, true),
            default => $value,
        };
    }
}
