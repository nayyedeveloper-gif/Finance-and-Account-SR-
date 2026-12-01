<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fa_sr_master_lookups', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id')->index();
            $table->string('kind', 40)->index();
            $table->string('code', 40);
            $table->string('name', 180);
            $table->string('name_en', 180)->nullable();
            $table->unsignedInteger('sort_order')->default(0);
            $table->string('status', 20)->default('active');
            $table->timestamps();
            $table->softDeletes();

            $table->unique(['organization_id', 'kind', 'code']);
            $table->unique(['organization_id', 'kind', 'name']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fa_sr_master_lookups');
    }
};
