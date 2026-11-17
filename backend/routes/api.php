<?php

use Illuminate\Support\Facades\Route;
use Illuminate\Support\Facades\Broadcast;

Route::get('/health', fn () => response()->json([
    'success' => true,
    'message' => '29 Jewellery ERP API is running',
    'time' => now()->toIso8601String(),
]));

Route::middleware(['auth:sanctum'])->post('/broadcasting/auth', function (\Illuminate\Http\Request $request) {
    return Broadcast::auth($request);
});

// Web dashboard calls {NEXT_PUBLIC_API_URL}/broadcasting/auth — same handler
// under the module-style v1 prefix.
Route::middleware(['auth:sanctum'])->post('/v1/broadcasting/auth', function (\Illuminate\Http\Request $request) {
    return Broadcast::auth($request);
});
