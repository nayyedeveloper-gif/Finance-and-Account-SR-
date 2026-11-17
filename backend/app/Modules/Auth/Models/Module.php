<?php

namespace App\Modules\Auth\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Module extends Model
{
    use HasUuid;

    protected $fillable = [
        'organization_id',
        'name',
        'display_name',
        'description',
        'is_enabled',
        'is_system',
        'settings',
        'sort_order',
    ];

    protected $casts = [
        'is_enabled' => 'boolean',
        'is_system' => 'boolean',
        'sort_order' => 'integer',
        'settings' => 'array',
    ];

    public function organization()
    {
        return $this->belongsTo(\App\Modules\Core\Models\Organization::class);
    }
}
