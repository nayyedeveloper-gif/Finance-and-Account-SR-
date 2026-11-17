<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tasks module — sample table.
 *
 * Auto-loaded by ModuleServiceProvider::loadMigrationsFrom() once the
 * module folder is dropped into app/Modules/ and the provider is
 * registered in bootstrap/providers.php. No central migration needed.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('tasks', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('organization_id');
            $table->uuid('branch_id')->nullable();
            $table->string('title', 200);
            $table->text('description')->nullable();
            $table->string('status', 20)->default('pending'); // pending | in_progress | done | cancelled
            $table->string('priority', 10)->default('normal'); // low | normal | high | urgent
            $table->date('due_date')->nullable();
            $table->uuid('created_by')->nullable();
            $table->timestamp('created_at')->useCurrent();
            $table->timestamp('updated_at')->useCurrent();
            $table->timestamp('deleted_at')->nullable();

            $table->foreign('organization_id')->references('id')->on('organizations')->onDelete('cascade');
            $table->foreign('branch_id')->references('id')->on('branches')->nullOnDelete();
            $table->index(['organization_id', 'status']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('tasks');
    }
};
