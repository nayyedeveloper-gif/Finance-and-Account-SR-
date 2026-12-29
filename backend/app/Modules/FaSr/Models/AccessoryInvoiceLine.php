<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class AccessoryInvoiceLine extends Model
{
    use HasUuid;

    protected $table = 'fa_sr_accessory_invoice_lines';

    protected $fillable = [
        'sales_invoice_id',
        'item_id',
        'item_code',
        'item_name',
        'unit',
        'quantity',
        'unit_price',
        'amount',
        'sort_order',
    ];

    protected $casts = [
        'quantity' => 'float',
        'unit_price' => 'float',
        'amount' => 'float',
        'sort_order' => 'integer',
    ];

    public function invoice(): BelongsTo
    {
        return $this->belongsTo(SalesInvoice::class, 'sales_invoice_id');
    }
}
