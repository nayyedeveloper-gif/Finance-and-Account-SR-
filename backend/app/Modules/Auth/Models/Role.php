<?php

namespace App\Modules\Auth\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Role extends Model
{
    use HasUuid;
    use SoftDeletes;

    protected $fillable = [
        'organization_id',
        'branch_id',
        'name',
        'display_name',
        'description',
        'is_system',
        'sort_order',
    ];

    protected $casts = [
        'is_system' => 'boolean',
        'sort_order' => 'integer',
    ];

    public function organization()
    {
        return $this->belongsTo(\App\Modules\Core\Models\Organization::class);
    }

    public function branch()
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class);
    }

    public function permissions()
    {
        return $this->belongsToMany(Permission::class, 'role_permissions', 'role_id', 'permission_id');
    }

    public function users()
    {
        return $this->belongsToMany(User::class, 'user_roles', 'role_id', 'user_id')
            ->withPivot('branch_id', 'assigned_by', 'assigned_at');
    }
}
