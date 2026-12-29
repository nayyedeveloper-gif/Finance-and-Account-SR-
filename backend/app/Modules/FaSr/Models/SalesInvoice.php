<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class SalesInvoice extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_sales_invoices';

    protected $fillable = [
        'organization_id',
        'invoice_no',
        'branch_id',
        'invoice_date',
        'channel',
        'book_type',
        'book_target',
        'metal_type',
        'customer_name',
        'customer_phone',
        'nrc_no',
        'township',
        'state_region',
        'address',
        'inventory_id',
        'item_code',
        'display_label',
        'item_category',
        'item_name',
        'density',
        'density_prefix',
        'production_type',
        'goldsmith_date',
        'descriptions',
        'item_kyat',
        'item_pe',
        'item_ywe',
        'item_gram',
        'wastage_kyat',
        'wastage_pe',
        'wastage_ywe',
        'wastage_gram',
        'fee_other_amount',
        'item_weight_update',
        'let_khar_wastage',
        'let_lee_wastage',
        'let_khar_fee',
        'let_lee_fee',
        'kyauk_value',
        'nari_diamond_value',
        'pe16_price',
        'item_total_amount',
        'pe1_gram_price',
        'ready_to_sale_gram',
        'ready_to_sale_amount',
        'diamond_qty',
        'gem_qty',
        'diamond_carat',
        'gem_carat',
        'item_total_gram',
        'ready_to_sale_price',
        'w_diamond_gold_gram',
        'w_diamond_gram',
        'w_gold_gram',
        'w_deduction_gram',
        'w_total_gram',
        'gold_rate',
        'gold_price',
        'diamond_cost_calc',
        'service_cost_calc',
        'tax_percent',
        'gold_cost_voucher',
        'diamond_cost_voucher',
        'item_value_voucher',
        'deduction_cost_voucher',
        'service_cost_voucher',
        'tax_voucher',
        'total_due_voucher',
        'sale_amount',
        'discount_amount',
        'discount_percent',
        'cashier_name',
        'branch_manager_name',
        'sale_name',
        'operation_group',
        'sale_type',
        'sale_reason',
        'grand_receipt',
        'grand_payment',
        'net_receipt_amount',
        'total_amount',
        'status',
        'notes',
        'created_by',
    ];

    protected $casts = [
        'invoice_date' => 'date:Y-m-d',
        'sale_reason' => 'array',
        'goldsmith_date' => 'date:Y-m-d',
        'diamond_qty' => 'float',
        'gem_qty' => 'float',
        'diamond_carat' => 'float',
        'gem_carat' => 'float',
        'item_total_gram' => 'float',
        'ready_to_sale_price' => 'float',
        'w_diamond_gold_gram' => 'float',
        'w_diamond_gram' => 'float',
        'w_gold_gram' => 'float',
        'w_deduction_gram' => 'float',
        'w_total_gram' => 'float',
        'gold_rate' => 'float',
        'gold_price' => 'float',
        'diamond_cost_calc' => 'float',
        'service_cost_calc' => 'float',
        'tax_percent' => 'float',
        'gold_cost_voucher' => 'float',
        'diamond_cost_voucher' => 'float',
        'item_value_voucher' => 'float',
        'deduction_cost_voucher' => 'float',
        'service_cost_voucher' => 'float',
        'tax_voucher' => 'float',
        'total_due_voucher' => 'float',
        'sale_amount' => 'float',
        'discount_amount' => 'float',
        'discount_percent' => 'float',
        'grand_receipt' => 'float',
        'grand_payment' => 'float',
        'net_receipt_amount' => 'float',
        'total_amount' => 'float',
    ];

    public function payments(): HasMany
    {
        return $this->hasMany(SalesInvoicePayment::class, 'invoice_id')->orderBy('sort_order');
    }

    public function accessoryLines(): HasMany
    {
        return $this->hasMany(AccessoryInvoiceLine::class, 'sales_invoice_id')->orderBy('sort_order');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class, 'branch_id');
    }
}
