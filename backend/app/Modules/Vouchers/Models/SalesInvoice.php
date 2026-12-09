<?php

namespace App\Modules\Vouchers\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\SoftDeletes;

class SalesInvoice extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'vou_sales_invoices';

    protected $fillable = [
        'organization_id',
        'invoice_no',
        'invoice_date',
        'customer_name',
        'customer_phone',
        'total_amount',
        'status',
        'notes',
        'created_by',
    ];

    protected $casts = [
        'invoice_date' => 'date:Y-m-d',
        'total_amount' => 'float',
    ];
}
