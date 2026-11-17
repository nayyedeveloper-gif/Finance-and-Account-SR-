<?php

namespace App\Modules\Auth\Middleware;

use App\Modules\Auth\Models\User;
use App\Modules\Auth\Services\PermissionService;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class CheckPermission
{
    public function __construct(
        private PermissionService $permissionService
    ) {}

    public function handle(Request $request, Closure $next, string $permission): Response
    {
        $user = $request->user();

        if (! $user) {
            return response()->json([
                'success' => false,
                'message' => 'Unauthenticated',
            ], 401);
        }

        // Employee Sanctum tokens must not hit User-only permission checks (TypeError → 500).
        if (! $user instanceof User) {
            return response()->json([
                'success' => false,
                'message' => 'You do not have permission to perform this action',
            ], 403);
        }

        if ($user->is_super_admin) {
            return $next($request);
        }

        // Resolve {route_param} placeholders, e.g. "fa_sr.{bookType}_cash_book.view"
        // becomes "fa_sr.ho_cash_book.view" for cash-books/ho.
        $permission = (string) preg_replace_callback(
            '/\{(\w+)\}/',
            fn ($m) => (string) $request->route($m[1]),
            $permission
        );

        // Support pipe-separated OR syntax, e.g. "fa_sr.received_vouchers.view|fa_sr.journals.view".
        $required = explode('|', $permission);

        $hasAny = false;
        foreach ($required as $single) {
            $single = trim($single);
            if ($single !== '' && $this->permissionService->hasPermission($user, $single)) {
                $hasAny = true;
                break;
            }
        }

        if (! $hasAny) {
            return response()->json([
                'success' => false,
                'message' => 'You do not have permission to perform this action',
            ], 403);
        }

        return $next($request);
    }
}
