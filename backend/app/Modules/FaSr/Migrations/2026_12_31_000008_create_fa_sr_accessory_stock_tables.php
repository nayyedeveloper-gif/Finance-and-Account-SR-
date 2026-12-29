<?php

use App\Modules\FaSr\Support\AccessoryCatalog;
use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_accessory_items', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('item_code', 40);
            $table->string('item_name', 255);
            $table->string('unit', 40)->default('pcs');
            $table->decimal('price', 18, 2)->default(0);
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'item_code']);
            $table->index(['organization_id', 'sort_order']);
        });

        Schema::create('fa_sr_accessory_documents', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('doc_type', 20);
            $table->string('doc_no', 60);
            $table->date('doc_date');
            $table->uuid('branch_id')->nullable()->index();
            $table->string('branch_name', 160)->nullable();
            $table->uuid('from_branch_id')->nullable()->index();
            $table->string('from_branch_name', 160)->nullable();
            $table->uuid('to_branch_id')->nullable()->index();
            $table->string('to_branch_name', 160)->nullable();
            $table->text('descriptions')->nullable();
            $table->text('remarks')->nullable();
            $table->string('received_by', 160)->nullable();
            $table->string('approved_by', 160)->nullable();
            $table->uuid('sales_invoice_id')->nullable()->index();
            $table->uuid('created_by')->nullable();
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'doc_no']);
            $table->index(['organization_id', 'doc_type', 'doc_date']);
        });

        Schema::create('fa_sr_accessory_document_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('document_id')->index();
            $table->uuid('item_id')->nullable()->index();
            $table->string('item_code', 40);
            $table->string('item_name', 255)->nullable();
            $table->string('unit', 40)->nullable();
            $table->decimal('quantity', 18, 4);
            $table->decimal('unit_price', 18, 2)->default(0);
            $table->decimal('amount', 18, 2)->default(0);
            $table->string('remarks', 500)->nullable();
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();

            $table->foreign('document_id')->references('id')->on('fa_sr_accessory_documents')->cascadeOnDelete();
        });

        Schema::create('fa_sr_accessory_movements', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->uuid('item_id')->index();
            $table->string('item_code', 40);
            $table->uuid('branch_id')->index();
            $table->date('movement_date');
            $table->string('movement_type', 20);
            $table->decimal('quantity', 18, 4);
            $table->decimal('unit_price', 18, 2)->nullable();
            $table->decimal('amount', 18, 2)->nullable();
            $table->uuid('document_id')->nullable()->index();
            $table->uuid('sales_invoice_id')->nullable()->index();
            $table->string('remarks', 500)->nullable();
            $table->timestamps();

            $table->index(['organization_id', 'item_id', 'branch_id']);
            $table->index(['organization_id', 'movement_date']);
        });

        Schema::create('fa_sr_accessory_invoice_lines', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('sales_invoice_id')->index();
            $table->uuid('item_id')->nullable()->index();
            $table->string('item_code', 40);
            $table->string('item_name', 255)->nullable();
            $table->string('unit', 40)->nullable();
            $table->decimal('quantity', 18, 4);
            $table->decimal('unit_price', 18, 2)->default(0);
            $table->decimal('amount', 18, 2)->default(0);
            $table->unsignedInteger('sort_order')->default(0);
            $table->timestamps();

            $table->foreign('sales_invoice_id')->references('id')->on('fa_sr_sales_invoices')->cascadeOnDelete();
        });

        $now = now();
        foreach (DB::table('organizations')->pluck('id') as $orgId) {
            foreach (AccessoryCatalog::items() as $item) {
                DB::table('fa_sr_accessory_items')->insert([
                    'id' => (string) Str::uuid(),
                    'organization_id' => $orgId,
                    'sort_order' => $item['sort_order'],
                    'item_code' => $item['item_code'],
                    'item_name' => $item['item_name'],
                    'unit' => $item['unit'],
                    'price' => 0,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
        }
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_accessory_invoice_lines');
        Schema::dropIfExists('fa_sr_accessory_movements');
        Schema::dropIfExists('fa_sr_accessory_document_lines');
        Schema::dropIfExists('fa_sr_accessory_documents');
        Schema::dropIfExists('fa_sr_accessory_items');
    }
};
