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
        'address',
        'mtl_shop_no',
        'township',
        'license_form_1a',
        'license_form_2a',
        'license_form_4a',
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
