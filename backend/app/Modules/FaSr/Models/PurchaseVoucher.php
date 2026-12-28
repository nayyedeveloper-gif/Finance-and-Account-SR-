<?php

namespace App\Modules\FaSr\Models;

use App\Support\HasUuid;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

class PurchaseVoucher extends Model
{
    use HasUuid, SoftDeletes;

    protected $table = 'fa_sr_purchase_vouchers';

    /**
     * @deprecated Prefer StockTypes::jewelleryTypeKeys() — kept in sync for
     * Rule::in / legacy callers. Extend metals in StockTypes::jewelleryMetals().
     */
    public const JEWELLERY_TYPES = ['Diamond', 'Platinum', 'Gold', 'AC Gold', 'Shan Shan NK'];

    public const MODES = ['Return', 'Return Old', 'Repurchase'];

    /** Title-case jewellery types from the shared StockTypes registry. */
    public static function jewelleryTypes(): array
    {
        return \App\Modules\FaSr\StockTypes::jewelleryTypeKeys();
    }

    protected $fillable = [
        'organization_id',
        'sort_order',
        'jewellery_type',
        'purchase_mode',
        'purchase_type',
        'exchange_action',
        'branch_id',
        'voucher_no',
        'voucher_date',
        'online_offline',
        'sale_invoice_number',
        'sale_invoice_date',
        'customer_name',
        'nrc_no',
        'phone_no',
        'township',
        'state_region',
        'address',
        'item_code',
        'item_category',
        'density',
        'payload',
        'total_due_voucher',
        'difference_amount',
        'net_payable_voucher',
        'pay_amount',
        'adjustment_amount',
        'net_payment_amount',
        'check_amount',
        'grand_total_receipt',
        'grand_total_payment',
        'net_paid_amount',
        'cashier_name',
        'branch_manager_name',
        'sale_name',
        'operation_group',
        'restock_to_inventory',
        'status',
        'notes',
        'created_by',
    ];

    protected $casts = [
        'voucher_date' => 'date:Y-m-d',
        'sale_invoice_date' => 'date:Y-m-d',
        'payload' => 'array',
        'total_due_voucher' => 'float',
        'difference_amount' => 'float',
        'net_payable_voucher' => 'float',
        'pay_amount' => 'float',
        'adjustment_amount' => 'float',
        'net_payment_amount' => 'float',
        'check_amount' => 'float',
        'grand_total_receipt' => 'float',
        'grand_total_payment' => 'float',
        'net_paid_amount' => 'float',
        'restock_to_inventory' => 'boolean',
    ];

    public function payments(): HasMany
    {
        return $this->hasMany(PurchaseVoucherPayment::class, 'purchase_voucher_id')
            ->orderBy('sort_order');
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(\App\Modules\Core\Models\Branch::class, 'branch_id');
    }
}
