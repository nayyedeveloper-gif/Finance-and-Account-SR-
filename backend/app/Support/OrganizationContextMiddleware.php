<?php

namespace App\Support;

use Closure;
use Illuminate\Http\Request;

class OrganizationContextMiddleware
{
    public function __construct(
        private OrganizationContext $context
    ) {}

    public function handle(Request $request, Closure $next): mixed
    {
        $this->context->setFromRequest($request);

        return $next($request);
    }
}
