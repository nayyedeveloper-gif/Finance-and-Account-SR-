<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('module_update_histories', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->uuid('module_id');
            $table->string('version', 50);
            $table->string('title');
            $table->text('update_notes')->nullable();
            $table->uuid('updated_by')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->timestamp('updated_at')->useCurrent();

            $table->foreign('organization_id')->references('id')->on('organizations');
            $table->foreign('module_id')->references('id')->on('modules')->onDelete('cascade');
            $table->foreign('updated_by')->references('id')->on('users')->onDelete('set null');

            $table->index(['organization_id', 'module_id']);
            $table->index('module_id');
            $table->index('created_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('module_update_histories');
    }
};
