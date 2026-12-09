<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            // ပြေစာ အချက်အလက်များ
            $table->uuid('branch_id')->nullable()->index()->after('invoice_no');
            $table->string('channel', 20)->default('offline')->after('branch_id');
            $table->string('book_type', 60)->nullable()->after('channel');
            // ဖောက်သည်အချက်အလက်များ
            $table->string('nrc_no', 120)->nullable()->after('customer_phone');
            $table->string('township', 120)->nullable()->after('nrc_no');
            $table->string('state_region', 120)->nullable()->after('township');
            $table->text('address')->nullable()->after('state_region');
            // ပစ္စည်းအချက်အလက်များ
            $table->uuid('inventory_id')->nullable()->index()->after('address');
            $table->string('item_code', 120)->nullable()->index()->after('inventory_id');
            $table->string('item_category', 120)->nullable()->after('item_code');
            $table->string('item_name', 255)->nullable()->after('item_category');
            $table->string('density', 120)->nullable()->after('item_name');
            $table->string('production_type', 120)->nullable()->after('density');
            $table->date('goldsmith_date')->nullable()->after('production_type');
            $table->decimal('diamond_qty', 14, 4)->nullable()->after('goldsmith_date');
            $table->decimal('gem_qty', 14, 4)->nullable()->after('diamond_qty');
            $table->decimal('diamond_carat', 14, 4)->nullable()->after('gem_qty');
            $table->decimal('gem_carat', 14, 4)->nullable()->after('diamond_carat');
            $table->decimal('item_total_gram', 14, 4)->nullable()->after('gem_carat');
            $table->decimal('ready_to_sale_price', 18, 2)->nullable()->after('item_total_gram');
            // အလေးချိန် (grams; kyat/pe/ywe derived in UI)
            $table->decimal('w_diamond_gold_gram', 14, 4)->nullable()->after('ready_to_sale_price');
            $table->decimal('w_diamond_gram', 14, 4)->nullable()->after('w_diamond_gold_gram');
            $table->decimal('w_gold_gram', 14, 4)->nullable()->after('w_diamond_gram');
            $table->decimal('w_deduction_gram', 14, 4)->nullable()->after('w_gold_gram');
            $table->decimal('w_total_gram', 14, 4)->nullable()->after('w_deduction_gram');
            // ဈေးနှုန်းတွက်ချက်မှု — calc-side inputs + voucher amounts
            $table->decimal('gold_rate', 18, 2)->nullable()->after('w_total_gram');
            $table->decimal('diamond_cost_calc', 18, 2)->nullable()->after('gold_rate');
            $table->decimal('service_cost_calc', 18, 2)->nullable()->after('diamond_cost_calc');
            $table->decimal('tax_percent', 6, 3)->default(5)->after('service_cost_calc');
            $table->decimal('gold_cost_voucher', 18, 2)->nullable()->after('tax_percent');
            $table->decimal('diamond_cost_voucher', 18, 2)->nullable()->after('gold_cost_voucher');
            $table->decimal('item_value_voucher', 18, 2)->nullable()->after('diamond_cost_voucher');
            $table->decimal('deduction_cost_voucher', 18, 2)->nullable()->after('item_value_voucher');
            $table->decimal('service_cost_voucher', 18, 2)->nullable()->after('deduction_cost_voucher');
            $table->decimal('tax_voucher', 18, 2)->nullable()->after('service_cost_voucher');
            $table->decimal('total_due_voucher', 18, 2)->nullable()->after('tax_voucher');
            $table->decimal('sale_amount', 18, 2)->nullable()->after('total_due_voucher');
            $table->decimal('discount_amount', 18, 2)->nullable()->after('sale_amount');
            // တာဝန်ခံများ & အကြောင်းအရာ
            $table->string('cashier_name', 160)->nullable()->after('discount_amount');
            $table->string('branch_manager_name', 160)->nullable()->after('cashier_name');
            $table->string('sale_name', 160)->nullable()->after('branch_manager_name');
            $table->string('operation_group', 160)->nullable()->after('sale_name');
            $table->string('sale_type', 30)->nullable()->after('operation_group');
            // footer totals (derived from payment lines on save)
            $table->decimal('grand_receipt', 18, 2)->default(0)->after('sale_type');
            $table->decimal('grand_payment', 18, 2)->default(0)->after('grand_receipt');
            $table->decimal('net_receipt_amount', 18, 2)->default(0)->after('grand_payment');
        });

        Schema::create('fa_sr_sales_invoice_payments', function (Blueprint $table) {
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
        Schema::dropIfExists('fa_sr_sales_invoice_payments');

        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->dropColumn([
                'branch_id', 'channel', 'book_type',
                'nrc_no', 'township', 'state_region', 'address',
                'inventory_id', 'item_code', 'item_category', 'item_name',
                'density', 'production_type', 'goldsmith_date',
                'diamond_qty', 'gem_qty', 'diamond_carat', 'gem_carat',
                'item_total_gram', 'ready_to_sale_price',
                'w_diamond_gold_gram', 'w_diamond_gram', 'w_gold_gram',
                'w_deduction_gram', 'w_total_gram',
                'gold_rate', 'diamond_cost_calc', 'service_cost_calc', 'tax_percent',
                'gold_cost_voucher', 'diamond_cost_voucher', 'item_value_voucher',
                'deduction_cost_voucher', 'service_cost_voucher', 'tax_voucher',
                'total_due_voucher', 'sale_amount', 'discount_amount',
                'cashier_name', 'branch_manager_name', 'sale_name',
                'operation_group', 'sale_type',
                'grand_receipt', 'grand_payment', 'net_receipt_amount',
            ]);
        });
    }
};
