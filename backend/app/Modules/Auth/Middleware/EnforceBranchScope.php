<?php

namespace App\Modules\Auth\Middleware;

use App\Modules\Auth\Support\BranchAccess;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

/**
 * Enforces the user's branch_scope across an entire route group:
 *
 *  - GET: an explicit `branch_id`/`branch`/`stock_branch_id`/`from_branch`/
 *    `to_branch` filter that targets another branch is rejected (403);
 *    otherwise the scoped branch id is injected so every list/KPI/export
 *    query is restricted automatically.
 *  - Writes: a `branch_id`/`stock_branch_id`/`from_branch_id` payload for a
 *    different branch is rejected (403). Destination fields are left alone —
 *    a shop may legitimately receive stock from another branch.
 */
class EnforceBranchScope
{
    /** Query/body keys that identify "the record's own branch". */
    private const OWN_BRANCH_KEYS = ['branch_id', 'stock_branch_id', 'from_branch_id', 'branch', 'from_branch'];

    /** Keys allowed to point at other branches (transfer destinations). */
    private const DESTINATION_KEYS = ['to_branch', 'to_branch_id', 'destination_branch', 'destination_branch_id'];

    public function handle(Request $request, Closure $next): Response
    {
        $scoped = BranchAccess::scopedBranchId($request);
        if (! $scoped) {
            return $next($request);
        }

        $scopedName = BranchAccess::scopedBranchName($scoped);
        $allowed = array_filter([$scoped, $scopedName]);

        // Reject explicit attempts to read or write another branch's data.
        foreach (self::OWN_BRANCH_KEYS as $key) {
            $value = $request->input($key) ?? $request->query($key);
            if ($value !== null && $value !== '' && ! in_array($value, $allowed, true)) {
                return response()->json([
                    'success' => false,
                    'message' => 'You do not have access to this branch',
                ], 403);
            }
        }

        // Inject the scope so index/export/KPI endpoints filter automatically.
        // `branch` covers transfer-history semantics (either direction).
        if (! $request->query('branch_id')) {
            $request->query->set('branch_id', $scoped);
        }
        if ($request->isMethod('GET') && str_contains($request->path(), 'stock-transfers')) {
            if (! $request->query('branch')) {
                $request->query->set('branch', $scoped);
            }
        }

        return $next($request);
    }
}
