<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class Journal extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_journals';

    protected $fillable = [
        'organization_id',
        'jr_no',
        'book_target',
        'branch_id',
        'journal_date',
        'total_debit',
        'total_credit',
        'remark',
        'created_by',
    ];

    protected $casts = [
        'journal_date' => 'date:Y-m-d',
        'total_debit' => 'decimal:2',
        'total_credit' => 'decimal:2',
    ];

    protected $appends = ['book_type'];

    public function getBookTypeAttribute(): string
    {
        return LedgerEntry::BOOK_LABELS[$this->book_target] ?? (string) $this->book_target;
    }

    public function lines(): HasMany
    {
        return $this->hasMany(JournalLine::class, 'journal_id')->orderBy('line_no');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class, 'branch_id');
    }
}
