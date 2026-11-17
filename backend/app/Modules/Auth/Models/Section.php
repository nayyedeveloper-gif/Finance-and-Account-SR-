<?php

namespace App\Modules\Auth\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;

class Section extends Model
{
    use HasUuid;

    public const UPDATED_AT = null;

    protected $fillable = [
        'module_id',
        'name',
        'display_name',
        'description',
        'sort_order',
        'is_system',
        'is_assignable',
    ];

    protected $casts = [
        'sort_order' => 'integer',
        'is_system' => 'boolean',
        'is_assignable' => 'boolean',
    ];

    public function module()
    {
        return $this->belongsTo(Module::class);
    }

    public function permissions()
    {
        return $this->hasMany(Permission::class);
    }
}
