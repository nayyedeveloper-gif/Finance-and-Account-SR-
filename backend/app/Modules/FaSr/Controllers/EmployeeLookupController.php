<?php

namespace App\Modules\FaSr\Controllers;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Routing\Controller;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;
use Throwable;

class EmployeeLookupController extends Controller
{
    private const MAX_ROWS = 50;

    /** Exact employee-code pattern, e.g. A-02646 */
    private const CODE_PATTERN = '/^[A-Za-z]+-\d+$/i';

    public function lookup(Request $request): JsonResponse
    {
        $q = trim((string) $request->query('q', ''));
        if ($q === '') {
            return response()->json(['success' => true, 'data' => []]);
        }

        $base = rtrim((string) config('services.erp_employee.url'), '/');
        $key = trim((string) config('services.erp_employee.key'));
        if ($base === '' || $key === '') {
            return response()->json([
                'success' => false,
                'message' => 'Employee lookup is not configured',
                'data' => [],
            ], 503);
        }

        $url = $base.'/api/v1/hr/kpi/employee-lookup';

        try {
            $rows = [];
            if (preg_match(self::CODE_PATTERN, $q) === 1) {
                $rows = $this->fetchUpstream($url, $key, ['employee_code' => $q]);
                // Partial / mistyped code still falls back to name search.
                if ($rows === []) {
                    $rows = $this->fetchUpstream($url, $key, ['name' => $q]);
                }
            } else {
                $rows = $this->fetchUpstream($url, $key, ['name' => $q]);
            }

            return response()->json([
                'success' => true,
                'data' => array_slice($rows, 0, self::MAX_ROWS),
            ]);
        } catch (Throwable $e) {
            Log::warning('FaSr employee lookup failed', [
                'q' => $q,
                'error' => $e->getMessage(),
            ]);

            return response()->json([
                'success' => false,
                'message' => 'Employee lookup failed. Please try again.',
                'data' => [],
            ], 502);
        }
    }

    /**
     * @param  array<string, string>  $query
     * @return list<array{
     *   employee_code: string,
     *   name: string,
     *   employee_status: mixed,
     *   department_code: mixed,
     *   rank_code: mixed,
     *   position: mixed,
     *   branch: mixed,
     *   join_date: mixed
     * }>
     */
    private function fetchUpstream(string $url, string $key, array $query): array
    {
        $pending = Http::timeout(5)
            ->acceptJson()
            ->withHeaders(['X-KPI-Key' => $key]);

        // Local Windows PHP often lacks the corporate CA chain for erp.29jewellery.com.
        if (app()->environment('local')) {
            $pending = $pending->withoutVerifying();
        }

        $response = $pending->get($url, $query);

        if (! $response->successful()) {
            throw new \RuntimeException('Upstream employee lookup returned HTTP '.$response->status());
        }

        $payload = $response->json();
        if (! is_array($payload)) {
            return [];
        }

        $list = $payload['data'] ?? $payload;
        if (! is_array($list)) {
            return [];
        }

        // Prefer nested data[]; otherwise treat a list payload as the rows.
        if (! array_is_list($list)) {
            return [];
        }

        $normalized = [];
        foreach ($list as $row) {
            if (! is_array($row)) {
                continue;
            }
            $code = trim((string) ($row['employee_code'] ?? ''));
            $name = trim((string) ($row['name'] ?? ''));
            if ($code === '' && $name === '') {
                continue;
            }
            $normalized[] = [
                'employee_code' => $code,
                'name' => $name,
                'employee_status' => $row['employee_status'] ?? null,
                'department_code' => $row['department_code'] ?? null,
                'rank_code' => $row['rank_code'] ?? null,
                'position' => $row['position'] ?? null,
                'branch' => $row['branch'] ?? null,
                'join_date' => $row['join_date'] ?? null,
            ];
        }

        return $normalized;
    }
}
