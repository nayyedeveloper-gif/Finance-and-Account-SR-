<?php

namespace App\Modules\Auth\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;
use Laravel\Sanctum\HasApiTokens;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;

class User extends Authenticatable
{
    use HasApiTokens;
    use HasUuid;
    use Notifiable;
    use SoftDeletes;

    protected $fillable = [
        'organization_id',
        'branch_id',
        'branch_scope',
        'employee_id',
        'name',
        'username',
        'email',
        'phone',
        'password',
        'avatar',
        'status',
        'is_super_admin',
        'last_login_at',
        'last_login_ip',
    ];

    protected $hidden = [
        'password',
        'remember_token',
    ];

    protected $casts = [
        'is_super_admin' => 'boolean',
        'last_login_at' => 'datetime',
        'password' => 'hashed',
    ];

    public function organization()
    {
        return $this->belongsTo(\App\Modules\Core\Models\Organization::class);
    }

    public function branch()
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class);
    }

    public function roles()
    {
        return $this->belongsToMany(Role::class, 'user_roles', 'user_id', 'role_id')
            ->withPivot('branch_id', 'assigned_by', 'assigned_at');
    }

    public function directPermissions()
    {
        return $this->belongsToMany(Permission::class, 'user_permissions', 'user_id', 'permission_id')
            ->withPivot('granted', 'assigned_by', 'assigned_at');
    }

    public function directModules()
    {
        return $this->belongsToMany(\App\Modules\Auth\Models\Module::class, 'user_modules', 'user_id', 'module_id')
            ->withPivot('granted', 'assigned_by', 'assigned_at');
    }

    public function directSections()
    {
        return $this->belongsToMany(\App\Modules\Auth\Models\Section::class, 'user_sections', 'user_id', 'section_id')
            ->withPivot('granted', 'assigned_by', 'assigned_at');
    }
}
