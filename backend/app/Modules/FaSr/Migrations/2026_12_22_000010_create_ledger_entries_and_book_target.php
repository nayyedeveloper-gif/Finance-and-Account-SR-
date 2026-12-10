<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->string('book_target', 30)->default('cash_book')->index()->after('book_type');
        });

        // Backfill book_target from the existing book_type label.
        DB::table('fa_sr_sales_invoices')
            ->where('book_type', 'Director Office Book')
            ->update(['book_target' => 'director_office_book']);

        Schema::create('fa_sr_ledger_entries', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('book_type', 30)->default('cash_book')->index();
            $table->string('source_type', 30)->default('manual'); // sale_invoice | manual
            $table->uuid('source_id')->nullable()->index();       // sale_invoice id
            $table->uuid('sale_invoice_payment_id')->nullable()->index();
            $table->date('entry_date')->index();
            $table->uuid('branch_id')->nullable()->index();
            $table->string('voucher_no', 60)->nullable()->index();
            $table->string('product_code_ref', 160)->nullable();
            $table->string('customer_name', 160)->nullable();
            $table->string('account_id', 120)->nullable();
            $table->string('account_name', 255)->nullable();
            $table->string('payment_method', 30)->nullable();     // Cash | Bank | Currency
            $table->string('bank_code', 60)->nullable();
            $table->string('bank_name', 160)->nullable();
            $table->string('holder_name', 160)->nullable();
            $table->string('bank_account', 120)->nullable();
            $table->decimal('income_amount', 18, 2)->default(0);
            $table->decimal('expense_amount', 18, 2)->default(0);
            $table->string('transaction_type', 60)->nullable();   // အရောင်း / အဝယ်
            $table->boolean('for_cash_flow')->default(false);
            $table->text('remark')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->index(['organization_id', 'book_type', 'entry_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_ledger_entries');
        Schema::table('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->dropColumn('book_target');
        });
    }
};
