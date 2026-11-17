<?php

namespace App\Modules\Auth\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Permission extends Model
{
    use HasUuid;

    public const UPDATED_AT = null;

    protected $fillable = [
        'module',
        'section_id',
        'name',
        'action',
        'display_name',
        'description',
        'is_system',
    ];

    protected $casts = [
        'is_system' => 'boolean',
    ];

    public function roles()
    {
        return $this->belongsToMany(Role::class, 'role_permissions', 'permission_id', 'role_id');
    }

    public function section()
    {
        return $this->belongsTo(Section::class);
    }
}
