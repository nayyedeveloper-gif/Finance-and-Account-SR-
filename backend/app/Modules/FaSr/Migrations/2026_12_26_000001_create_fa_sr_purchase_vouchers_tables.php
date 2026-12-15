<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Purchase Vouchers — customer Return, legacy Return Old, and
 * Repurchase/Buy-Back vouchers (9 Excel sheet variants: 3 purchase modes
 * × Diamond / Platinum / Gold). Sheet-specific item + weight + valuation
 * blocks live in `payload` (JSON); money-critical totals stay scalar.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_purchase_vouchers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);

            $table->string('jewellery_type', 20)->index();   // Diamond | Platinum | Gold
            $table->string('purchase_mode', 20)->index();    // Return | Return Old | Repurchase
            $table->string('purchase_type', 60)->nullable(); // Diamond Return, Platinum Change, …
            $table->string('exchange_action', 20)->nullable(); // ပြန်လဲ | ပြန်ရောင်း

            // ပြေစာ အချက်အလက်များ
            $table->uuid('branch_id')->nullable()->index();
            $table->string('voucher_no', 60)->index();
            $table->date('voucher_date')->index();
            $table->string('online_offline', 20)->nullable();
            $table->string('sale_invoice_number', 60)->nullable();
            $table->date('sale_invoice_date')->nullable();

            // ဖောက်သည်အချက်အလက်များ
            $table->string('customer_name', 160)->nullable();
            $table->string('nrc_no', 120)->nullable();
            $table->string('phone_no', 40)->nullable();
            $table->string('township', 120)->nullable();
            $table->string('state_region', 120)->nullable();
            $table->string('address', 1000)->nullable();

            // ပစ္စည်းအချက်အလက်များ (display/search columns; full detail in payload)
            $table->string('item_code', 120)->nullable()->index();
            $table->string('item_category', 120)->nullable();
            $table->string('density', 120)->nullable();

            // Sheet-specific item block + weight rows + valuation table
            $table->json('payload')->nullable();

            $table->decimal('total_due_voucher', 18, 2)->default(0);      // စုစုပေါင်းကျသင့်ငွေ
            $table->decimal('difference_amount', 18, 2)->default(0);      // ခြားနားချက်ငွေပမာဏ
            $table->decimal('net_payable_voucher', 18, 2)->default(0);    // အသားတင်ပေးရသည့်ငွေပမာဏ
            $table->decimal('pay_amount', 18, 2)->default(0);             // Pay Amount
            $table->decimal('adjustment_amount', 18, 2)->default(0);      // Adjustment Amount
            $table->decimal('net_payment_amount', 18, 2)->default(0);     // Net Payment Amount
            $table->decimal('check_amount', 18, 2)->default(0);           // Check Amount

            // ငွေပေးချေမှု အချက်အလက်များ totals
            $table->decimal('grand_total_receipt', 18, 2)->default(0);
            $table->decimal('grand_total_payment', 18, 2)->default(0);
            $table->decimal('net_paid_amount', 18, 2)->default(0);        // Payment - Receipt

            // တာဝန်ခံများ
            $table->string('cashier_name', 160)->nullable();
            $table->string('branch_manager_name', 160)->nullable();
            $table->string('sale_name', 160)->nullable();
            $table->string('operation_group', 160)->nullable();

            $table->boolean('restock_to_inventory')->default(false);
            $table->string('status', 20)->default('issued');
            $table->string('notes', 2000)->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'voucher_no']);
            $table->index(['organization_id', 'jewellery_type', 'purchase_mode']);
        });

        Schema::create('fa_sr_purchase_voucher_payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('purchase_voucher_id')->index();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('coa_id', 40)->nullable();
            $table->string('coa_name', 255)->nullable();
            $table->string('paid_type', 20)->nullable();     // Cash | Bank
            $table->string('bank_code', 40)->nullable();
            $table->string('bank_name', 255)->nullable();
            $table->string('holder_name', 255)->nullable();
            $table->string('bank_account', 120)->nullable();
            $table->decimal('receipt_amount', 18, 2)->default(0);
            $table->decimal('payment_amount', 18, 2)->default(0);
            $table->string('remark', 500)->nullable();
            $table->string('book_type', 40)->default('cash_book'); // cash_book | director_office_book
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_purchase_voucher_payments');
        Schema::dropIfExists('fa_sr_purchase_vouchers');
    }
};
