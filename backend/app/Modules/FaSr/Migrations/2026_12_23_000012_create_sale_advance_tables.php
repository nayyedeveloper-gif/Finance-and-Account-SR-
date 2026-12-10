<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_sale_advance_vouchers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('voucher_no', 60)->index();          // SARC S1 011226001 / SARD S1 011226001
            $table->string('coa_id', 40);                        // 2003 | 2037
            $table->string('book_target', 30)->default('cash_book')->index();
            $table->date('entry_date')->index();                 // ရက်စွဲ
            $table->uuid('branch_id')->nullable()->index();
            $table->string('customer_name', 160)->nullable();    // ဝယ်ယူသူအမည်
            $table->string('nrc_no', 120)->nullable();
            $table->string('phone', 40)->nullable();
            $table->string('township', 120)->nullable();
            $table->string('region', 120)->nullable();
            $table->string('address', 1000)->nullable();
            $table->decimal('gold_price', 18, 2)->nullable();    // ရွှေဈေး
            $table->decimal('total_receipt_amount', 18, 2)->default(0);
            $table->decimal('used_amount', 18, 2)->default(0);
            $table->decimal('refund_amount', 18, 2)->default(0);
            $table->decimal('balance_amount', 18, 2)->default(0);
            $table->string('status', 30)->default('Open')->index(); // Open | Partially Used | Closed | Refunded
            $table->date('use_date')->nullable();                // latest redemption date
            $table->string('invoice_no', 60)->nullable();        // latest redeeming invoice
            $table->string('cashier_by', 160)->nullable();
            $table->string('paid_by', 160)->nullable();
            $table->string('check_by', 160)->nullable();
            $table->string('account_by', 160)->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'voucher_no']);
        });

        Schema::create('fa_sr_sale_advance_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('sale_advance_voucher_id')->index();
            $table->integer('line_no')->default(1);              // No
            $table->string('descriptions', 500)->nullable();
            $table->decimal('gold_price', 18, 2)->nullable();    // ရွှေဈေး
            $table->string('method', 30)->nullable();            // Cash | Bank | Currency
            $table->string('bank_code', 60)->nullable();
            $table->string('bank_name', 160)->nullable();
            $table->string('holder_name', 160)->nullable();
            $table->string('bank_account', 120)->nullable();
            $table->decimal('receipt_amount', 18, 2)->default(0);
            $table->text('remark')->nullable();
            $table->timestamps();
        });

        Schema::create('fa_sr_sale_advance_refunds', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('sale_advance_voucher_id')->index();
            $table->date('refund_date');
            $table->decimal('refund_amount', 18, 2)->default(0);
            $table->string('method', 30)->nullable();            // Cash | Bank
            $table->string('bank_code', 60)->nullable();
            $table->string('bank_name', 160)->nullable();
            $table->string('holder_name', 160)->nullable();
            $table->string('bank_account', 120)->nullable();
            $table->text('remark')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
        });

        // Link a sales invoice payment line to the advance it redeems.
        Schema::table('fa_sr_sales_invoice_payments', function (Blueprint $table) {
            $table->uuid('sale_advance_voucher_id')->nullable()->index()->after('invoice_id');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_sales_invoice_payments', function (Blueprint $table) {
            $table->dropColumn('sale_advance_voucher_id');
        });
        Schema::dropIfExists('fa_sr_sale_advance_refunds');
        Schema::dropIfExists('fa_sr_sale_advance_lines');
        Schema::dropIfExists('fa_sr_sale_advance_vouchers');
    }
};
