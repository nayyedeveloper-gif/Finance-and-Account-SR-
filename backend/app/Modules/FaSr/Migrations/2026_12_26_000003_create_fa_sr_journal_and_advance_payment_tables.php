<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // ── Journal — one header per JR No; lines mirror the Journal
        // sheet in Software.xlsx (Branch/Date/Book Type/JR No/Product Code/
        // Description/Debit/Credit/COA ID/COA Name/CF/Remark).
        Schema::create('fa_sr_journals', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('jr_no', 60)->index();                   // JRC-S1 MMYY NNN · JRD-S1 …
            $table->string('book_target', 30)->default('cash_book')->index();
            $table->uuid('branch_id')->nullable()->index();
            $table->date('journal_date')->index();
            $table->decimal('total_debit', 18, 2)->default(0);
            $table->decimal('total_credit', 18, 2)->default(0);
            $table->text('remark')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'jr_no']);
        });

        Schema::create('fa_sr_journal_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('journal_id')->index();
            $table->integer('line_no')->default(1);                 // No
            $table->string('product_code_ref', 120)->nullable();    // Product Code/ Reference
            $table->string('description', 500)->nullable();
            $table->decimal('debit', 18, 2)->default(0);            // → ledger Receipt
            $table->decimal('credit', 18, 2)->default(0);           // → ledger Payment
            $table->string('coa_id', 40)->nullable();
            $table->string('coa_name', 160)->nullable();
            $table->boolean('cf')->default(false);                  // CF (For Cash Flow)
            $table->text('remark')->nullable();
            $table->timestamps();
        });

        // ── Advance Payment — tracking sheet (Software.xlsx) +
        // Advance Payment Vr line items.
        Schema::create('fa_sr_advance_payments', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('book_target', 30)->default('cash_book')->index();
            $table->uuid('branch_id')->nullable()->index();
            $table->date('advance_date')->index();                  // Date
            $table->string('advance_vr', 60)->index();              // Advance Payment Vr
            $table->string('name', 160)->nullable();                // ငွေထုတ်သူအမည် (Name)
            $table->string('descriptions', 500)->nullable();        // Descriptions (header)
            $table->decimal('advance_amount', 18, 2)->default(0);   // Advance Payment Amount
            $table->date('claim_date')->nullable();                 // latest settlement date
            $table->string('receipt_vr', 60)->nullable();           // latest Advance Receipt Voucher
            $table->decimal('receipt_amount', 18, 2)->default(0);   // cumulative Advance Receipt Amount
            $table->text('remark')->nullable();
            $table->date('due_date')->nullable();                   // Due Information (due date)
            $table->decimal('fine_override', 18, 2)->nullable();    // editable 2% Fine override
            $table->string('status', 30)->default('open')->index(); // open | partial | settled
            // signature block
            $table->string('cashier_name', 160)->nullable();
            $table->string('account_by', 160)->nullable();
            $table->string('approving_authority', 160)->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'advance_vr']);
        });

        Schema::create('fa_sr_advance_payment_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('advance_payment_id')->index();
            $table->integer('line_no')->default(1);                 // No
            $table->string('descriptions', 500)->nullable();
            $table->decimal('amount', 18, 2)->default(0);           // Advance Payment Amount
            $table->string('coa_id', 40)->nullable();               // default 1609
            $table->string('coa_name', 160)->nullable();            // default Advance Payment
            $table->string('paid_type', 20)->default('Cash');       // Cash | Bank
            $table->string('bank_code', 60)->nullable();
            $table->string('bank_name', 160)->nullable();
            $table->string('holder_name', 160)->nullable();
            $table->string('bank_account', 120)->nullable();
            $table->text('remark')->nullable();
            $table->timestamps();
        });

        // Advance Receipt Vr — settlement vouchers against an advance.
        Schema::create('fa_sr_advance_receipt_vouchers', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->uuid('advance_payment_id')->index();
            $table->string('receipt_vr', 60)->index();              // PV-ADVC/ADVD-REC S1 ddmmyyyyNNN
            $table->date('receipt_date')->index();                  // Claim Date
            $table->string('name', 160)->nullable();                // ငွေသွင်းသူအမည်
            $table->decimal('total_amount', 18, 2)->default(0);     // Grand Total Amount
            $table->string('cashier_name', 160)->nullable();
            $table->string('account_by', 160)->nullable();
            $table->string('approving_authority', 160)->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();
        });

        Schema::create('fa_sr_advance_receipt_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('receipt_voucher_id')->index();
            $table->integer('line_no')->default(1);                 // No
            $table->string('descriptions', 500)->nullable();
            $table->string('reference', 120)->nullable();           // parent Advance Payment Vr
            $table->decimal('amount', 18, 2)->default(0);           // Advance Receipt Amount
            $table->string('coa_id', 40)->nullable();               // default 1609
            $table->string('coa_name', 160)->nullable();            // default Advance Payment
            $table->string('paid_type', 20)->default('Cash');       // Cash | Bank
            $table->string('bank_code', 60)->nullable();
            $table->string('bank_name', 160)->nullable();
            $table->string('holder_name', 160)->nullable();
            $table->string('bank_account', 120)->nullable();
            $table->text('remark')->nullable();
            $table->timestamps();
        });

        // Link ledger rows back to the advance receipt voucher that posted them.
        Schema::table('fa_sr_ledger_entries', function (Blueprint $table) {
            $table->uuid('journal_line_id')->nullable()->index()->after('ar_receipt_id');
            $table->uuid('advance_payment_line_id')->nullable()->index()->after('journal_line_id');
            $table->uuid('advance_receipt_line_id')->nullable()->index()->after('advance_payment_line_id');
        });
    }

    public function down(): void
    {
        Schema::table('fa_sr_ledger_entries', function (Blueprint $table) {
            $table->dropColumn(['journal_line_id', 'advance_payment_line_id', 'advance_receipt_line_id']);
        });
        Schema::dropIfExists('fa_sr_advance_receipt_lines');
        Schema::dropIfExists('fa_sr_advance_receipt_vouchers');
        Schema::dropIfExists('fa_sr_advance_payment_lines');
        Schema::dropIfExists('fa_sr_advance_payments');
        Schema::dropIfExists('fa_sr_journal_lines');
        Schema::dropIfExists('fa_sr_journals');
    }
};
