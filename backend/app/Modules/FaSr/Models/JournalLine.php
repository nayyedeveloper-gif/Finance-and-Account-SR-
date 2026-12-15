<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class JournalLine extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_journal_lines';

    protected $fillable = [
        'journal_id',
        'line_no',
        'product_code_ref',
        'description',
        'debit',
        'credit',
        'coa_id',
        'coa_name',
        'cf',
        'remark',
    ];

    protected $casts = [
        'debit' => 'decimal:2',
        'credit' => 'decimal:2',
        'cf' => 'boolean',
    ];

    public function journal(): BelongsTo
    {
        return $this->belongsTo(Journal::class, 'journal_id');
    }
}
