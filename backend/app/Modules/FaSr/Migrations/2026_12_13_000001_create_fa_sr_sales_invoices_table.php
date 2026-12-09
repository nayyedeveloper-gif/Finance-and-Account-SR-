<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_sales_invoices', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('invoice_no', 60);
            $table->date('invoice_date');
            $table->string('customer_name', 160)->nullable();
            $table->string('customer_phone', 40)->nullable();
            $table->decimal('total_amount', 18, 2)->default(0);
            $table->string('status', 30)->default('draft');
            $table->text('notes')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'invoice_no']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_sales_invoices');
    }
};
