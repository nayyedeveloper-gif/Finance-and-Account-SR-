<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class AccessoryDocument extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_accessory_documents';

    protected $fillable = [
        'organization_id',
        'doc_type',
        'doc_no',
        'doc_date',
        'branch_id',
        'branch_name',
        'from_branch_id',
        'from_branch_name',
        'to_branch_id',
        'to_branch_name',
        'descriptions',
        'remarks',
        'received_by',
        'approved_by',
        'sales_invoice_id',
        'created_by',
    ];

    protected $casts = [
        'doc_date' => 'date:Y-m-d',
    ];

    public function lines(): HasMany
    {
        return $this->hasMany(AccessoryDocumentLine::class, 'document_id')->orderBy('sort_order');
    }
}
