<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Account Receivable — one row per credit sale (auto-synced from
        // sales invoices, or manually recorded). Columns mirror the
        // Account Receivable sheet in Voucher123.xlsx (B–R).
        Schema::create('fa_sr_account_receivables', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->uuid('sales_invoice_id')->nullable()->index(); // linked invoice (null = manual)
            $table->string('book_target', 30)->default('cash_book')->index(); // cash_book | director_office_book
            $table->uuid('branch_id')->nullable()->index();
            $table->date('sale_date')->nullable()->index();
            $table->string('invoice_no', 60)->index();
            $table->string('item_code', 120)->nullable();
            $table->string('item_category', 120)->nullable();
            $table->string('inventory_type', 40)->nullable()->index(); // diamond | gold | platinum
            $table->string('customer_name', 160)->nullable();
            $table->string('phone_no', 60)->nullable();
            $table->decimal('invoice_amount', 18, 2)->default(0); // စုစုပေါင်းကျသင့်ငွေ
            $table->decimal('credit_sale', 18, 2)->default(0);
            $table->string('sale_name', 160)->nullable();
            $table->string('manager', 160)->nullable();
            $table->date('receipt_date')->nullable();            // latest repayment
            $table->string('receipt_vr', 60)->nullable();        // latest repayment voucher
            $table->decimal('receipt_amount', 18, 2)->default(0); // cumulative repayments
            $table->string('status', 30)->default('open')->index(); // open | partial | paid
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'sales_invoice_id']);
        });

        // Installment repayments against a receivable (Receipt Date / Vr /
        // Method+Bank / COA / Amount per line). Each posts a Receipt row
        // into the target Cash Book / Director Office Book.
        Schema::create('fa_sr_ar_receipts', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->uuid('account_receivable_id')->index();
            $table->date('receipt_date')->index();
            $table->string('receipt_vr', 60)->nullable();
            $table->string('method', 30)->default('Cash');       // Cash | Bank
            $table->string('bank_code', 60)->nullable();
            $table->string('bank_name', 160)->nullable();
            $table->string('holder_name', 160)->nullable();
            $table->string('bank_account', 120)->nullable();
            $table->string('coa_id', 40)->nullable();
            $table->string('coa_name', 160)->nullable();
            $table->decimal('amount', 18, 2)->default(0);
            $table->text('remark')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });

        // Link ledger rows back to the AR repayment that posted them.
        Schema::table('fa_sr_ledger_entries', function (Blueprint $table) {
            $table->uuid('ar_receipt_id')->nullable()->index()->after('sale_invoice_payment_id');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_ledger_entries', function (Blueprint $table) {
            $table->dropColumn('ar_receipt_id');
        });
        Schema::dropIfExists('fa_sr_ar_receipts');
        Schema::dropIfExists('fa_sr_account_receivables');
    }
};
