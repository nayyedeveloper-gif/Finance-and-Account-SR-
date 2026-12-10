<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_purchase_invoices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('invoice_no', 60);
            $table->date('invoice_date');
            // ပြေစာ အချက်အလက်များ
            $table->uuid('branch_id')->nullable()->index();
            $table->string('channel', 20)->default('offline');
            $table->string('book_type', 60)->nullable();
            // ဖောက်သည်အချက်အလက်များ
            $table->string('customer_name', 160)->nullable();
            $table->string('customer_phone', 40)->nullable();
            $table->string('nrc_no', 120)->nullable();
            $table->string('township', 120)->nullable();
            $table->string('state_region', 120)->nullable();
            $table->text('address')->nullable();
            // ပစ္စည်းအချက်အလက်များ
            $table->uuid('inventory_id')->nullable()->index();
            $table->string('item_code', 120)->nullable()->index();
            $table->string('item_category', 120)->nullable();
            $table->string('item_name', 255)->nullable();
            $table->string('density', 120)->nullable();
            $table->string('production_type', 120)->nullable();
            $table->date('goldsmith_date')->nullable();
            $table->decimal('one_gram_price', 18, 2)->nullable();
            $table->decimal('ready_to_sale_gram', 14, 4)->nullable();
            $table->decimal('ready_to_sale_amount', 18, 2)->nullable();
            // အလေးချိန် (grams; kyat/pe/ywe derived in UI)
            $table->decimal('w_diamond_gold_gram', 14, 4)->nullable();
            $table->decimal('w_diamond_gram', 14, 4)->nullable();
            $table->decimal('w_gold_gram', 14, 4)->nullable();
            $table->decimal('w_deduction_gram', 14, 4)->nullable();
            $table->decimal('w_total_gram', 14, 4)->nullable();
            // ဈေးနှုန်းတွက်ချက်မှု — calc-side inputs + voucher amounts
            $table->decimal('gold_rate', 18, 2)->nullable();
            $table->decimal('diamond_cost_calc', 18, 2)->nullable();
            $table->decimal('service_cost_calc', 18, 2)->nullable();
            $table->decimal('tax_percent', 6, 3)->default(5);
            $table->decimal('gold_cost_voucher', 18, 2)->nullable();
            $table->decimal('diamond_cost_voucher', 18, 2)->nullable();
            $table->decimal('item_value_voucher', 18, 2)->nullable();
            $table->decimal('deduction_cost_voucher', 18, 2)->nullable();
            $table->decimal('service_cost_voucher', 18, 2)->nullable();
            $table->decimal('tax_voucher', 18, 2)->nullable();
            $table->decimal('total_due_voucher', 18, 2)->nullable();
            $table->decimal('sale_amount', 18, 2)->nullable();
            $table->decimal('discount_amount', 18, 2)->nullable();
            // တာဝန်ခံများ
            $table->string('cashier_name', 160)->nullable();
            $table->string('branch_manager_name', 160)->nullable();
            $table->string('sale_name', 160)->nullable();
            $table->string('operation_group', 160)->nullable();
            // footer totals (derived from payment lines on save)
            $table->decimal('grand_receipt', 18, 2)->default(0);
            $table->decimal('grand_payment', 18, 2)->default(0);
            $table->decimal('net_receipt_amount', 18, 2)->default(0);
            $table->decimal('total_amount', 18, 2)->default(0);
            $table->string('status', 30)->default('draft');
            $table->text('notes')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'invoice_no']);
        });

        Schema::create('fa_sr_purchase_invoice_payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('invoice_id')->index();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('account_id', 40)->nullable();
            $table->string('account_name', 255)->nullable();
            $table->string('paid_type', 20)->nullable();
            $table->string('bank_code', 40)->nullable();
            $table->string('bank_name', 255)->nullable();
            $table->string('holder_name', 255)->nullable();
            $table->string('bank_account', 120)->nullable();
            $table->decimal('receipt', 18, 2)->default(0);
            $table->decimal('payment', 18, 2)->default(0);
            $table->string('remark', 500)->nullable();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_purchase_invoice_payments');
        Schema::dropIfExists('fa_sr_purchase_invoices');
    }
};
