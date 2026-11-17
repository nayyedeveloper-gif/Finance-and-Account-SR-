<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('user_modules', function (Blueprint $table) {
            $table->uuid('user_id');
            $table->uuid('module_id');
            $table->boolean('granted')->default(true);
            $table->uuid('assigned_by')->nullable();
            $table->timestamp('assigned_at')->useCurrent();

            $table->foreign('user_id')->references('id')->on('users')->onDelete('cascade');
            $table->foreign('module_id')->references('id')->on('modules')->onDelete('cascade');
            $table->foreign('assigned_by')->references('id')->on('users');
            $table->primary(['user_id', 'module_id']);
        });

        Schema::create('user_sections', function (Blueprint $table) {
            $table->uuid('user_id');
            $table->uuid('section_id');
            $table->boolean('granted')->default(true);
            $table->uuid('assigned_by')->nullable();
            $table->timestamp('assigned_at')->useCurrent();

            $table->foreign('user_id')->references('id')->on('users')->onDelete('cascade');
            $table->foreign('section_id')->references('id')->on('sections')->onDelete('cascade');
            $table->foreign('assigned_by')->references('id')->on('users');
            $table->primary(['user_id', 'section_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_sections');
        Schema::dropIfExists('user_modules');
    }
};
