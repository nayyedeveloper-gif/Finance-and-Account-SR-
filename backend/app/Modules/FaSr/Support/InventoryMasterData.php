<?php

namespace App\Modules\FaSr\Support;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Normalizer;

/**
 * Canonical, organization-scoped Master Data links used by inventory writes,
 * imports, and reports. String columns remain for compatibility and exports.
 */
final class InventoryMasterData
{
    /** @var array<string, Collection<int, object>> */
    private array $cache = [];

    public function normalize(string $value): string
    {
        $value = preg_replace('/^\s+|\s+$/u', '', $value) ?? trim($value);
        $value = preg_replace('/\s+/u', ' ', $value) ?? $value;

        if (class_exists(Normalizer::class)) {
            $normalized = Normalizer::normalize($value, Normalizer::FORM_C);
            if (is_string($normalized)) {
                $value = $normalized;
            }
        }

        return $value;
    }

    /** @return array<string, array<string, string>> */
    public function fields(string $metal): array
    {
        $fields = config("fa_sr_master_data.metals.{$metal}.fields");
        if (! is_array($fields)) {
            throw new \InvalidArgumentException("Unknown inventory metal [{$metal}].");
        }

        return $fields;
    }

    /** @return Collection<int, object> */
    public function activeRows(string $organizationId, string $metal, string $field): Collection
    {
        $config = $this->fields($metal)[$field] ?? null;
        if (! $config) {
            return collect();
        }

        $table = $config['table'];
        $cacheKey = implode('|', [$organizationId, $table]);
        if (isset($this->cache[$cacheKey])) {
            return $this->cache[$cacheKey];
        }

        $query = DB::table($table)->where('organization_id', $organizationId);
        $this->applyActiveFilters($query, $table);

        if (Schema::hasColumn($table, 'sort_order')) {
            $query->orderBy('sort_order');
        }
        if (Schema::hasColumn($table, 'created_at')) {
            $query->orderBy('created_at');
        }
        $query->orderBy('name');

        return $this->cache[$cacheKey] = $query->get();
    }

    /**
     * Resolve a live inventory master link. A populated FK is authoritative;
     * legacy string matching is used only while the FK is null.
     */
    public function resolveActiveRow(
        string $organizationId,
        string $metal,
        string $field,
        mixed $masterId,
        mixed $rawValue,
    ): ?object {
        $rows = $this->activeRows($organizationId, $metal, $field);
        if ($masterId !== null) {
            return $rows->first(fn ($row) => (string) $row->id === (string) $masterId);
        }

        $normalized = $this->normalize((string) ($rawValue ?? ''));
        if ($normalized === '') {
            return null;
        }

        return $rows->first(fn ($row) => $this->normalize((string) $row->name) === $normalized);
    }

    /**
     * Validate and replace catalog strings with the exact Master Data labels.
     * Resolutions may explicitly map to an existing ID or create a new catalog
     * row; callers must invoke this with create resolutions inside a transaction.
     *
     * @param  array<string, mixed>  $attributes
     * @param  array<int, array<string, mixed>>  $resolutions
     * @return array<string, mixed>
     */
    public function canonicalize(
        string $organizationId,
        string $metal,
        array $attributes,
        array $resolutions = [],
    ): array {
        foreach ($this->fields($metal) as $field => $config) {
            if (! array_key_exists($field, $attributes)) {
                continue;
            }
            $raw = $attributes[$field] ?? null;
            $value = $raw === null ? '' : $this->normalize((string) $raw);
            if ($value === '') {
                $attributes[$field] = null;
                if (isset($config['foreign_key'])) {
                    $attributes[$config['foreign_key']] = null;
                }
                if ($field === 'density') {
                    $attributes['density_prefix'] = null;
                }
                continue;
            }

            $record = $this->findByName($organizationId, $metal, $field, $value);
            if (! $record) {
                $resolution = $this->findResolution($resolutions, $field, $value);
                if (($resolution['action'] ?? null) === 'map') {
                    $record = $this->findById(
                        $organizationId,
                        $metal,
                        $field,
                        (string) ($resolution['master_id'] ?? ''),
                    );
                } elseif (($resolution['action'] ?? null) === 'create') {
                    $record = $this->createResolvedRow(
                        $organizationId,
                        $metal,
                        $field,
                        $config,
                        (string) ($resolution['name'] ?? $value),
                        (string) ($resolution['prefix'] ?? ''),
                    );
                }
            }

            if (! $record) {
                throw ValidationException::withMessages([
                    $field => ["Selected {$this->label($field)} does not exist in this organization's Master Data."],
                ]);
            }

            $attributes[$field] = (string) $record->name;
            if (isset($config['foreign_key'])) {
                $attributes[$config['foreign_key']] = (string) $record->id;
            }
            if ($field === 'density') {
                $attributes['density_prefix'] = $record->{$config['prefix']} ?? null;
            }
        }

        if (! array_key_exists('density', $attributes)
            && isset($attributes['density_prefix'])
            && $this->normalize((string) $attributes['density_prefix']) !== '') {
            throw ValidationException::withMessages([
                'density_prefix' => ['Density prefix is selected from the Density Master Data record.'],
            ]);
        }

        return $attributes;
    }

    /**
     * Find unknown values in one row without writing. Use this in import
     * preflight so the same catalog matching logic powers preview and commit.
     *
     * @param  array<string, mixed>  $attributes
     * @return array<int, array{field: string, raw_value: string, normalized: string, prefix: ?string}>
     */
    public function unknownValues(string $organizationId, string $metal, array $attributes): array
    {
        $unknown = [];
        foreach ($this->fields($metal) as $field => $_config) {
            $value = $attributes[$field] ?? null;
            if ($value === null || $this->normalize((string) $value) === '') {
                continue;
            }
            $normalized = $this->normalize((string) $value);
            if (! $this->findByName($organizationId, $metal, $field, $normalized)) {
                $unknown[] = [
                    'field' => $field,
                    'raw_value' => (string) $value,
                    'normalized' => $normalized,
                    'prefix' => $field === 'density' && isset($attributes['density_prefix'])
                        ? (string) $attributes['density_prefix']
                        : null,
                ];
            }
        }

        return $unknown;
    }

    /** @return array<int, array{id: string, name: string, prefix?: string|null}> */
    public function options(string $organizationId, string $metal, string $field): array
    {
        $config = $this->fields($metal)[$field] ?? null;
        if (! $config) {
            return [];
        }

        return $this->activeRows($organizationId, $metal, $field)
            ->map(function ($row) use ($config) {
                $option = ['id' => (string) $row->id, 'name' => (string) $row->name];
                if (isset($config['prefix'])) {
                    $option['prefix'] = (string) ($row->{$config['prefix']} ?? '');
                }

                return $option;
            })
            ->values()
            ->all();
    }

    /** Stable lookup key for grouping a field/value pair in preflight output. */
    public function resolutionKey(string $field, string $rawValue): string
    {
        return $field.'|'.$this->normalize($rawValue);
    }

    public function isKnown(string $organizationId, string $metal, string $field, string $value): bool
    {
        return $this->findByName(
            $organizationId,
            $metal,
            $field,
            $this->normalize($value),
        ) !== null;
    }

    /**
     * @param array<string, array<string, mixed>> $groups
     * @param array<int, array{field: string, raw_value: string, normalized: string, prefix: ?string}> $unknown
     */
    public function collectUnknowns(array &$groups, array $unknown, int $rowNumber): void
    {
        foreach ($unknown as $value) {
            $key = $value['field'].'|'.$value['raw_value'];
            $groups[$key] ??= [
                'field' => $value['field'],
                'raw_value' => $value['raw_value'],
                'rows' => [],
                'prefixes' => [],
            ];
            $groups[$key]['rows'][$rowNumber] = $rowNumber;
            if ($value['prefix'] !== null && trim($value['prefix']) !== '') {
                $groups[$key]['prefixes'][$this->normalize($value['prefix'])] = $this->normalize($value['prefix']);
            }
        }
    }

    /**
     * @param array<string, array<string, mixed>> $groups
     * @return array<int, array<string, mixed>>
     */
    public function formatUnknownGroups(string $organizationId, string $metal, array $groups): array
    {
        $formatted = [];
        foreach ($groups as $group) {
            $field = (string) $group['field'];
            $formatted[] = [
                'field' => $field,
                'raw_value' => (string) $group['raw_value'],
                'rows' => array_values($group['rows']),
                'options' => $this->options($organizationId, $metal, $field),
                'suggested_prefix' => count($group['prefixes']) === 1
                    ? array_values($group['prefixes'])[0]
                    : null,
            ];
        }

        return $formatted;
    }

    /** @return array<int, array<string, mixed>> */
    public function parseResolutions(mixed $raw): array
    {
        if ($raw === null || $raw === '') {
            return [];
        }
        if (is_string($raw)) {
            $raw = json_decode($raw, true);
        }
        if (! is_array($raw)) {
            throw ValidationException::withMessages([
                'resolutions' => ['Import resolutions must be a JSON array.'],
            ]);
        }

        return array_values(array_filter($raw, 'is_array'));
    }

    private function findByName(string $organizationId, string $metal, string $field, string $normalized): ?object
    {
        return $this->activeRows($organizationId, $metal, $field)
            ->first(fn ($row) => $this->normalize((string) $row->name) === $normalized);
    }

    private function findById(string $organizationId, string $metal, string $field, string $id): ?object
    {
        if ($id === '') {
            return null;
        }

        return $this->activeRows($organizationId, $metal, $field)
            ->first(fn ($row) => (string) $row->id === $id);
    }

    /** @param array<int, array<string, mixed>> $resolutions */
    private function findResolution(array $resolutions, string $field, string $normalized): ?array
    {
        foreach ($resolutions as $resolution) {
            if (($resolution['field'] ?? null) === $field
                && $this->normalize((string) ($resolution['raw_value'] ?? '')) === $normalized) {
                return $resolution;
            }
        }

        return null;
    }

    private function createResolvedRow(
        string $organizationId,
        string $metal,
        string $field,
        array $config,
        string $name,
        string $prefix,
    ): ?object {
        $table = $config['table'];
        $name = $this->normalize($name);
        if ($name === '') {
            return null;
        }

        if (isset($config['prefix']) && $this->normalize($prefix) === '') {
            return null;
        }

        $existing = $this->findByName($organizationId, $metal, $field, $name);
        if ($existing) {
            return $existing;
        }

        $now = now();
        $row = [
            'id' => (string) Str::uuid(),
            'organization_id' => $organizationId,
            'name' => $name,
            'created_at' => $now,
            'updated_at' => $now,
        ];
        if (isset($config['prefix'])) {
            $row[$config['prefix']] = $this->normalize($prefix);
        }
        DB::table($table)->insert($row);
        unset($this->cache[$organizationId.'|'.$table]);

        return $this->findByName($organizationId, $metal, $field, $name);
    }

    private function applyActiveFilters(Builder $query, string $table): void
    {
        if (Schema::hasColumn($table, 'deleted_at')) {
            $query->whereNull('deleted_at');
        }
        if (Schema::hasColumn($table, 'is_active')) {
            $query->where('is_active', true);
        } elseif (Schema::hasColumn($table, 'status')) {
            $query->where('status', 'active');
        }
    }

    private function label(string $field): string
    {
        return ucwords(str_replace('_', ' ', $field));
    }
}
