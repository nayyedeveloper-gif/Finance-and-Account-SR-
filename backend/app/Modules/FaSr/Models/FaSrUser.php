<?php

namespace App\Modules\FaSr\Models;

use App\Modules\Core\Models\Branch;
use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FaSrUser extends Model
{
    use HasUuid;

    public const ROLE_ADMINISTRATOR = 'administrator';

    public const ROLE_STAFF = 'staff';

    protected $table = 'fa_sr_users';

    protected $fillable = [
        'organization_id',
        'name',
        'email',
        'password',
        'role',
        'branch_id',
        'is_active',
    ];

    protected $hidden = [
        'password',
    ];

    protected $casts = [
        'is_active' => 'boolean',
        'password' => 'hashed',
    ];

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class, 'branch_id');
    }

    public function isAdministrator(): bool
    {
        return $this->role === self::ROLE_ADMINISTRATOR;
    }
}
