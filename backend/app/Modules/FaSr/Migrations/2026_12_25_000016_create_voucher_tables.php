<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Receipt / Payment Vouchers — headers mirror the Receipt Vr /
        // Payment Vr sheets in Voucher123_1.xlsx.
        foreach (['receipt', 'payment'] as $type) {
            Schema::create("fa_sr_{$type}_vouchers", function (Blueprint $table) {
                $table->uuid('id')->primary();
                $table->uuid('organization_id')->index();
                $table->string('voucher_no', 60)->index();          // RVC/RVD S1 DDMMYYYYNNN · PVC/PVD …
                $table->string('book_target', 30)->default('cash_book')->index();
                $table->uuid('branch_id')->nullable()->index();     // ဆိုင်အမှတ်
                $table->date('voucher_date')->index();              // ရက်စွဲ
                $table->string('party_name', 160)->nullable();      // ငွေသွင်းသူအမည် / ငွေထုတ်သူအမည်
                $table->decimal('grand_total_amount', 18, 2)->default(0);
                $table->string('cashier_name', 160)->nullable();
                $table->string('account_by', 160)->nullable();
                $table->string('approving_authority', 160)->nullable();
                $table->uuid('created_by')->nullable();
                $table->timestamps();
                $table->softDeletes();

                $table->unique(['organization_id', 'voucher_no']);
            });

            Schema::create("fa_sr_{$type}_voucher_items", function (Blueprint $table) use ($type) {
                $table->uuid('id')->primary();
                $table->uuid("{$type}_voucher_id")->index();
                $table->integer('line_no')->default(1);             // No
                $table->string('descriptions', 500)->nullable();
                $table->string('reference_code', 120)->nullable();  // Product Code / Reference
                $table->decimal('amount', 18, 2)->default(0);       // Receipt/Payment Amount
                $table->string('coa_id', 40)->nullable();           // Account ID
                $table->string('coa_name', 160)->nullable();        // Account Name
                $table->string('paid_type', 20)->default('Cash');   // Cash | Bank
                $table->string('bank_code', 60)->nullable();
                $table->string('bank_name', 160)->nullable();
                $table->string('holder_name', 160)->nullable();
                $table->string('bank_account', 120)->nullable();
                $table->text('remark')->nullable();
                $table->timestamps();
            });
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_receipt_voucher_items');
        Schema::dropIfExists('fa_sr_receipt_vouchers');
        Schema::dropIfExists('fa_sr_payment_voucher_items');
        Schema::dropIfExists('fa_sr_payment_vouchers');
    }
};
