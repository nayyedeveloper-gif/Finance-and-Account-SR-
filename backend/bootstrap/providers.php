<?php

use App\Providers\AppServiceProvider;
use App\Modules\Core\CoreServiceProvider;
use App\Modules\Auth\AuthServiceProvider;
use App\Modules\Audit\AuditServiceProvider;
use App\Modules\Settings\SettingsServiceProvider;
use App\Modules\FaSr\FaSrServiceProvider;
use App\Modules\Vouchers\VouchersServiceProvider;

// Workbench provider list — platform modules only.
// Add your module's ServiceProvider here when building
// (and the same line in main project's providers.php on merge).
return [
    AppServiceProvider::class,
    CoreServiceProvider::class,
    AuthServiceProvider::class,
    AuditServiceProvider::class,
    SettingsServiceProvider::class,
    FaSrServiceProvider::class,
    VouchersServiceProvider::class,
];
