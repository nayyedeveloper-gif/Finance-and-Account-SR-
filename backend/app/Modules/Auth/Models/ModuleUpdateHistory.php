<?php

namespace App\Modules\Auth\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ModuleUpdateHistory extends Model
{
    use HasUuid;

    protected $table = 'module_update_histories';

    protected $fillable = [
        'organization_id',
        'module_id',
        'version',
        'title',
        'update_notes',
        'updated_by',
    ];

    public function module(): BelongsTo
    {
        return $this->belongsTo(Module::class);
    }

    public function updater(): BelongsTo
    {
        return $this->belongsTo(User::class, 'updated_by');
    }
}
