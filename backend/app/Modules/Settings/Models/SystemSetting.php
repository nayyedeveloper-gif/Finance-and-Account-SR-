<?php

namespace App\Modules\Settings\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class SystemSetting extends Model
{
    use HasUuid;

    protected $table = 'system_settings';

    protected $fillable = [
        'organization_id',
        'branch_id',
        'module',
        'key',
        'value',
        'data_type',
        'is_public',
    ];

    protected $casts = [
        'is_public' => 'boolean',
    ];
}
