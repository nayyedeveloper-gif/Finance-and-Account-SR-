<?php

namespace App\Modules\Core\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Branch extends Model
{
    use HasUuid;
    use SoftDeletes;

    protected $fillable = [
        'organization_id',
        'name',
        'code',
        'phone',
        'email',
        'address',
        'license_number',
        'is_head_office',
        'status',
    ];

    protected $casts = [
        'is_head_office' => 'boolean',
    ];

    public function organization()
    {
        return $this->belongsTo(Organization::class);
    }

    public function warehouses()
    {
        return $this->hasMany(Warehouse::class);
    }
}
