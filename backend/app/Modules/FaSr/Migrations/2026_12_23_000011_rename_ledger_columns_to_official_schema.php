<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fa_sr_ledger_entries', function (Blueprint $table) {
            $table->renameColumn('account_id', 'coa_id');
            $table->renameColumn('account_name', 'coa_name');
            $table->renameColumn('payment_method', 'method');
            $table->renameColumn('income_amount', 'receipt_amount');
            $table->renameColumn('expense_amount', 'payment_amount');
            $table->text('descriptions')->nullable()->after('customer_name');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_ledger_entries', function (Blueprint $table) {
            $table->dropColumn('descriptions');
            $table->renameColumn('coa_id', 'account_id');
            $table->renameColumn('coa_name', 'account_name');
            $table->renameColumn('method', 'payment_method');
            $table->renameColumn('receipt_amount', 'income_amount');
            $table->renameColumn('payment_amount', 'expense_amount');
        });
    }
};
