<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

// Module schedules: register inside your module's ServiceProvider via
// $this->commands([...]) and Schedule::call in boot() — same as main
// project modules do.
