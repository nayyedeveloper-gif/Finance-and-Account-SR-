<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('sections', function (Blueprint $table) {
            $table->uuid('id')->primary();
            $table->uuid('module_id');
            $table->string('name', 100);
            $table->string('display_name', 255)->nullable();
            $table->text('description')->nullable();
            $table->integer('sort_order')->default(0);
            $table->boolean('is_system')->default(true);
            $table->timestamp('created_at')->useCurrent();

            $table->foreign('module_id')->references('id')->on('modules')->onDelete('cascade');
            $table->unique(['module_id', 'name']);
            $table->index('module_id');
        });

        // Add section_id to permissions
        Schema::table('permissions', function (Blueprint $table) {
            $table->uuid('section_id')->nullable()->after('module');
            $table->string('action', 50)->nullable()->after('name');
            $table->foreign('section_id')->references('id')->on('sections')->onDelete('set null');
            $table->index('section_id');
        });
    }

    public function down(): void
    {
        Schema::table('permissions', function (Blueprint $table) {
            $table->dropForeign(['section_id']);
            $table->dropColumn(['section_id', 'action']);
        });
        Schema::dropIfExists('sections');
    }
};
