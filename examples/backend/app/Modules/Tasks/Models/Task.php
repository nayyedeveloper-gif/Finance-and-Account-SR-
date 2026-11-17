<?php

namespace App\Modules\Tasks\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class Task extends Model
{
    use HasUuid;
    use SoftDeletes;

    protected $table = 'tasks';

    protected $fillable = [
        'organization_id',
        'branch_id',
        'title',
        'description',
        'status',
        'priority',
        'due_date',
        'created_by',
    ];

    protected $casts = [
        'due_date' => 'date',
    ];

    public function branch()
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class, 'branch_id');
    }
}
