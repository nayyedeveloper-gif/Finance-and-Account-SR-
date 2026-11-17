<?php

namespace App\Modules\Audit\Models;

use App\Modules\Auth\Models\User;
use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AuditLog extends Model
{
    use HasUuid;

    public const UPDATED_AT = null;

    protected $table = 'audit_logs';

    protected $fillable = [
        'organization_id',
        'branch_id',
        'user_id',
        'transaction_id',
        'action',
        'module',
        'entity_type',
        'entity_id',
        'severity',
        'old_values',
        'new_values',
        'metadata',
        'ip_address',
        'user_agent',
        'session_id',
        'request_method',
        'request_url',
    ];

    protected $casts = [
        'old_values' => 'array',
        'new_values' => 'array',
        'metadata' => 'array',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }
}
